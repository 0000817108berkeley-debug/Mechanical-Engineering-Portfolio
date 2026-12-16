import { promises as fs } from "node:fs";
import path from "node:path";
import type { ViteDevServer } from "vite";

const defaultURL = "http://127.0.0.1:5186";

/** Browser suites edit drafts and stage imports; never point them at the owner's preview. */
export function browserTestURL(value = process.env.PORTFOLIO_TEST_URL) {
  if (!value) return defaultURL;
  const url = new URL(value);
  if (
    url.protocol !== "http:" ||
    !["127.0.0.1", "localhost"].includes(url.hostname) ||
    url.port === "5173" ||
    url.username ||
    url.password ||
    url.search ||
    url.hash
  )
    throw new Error(
      "PORTFOLIO_TEST_URL must point to a disposable localhost fixture, away from the owner's port 5173.",
    );
  return url.href;
}

/** Playwright retains this server until all workers finish, then runs the returned cleanup. */
export default async function browserServer() {
  if (process.env.PORTFOLIO_TEST_URL) {
    browserTestURL();
    return;
  }
  const repository = await fs.realpath(process.cwd());
  const parent = path.join(repository, ".local");
  await fs.mkdir(parent, { recursive: true });
  if ((await fs.realpath(parent)) !== parent)
    throw new Error("The browser fixture parent must stay inside this checkout.");
  const directory = await fs.mkdtemp(path.join(parent, "browser-suite-"));
  let server: ViteDevServer | undefined;
  const cleanup = async () => {
    await server?.close();
    // Remove only the exact temporary directory created by this setup.
    const actual = await fs.realpath(directory);
    if (actual !== directory || path.dirname(actual) !== parent)
      throw new Error("Refusing to remove a browser fixture outside its original parent.");
    await fs.rm(actual, { recursive: true, force: true });
  };
  try {
    await Promise.all([
      ...["src", "public"].map((name) =>
        fs.cp(path.join(repository, name), path.join(directory, name), {
          recursive: true,
        }),
      ),
      ...["index.html", "package.json", "tsconfig.json"].map((name) =>
        fs.copyFile(path.join(repository, name), path.join(directory, name)),
      ),
    ]);
    const { createServer } = await import("vite");
    server = await createServer({
      configFile: path.join(repository, "vite.config.ts"),
      root: directory,
      envDir: false,
      mode: "test",
      cacheDir: path.join(directory, "node_modules", ".vite"),
      logLevel: "error",
      define: {
        "import.meta.env.VITE_HOSTED_EDITOR": '"false"',
        "import.meta.env.VITE_PUBLIC_PORTFOLIO_ORIGIN": '""',
        "import.meta.env.VITE_OWNER_EDITOR_URL": '""',
        "import.meta.env.VITE_PUBLIC_SITE_URL": '""',
        "import.meta.env.VITE_LOCAL_PREVIEW_URL": '""',
      },
      server: {
        host: "127.0.0.1",
        port: 5186,
        strictPort: true,
        fs: { allow: [directory, path.join(repository, "node_modules")] },
      },
    });
    await server.listen();
    return cleanup;
  } catch (error) {
    await cleanup();
    throw error;
  }
}
