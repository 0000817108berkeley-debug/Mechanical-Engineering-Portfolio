import { build as bundle } from "esbuild";
import { build as viteBuild } from "vite";
import {
  cp,
  mkdir,
  readFile,
  readdir,
  rm,
  stat,
  writeFile,
} from "node:fs/promises";
import { resolve, dirname, basename, relative } from "node:path";
import { fileURLToPath } from "node:url";

const root = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const output = resolve(root, "dist");
if (dirname(output) !== root || basename(output) !== "dist")
  throw new Error("Unexpected build output directory.");
await rm(output, { recursive: true, force: true });
process.env.VITE_HOSTED_EDITOR = "true";
process.env.VITE_PUBLIC_SITE_URL ??=
  "https://0000817108berkeley-debug.github.io/Mechanical-Engineering-Portfolio/";
process.env.VITE_LOCAL_PREVIEW_URL ??= "http://127.0.0.1:5173/";
await viteBuild({
  root,
  mode: "hosted",
  base: "/",
  build: { outDir: "dist/client", emptyOutDir: false },
});
const documentPath = resolve(output, "client/index.html");
const documentHtml = await readFile(documentPath, "utf8");
// The native static binding may omit Content-Length inside the Worker even
// though its HTTP response later includes it. Record final regular-file sizes
// so the read-only media bridge can stream precise ranges without buffering.
const assetRoot = resolve(output, "client/assets");
const assetLengths = {};
async function recordAssetLengths(directory) {
  for (const entry of await readdir(directory, { withFileTypes: true })) {
    const file = resolve(directory, entry.name);
    if (entry.isDirectory()) await recordAssetLengths(file);
    else if (entry.isFile()) {
      const pathname = `/assets/${relative(assetRoot, file).replaceAll("\\", "/")}`;
      assetLengths[pathname] = (await stat(file)).size;
    }
  }
}
await recordAssetLengths(assetRoot);
await mkdir(resolve(output, "server"), { recursive: true });
await bundle({
  absWorkingDir: root,
  entryPoints: ["server/hosted.ts"],
  outfile: "dist/server/index.js",
  bundle: true,
  format: "esm",
  platform: "browser",
  target: "es2022",
  minify: true,
  conditions: ["workerd", "browser"],
  external: ["node:*", "cloudflare:workers"],
  define: {
    __PORTFOLIO_DOCUMENT__: JSON.stringify(documentHtml),
    __PORTFOLIO_ASSET_LENGTHS__: JSON.stringify(assetLengths),
  },
});
// Assets-first hosts serve an index.html before invoking the Worker. Keep the
// page template in the Worker so every document reflects the saved portfolio.
await rm(documentPath);
await mkdir(resolve(output, ".openai"), { recursive: true });
await cp(
  resolve(root, ".openai/hosting.json"),
  resolve(output, ".openai/hosting.json"),
);
await cp(resolve(root, "drizzle"), resolve(output, ".openai/drizzle"), {
  recursive: true,
});
const hosting = JSON.parse(
  await readFile(resolve(root, ".openai/hosting.json"), "utf8"),
);
await writeFile(
  resolve(output, "server/wrangler.json"),
  JSON.stringify(
    {
      name: "kevin-yi-engineering-portfolio",
      main: "index.js",
      compatibility_date: "2026-12-16",
      compatibility_flags: ["nodejs_compat"],
      assets: {
        directory: "../client",
        binding: "ASSETS",
        run_worker_first: true,
        not_found_handling: "none",
      },
      d1_databases: [
        {
          binding: hosting.d1,
          database_name: "portfolio-local",
          database_id: "00000000-0000-4000-8000-000000000000",
          migrations_dir: "../.openai/drizzle",
        },
      ],
      r2_buckets: [{ binding: hosting.r2, bucket_name: "portfolio-local" }],
    },
    null,
    2,
  ) + "\n",
);
console.log(
  "Hosted build ready: dist/client, dist/server, D1 schema, and hosting manifest.",
);
