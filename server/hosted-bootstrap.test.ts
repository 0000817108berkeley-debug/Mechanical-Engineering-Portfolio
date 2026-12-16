import assert from "node:assert/strict";
import { test } from "node:test";
import { promises as fs } from "node:fs";
import path from "node:path";
import { createServer } from "node:http";
import type { AddressInfo } from "node:net";
import { gzipSync } from "node:zlib";
import { build, type Plugin } from "vite";
import react from "@vitejs/plugin-react";
import { chromium, expect } from "@playwright/test";
import { within } from "./local-editor";

test(
  "hosted bootstrap recovery never uses the bundled template; static builds retain their content",
  { timeout: 120_000 },
  async () => {
    const repository = process.cwd();
    const parent = path.join(repository, ".local");
    await fs.mkdir(parent, { recursive: true });
    const fixture = await fs.mkdtemp(path.join(parent, "hosted-bootstrap-"));
    const browser = await chromium.launch({
      channel: "chrome",
      headless: true,
    });
    let server: ReturnType<typeof createServer> | undefined;
    try {
      await Promise.all(
        ["src", "public"].map((directory) =>
          fs.cp(
            path.join(repository, directory),
            path.join(fixture, directory),
            { recursive: true },
          ),
        ),
      );
      await Promise.all(
        ["index.html", "package.json", "tsconfig.json"].map((file) =>
          fs.copyFile(path.join(repository, file), path.join(fixture, file)),
        ),
      );
      const data = JSON.parse(
        await fs.readFile(
          path.join(fixture, "src/content/portfolio.json"),
          "utf8",
        ),
      );
      const builds: Record<
        string,
        { rawBytes: number; gzipBytes: number; modules: string[] }
      > = {};
      const compile = async (name: string, hosted: boolean) => {
        const capture: Plugin = {
          name: "capture-bootstrap-bundle",
          generateBundle(_options, bundle) {
            const entry = Object.values(bundle).find(
              (value) => value.type === "chunk" && value.isEntry,
            );
            assert.ok(entry?.type === "chunk");
            builds[name] = {
              rawBytes: Buffer.byteLength(entry.code),
              gzipBytes: gzipSync(entry.code).length,
              modules: Object.keys(entry.modules).map((file) =>
                file.replaceAll("\\", "/"),
              ),
            };
          },
        };
        await build({
          configFile: false,
          root: fixture,
          logLevel: "silent",
          base: "/",
          plugins: [react(), capture],
          define: {
            "import.meta.env.VITE_HOSTED_EDITOR": JSON.stringify(
              hosted ? "true" : "false",
            ),
          },
          build: { outDir: name, emptyOutDir: true },
        });
      };
      await compile("hosted", true);
      await compile("static", false);
      assert.ok(
        !builds.hosted.modules.some((file) =>
          file.endsWith("/src/content/portfolio.json"),
        ),
      );
      assert.ok(
        builds.static.modules.some((file) =>
          file.endsWith("/src/content/portfolio.json"),
        ),
      );
      assert.ok(
        !builds.hosted.modules.some((file) =>
          file.endsWith("/src/editor/schema.ts"),
        ),
        "Owner validation must stay outside the initial client chunk.",
      );
      const root = path.join(fixture, "hosted");
      const index = await fs.readFile(path.join(root, "index.html"), "utf8");
      const entryPath = /<script[^>]+src="([^"]+)"/.exec(index)![1];
      assert.ok(
        !(
          await fs.readFile(
            path.join(root, entryPath.replace(/^\//, "")),
            "utf8",
          )
        ).includes(data.profile.introduction),
      );
      const recovered = structuredClone(data);
      recovered.profile.name = "Recovered saved profile";
      recovered.profile.resume.hidden = true;
      const embedded = structuredClone(recovered);
      embedded.profile.name = "Embedded saved profile";
      const apiCalls = new Map<string, number>();
      server = createServer(async (request, response) => {
        try {
          const url = new URL(request.url!, "http://localhost");
          if (url.pathname === "/api/portfolio") {
            const mode =
              /profile-test=([^;]+)/.exec(request.headers.cookie ?? "")?.[1] ??
              "missing";
            const count = (apiCalls.get(mode) ?? 0) + 1;
            apiCalls.set(mode, count);
            await new Promise((resolve) => setTimeout(resolve, 150));
            response.setHeader("Content-Type", "application/json");
            response.setHeader("Cache-Control", "no-store");
            if (mode === "bad-json" && count === 1) {
              response.statusCode = 503;
              return response.end('{"error":"Temporarily unavailable"}');
            }
            if (mode === "bad-shape" && count === 1)
              return response.end('{"data":{},"revision":0}');
            return response.end(
              JSON.stringify({ data: recovered, revision: 2 }),
            );
          }
          if (url.pathname === "/") {
            const mode = url.searchParams.get("mode") ?? "valid";
            let bootstrap = "";
            if (mode === "valid")
              bootstrap = JSON.stringify({ data: embedded, revision: 1 });
            if (mode === "bad-json") bootstrap = "{invalid-json";
            if (mode === "bad-shape")
              bootstrap = '{"data":{"schemaVersion":1},"revision":1}';
            if (mode === "bad-render")
              bootstrap = JSON.stringify({
                data: { ...embedded, projects: [null] },
                revision: 1,
              });
            const html = bootstrap
              ? index.replace(
                  "</head>",
                  () =>
                    `<script type="application/json" id="portfolio-bootstrap">${bootstrap.replaceAll("<", "\\u003c")}</script></head>`,
                )
              : index;
            response.writeHead(200, {
              "Content-Type": "text/html",
              "Set-Cookie": `profile-test=${mode}; Path=/; SameSite=Lax`,
            });
            return response.end(html);
          }
          const file = path.resolve(
            root,
            `.${decodeURIComponent(url.pathname)}`,
          );
          if (!within(root, file)) throw new Error("Not found");
          const types: Record<string, string> = {
            ".js": "text/javascript",
            ".css": "text/css",
            ".svg": "image/svg+xml",
            ".woff2": "font/woff2",
          };
          response.setHeader(
            "Content-Type",
            types[path.extname(file)] ?? "application/octet-stream",
          );
          response.end(await fs.readFile(file));
        } catch {
          response.statusCode = 404;
          response.end("Not found");
        }
      });
      await new Promise<void>((resolve) =>
        server!.listen(0, "127.0.0.1", resolve),
      );
      const url = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
      for (const mode of [
        "valid",
        "missing",
        "bad-json",
        "bad-shape",
        "bad-render",
      ]) {
        const page = await browser.newPage();
        await page.goto(`${url}/?mode=${mode}`);
        if (mode === "valid") {
          await expect(
            page.getByRole("heading", { name: "Embedded saved profile." }),
          ).toBeVisible();
          assert.equal(apiCalls.get(mode) ?? 0, 0);
        } else {
          if (mode !== "missing") {
            await expect(page.getByRole("alert")).toContainText(
              "The portfolio could not be loaded.",
            );
            await expect(
              page.getByRole("heading", { name: /^Kevin Yi/ }),
            ).toHaveCount(0);
            await page
              .getByRole("button", { name: "Retry loading", exact: true })
              .click();
          }
          await expect(
            page.getByRole("heading", { name: "Recovered saved profile." }),
          ).toBeVisible();
          assert.ok((apiCalls.get(mode) ?? 0) >= 1);
        }
        await page.close();
      }
      const summary = Object.fromEntries(
        Object.entries(builds).map(([name, value]) => [
          name,
          { rawBytes: value.rawBytes, gzipBytes: value.gzipBytes },
        ]),
      );
      await fs.writeFile(
        path.join(parent, "hosted-bootstrap-current.json"),
        JSON.stringify(summary, null, 2),
      );
      console.log(JSON.stringify(summary));
    } finally {
      await browser.close();
      await new Promise<void>((resolve) =>
        server ? server.close(() => resolve()) : resolve(),
      );
      if (
        !within(parent, fixture) ||
        !path.basename(fixture).startsWith("hosted-bootstrap-")
      )
        throw new Error("Unexpected fixture cleanup path.");
      await fs.rm(fixture, { recursive: true, force: true });
    }
  },
);
