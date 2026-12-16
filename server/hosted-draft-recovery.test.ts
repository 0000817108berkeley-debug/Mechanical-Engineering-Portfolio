import assert from "node:assert/strict";
import { test } from "node:test";
import { promises as fs } from "node:fs";
import path from "node:path";
import { createServer } from "node:http";
import type { AddressInfo } from "node:net";
import { build } from "vite";
import react from "@vitejs/plugin-react";
import { chromium, expect } from "@playwright/test";
import { within } from "./local-editor";

test(
  "a hosted rendering fault retains the latest edit for export before reloading saved content",
  { timeout: 90_000 },
  async () => {
    const repository = process.cwd();
    const parent = path.join(repository, ".local");
    await fs.mkdir(parent, { recursive: true });
    const fixture = await fs.mkdtemp(
      path.join(parent, "hosted-draft-recovery-"),
    );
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
      // Inject a component failure only into the disposable build. The triggering
      // name is valid content, edited through the actual authenticated owner form.
      const summaryPath = path.join(fixture, "src/sections/SummarySection.tsx");
      const summary = await fs.readFile(summaryPath, "utf8");
      assert.ok(summary.includes("}: SummarySectionProps) {"));
      await fs.writeFile(
        summaryPath,
        summary.replace(
          "}: SummarySectionProps) {",
          '}: SummarySectionProps) {\n  if (data.profile.name === "Draft retained after failure") throw new Error("Forced fixture rendering failure");',
        ),
      );
      await build({
        configFile: false,
        root: fixture,
        logLevel: "silent",
        base: "/",
        plugins: [react()],
        define: { "import.meta.env.VITE_HOSTED_EDITOR": '"true"' },
        build: { outDir: "dist", emptyOutDir: true },
      });
      const data = JSON.parse(
        await fs.readFile(
          path.join(fixture, "src/content/portfolio.json"),
          "utf8",
        ),
      );
      data.profile.name = "Saved recovery profile";
      data.profile.resume.hidden = true;
      data.copy = {};
      data.textStyles = [];
      const savedBytes = JSON.stringify(data);
      const root = path.join(fixture, "dist");
      const index = await fs.readFile(path.join(root, "index.html"), "utf8");
      const bootstrap = JSON.stringify({ data, revision: 1 }).replaceAll(
        "<",
        "\\u003c",
      );
      let writes = 0;
      let reads = 0;
      server = createServer(async (request, response) => {
        try {
          const url = new URL(request.url!, "http://localhost");
          if (url.pathname.startsWith("/api/") && request.method !== "GET") {
            writes++;
            response.writeHead(405, { "Content-Type": "application/json" });
            return response.end(
              '{"error":"Writes are disabled in this fixture."}',
            );
          }
          if (url.pathname === "/api/auth/session") {
            response.writeHead(200, {
              "Content-Type": "application/json",
              "Cache-Control": "no-store",
            });
            return response.end(
              JSON.stringify({
                authenticated: true,
                hasPasskeys: false,
                csrfToken: "fixture-token",
              }),
            );
          }
          if (url.pathname === "/api/portfolio") {
            reads++;
            response.writeHead(200, {
              "Content-Type": "application/json",
              "Cache-Control": "no-store",
            });
            return response.end(bootstrap);
          }
          if (url.pathname === "/") {
            response.writeHead(200, { "Content-Type": "text/html" });
            return response.end(
              index.replace(
                "</head>",
                () =>
                  `<script type="application/json" id="portfolio-bootstrap">${bootstrap}</script></head>`,
              ),
            );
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
      const page = await browser.newPage();
      await page.goto(
        `http://127.0.0.1:${(server.address() as AddressInfo).port}`,
      );
      await expect(
        page.getByRole("heading", { name: "Saved recovery profile." }),
      ).toBeVisible();
      await page
        .getByRole("button", { name: "Developer Mode", exact: true })
        .click();
      const editor = page.getByRole("dialog");
      await expect(
        editor.getByRole("button", { name: "Save changes", exact: true }),
      ).toBeEnabled();
      await editor
        .getByLabel("Name", { exact: true })
        .fill("Draft retained after failure");
      await expect(page.getByRole("alert")).toContainText(
        "Your latest edits are available below.",
      );
      const downloadEvent = page.waitForEvent("download");
      await page
        .getByRole("button", { name: "Export latest edits", exact: true })
        .click();
      const download = await downloadEvent;
      assert.equal(
        download.suggestedFilename(),
        "portfolio-recovery-draft.json",
      );
      const exported = JSON.parse(
        await fs.readFile((await download.path())!, "utf8"),
      );
      assert.equal(exported.profile.name, "Draft retained after failure");
      assert.equal(exported.projects[0].title, data.projects[0].title);
      assert.equal(writes, 0);
      await page
        .getByRole("button", { name: "Reload saved content", exact: true })
        .click();
      await expect(
        page.getByRole("heading", { name: "Saved recovery profile." }),
      ).toBeVisible();
      assert.ok(
        reads >= 2,
        "Recovery must obtain saved content through the read endpoint.",
      );
      assert.equal(
        writes,
        0,
        "Export and recovery must not save the draft automatically.",
      );
      assert.equal(JSON.stringify(data), savedBytes);
    } finally {
      await browser.close();
      await new Promise<void>((resolve) =>
        server ? server.close(() => resolve()) : resolve(),
      );
      if (
        !within(parent, fixture) ||
        !path.basename(fixture).startsWith("hosted-draft-recovery-")
      )
        throw new Error("Unexpected fixture cleanup path.");
      await fs.rm(fixture, { recursive: true, force: true });
    }
  },
);
