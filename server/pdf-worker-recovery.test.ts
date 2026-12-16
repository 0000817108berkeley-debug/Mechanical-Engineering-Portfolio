import assert from "node:assert/strict";
import { test } from "node:test";
import { promises as fs } from "node:fs";
import path from "node:path";
import { createServer } from "node:http";
import type { AddressInfo } from "node:net";
import { build } from "vite";
import react from "@vitejs/plugin-react";
import { chromium, expect, type Page } from "@playwright/test";
import { pdfAssets } from "../build/pdf-assets";

test(
  "production PDF workers recover independently and release canceled loads without losing draft state",
  { timeout: 120_000 },
  async () => {
    const repository = process.cwd();
    const parent = path.join(repository, ".local");
    await fs.mkdir(parent, { recursive: true });
    const fixture = await fs.mkdtemp(path.join(parent, "pdf-worker-recovery-"));
    const browser = await chromium.launch({
      channel: "chrome",
      headless: true,
    });
    let server: ReturnType<typeof createServer> | undefined;
    try {
      await fs.cp(path.join(repository, "src"), path.join(fixture, "src"), {
        recursive: true,
      });
      await fs.writeFile(
        path.join(fixture, "index.html"),
        '<!doctype html><html><body><div id="root"></div><script type="module" src="/src/worker-fixture.tsx"></script></body></html>',
      );
      await fs.writeFile(
        path.join(fixture, "src/worker-fixture.tsx"),
        `
import { useState } from "react";
import { createRoot } from "react-dom/client";
import { Modal, ModalFocusProvider } from "./components/Modal";
import { ResumePreview } from "./components/ResumePreview";
import { DocumentViewerFrame } from "./components/DocumentViewerFrame";
import { TypographyProvider } from "./text/Typography";
import initial from "./content/portfolio.json";
import type { PortfolioData, Resource } from "./types";
import "./styles/theme.css";
import "./styles/main.css";
const resource: Resource = { id: "fixture-pdf", title: "Recovery document", category: "Fixture", kind: "pdf", src: "assets/resume/sample-resume.pdf" };
function Fixture() {
  const [open, setOpen] = useState(false), [preview, setPreview] = useState(true), [draft, setDraft] = useState("Unchanged draft");
  return <TypographyProvider data={{ ...initial, copy: {}, textStyles: [] } as PortfolioData}><ModalFocusProvider>
    <main><h1>Surviving portfolio</h1><label>Draft name<input value={draft} onChange={event => setDraft(event.target.value)}/></label>
    <button onClick={() => setOpen(true)}>Open document</button><button onClick={() => setPreview(value => !value)}>Toggle preview</button>
    {preview && <div style={{ width: 220, height: 300 }}><ResumePreview src={resource.src} title="Resume preview"/></div>}
    {open && <Modal title="Recovery document" onClose={() => setOpen(false)} tools={<button onClick={() => setPreview(value => !value)}>Toggle independent preview</button>}>
      <DocumentViewerFrame resource={resource}/>
    </Modal>}</main>
  </ModalFocusProvider></TypographyProvider>;
}
createRoot(document.getElementById("root")!).render(<Fixture/>);
`,
      );
      await build({
        configFile: false,
        root: fixture,
        base: "/",
        publicDir: path.join(repository, "public"),
        plugins: [react(), pdfAssets()],
        logLevel: "silent",
        build: { outDir: "dist", emptyOutDir: true },
      });
      const dist = path.join(fixture, "dist");
      const assets = await fs.readdir(path.join(dist, "assets"));
      const workerFiles = await Promise.all(
        assets
          .filter((name) => /^pdf\.worker.*\.js$/.test(name))
          .map(async (name) => ({
            name,
            source: await fs.readFile(path.join(dist, "assets", name), "utf8"),
          })),
      );
      const workerFile = workerFiles.find((file) =>
        file.source.includes("portfolio-pdf-worker-ready"),
      )?.name;
      assert.ok(
        workerFile,
        "the standalone native worker is emitted separately from its URL module",
      );
      const mime: Record<string, string> = {
        ".html": "text/html",
        ".js": "text/javascript",
        ".mjs": "text/javascript",
        ".css": "text/css",
        ".svg": "image/svg+xml",
        ".png": "image/png",
        ".jpg": "image/jpeg",
        ".pdf": "application/pdf",
        ".woff2": "font/woff2",
        ".wasm": "application/wasm",
      };
      server = createServer(async (request, response) => {
        try {
          const pathname = new URL(request.url!, "http://localhost").pathname;
          const file = path.resolve(
            dist,
            pathname === "/"
              ? "index.html"
              : `.${decodeURIComponent(pathname)}`,
          );
          const relative = path.relative(dist, file);
          if (relative.startsWith("..") || path.isAbsolute(relative))
            throw new Error("Not found");
          response.setHeader(
            "Content-Type",
            mime[path.extname(file)] ?? "application/octet-stream",
          );
          response.setHeader("Cache-Control", "no-store");
          response.end(await fs.readFile(file));
        } catch {
          response.statusCode = 404;
          response.end("Not found");
        }
      });
      await new Promise<void>((resolve) =>
        server!.listen(0, "127.0.0.1", resolve),
      );
      const origin = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
      const page = await browser.newPage({
        viewport: { width: 1440, height: 1000 },
        reducedMotion: "reduce",
      });
      const errors: string[] = [];
      page.on("pageerror", (error) => errors.push(error.message));
      await page.addInitScript(() => {
        const NativeWorker = window.Worker;
        const state = {
          created: 0,
          terminated: 0,
          ready: 0,
          workers: [] as Worker[],
        };
        Object.assign(window, { workerAudit: state });
        window.Worker = class extends NativeWorker {
          stopped = false;
          constructor(url: string | URL, options?: WorkerOptions) {
            super(url, options);
            state.created++;
            state.workers.push(this);
            this.addEventListener("message", (event) => {
              if (event.data === "portfolio-pdf-worker-ready") state.ready++;
            });
          }
          override terminate() {
            if (!this.stopped) {
              this.stopped = true;
              state.terminated++;
            }
            super.terminate();
          }
        };
      });
      const activeWorkers = (target: Page) =>
        target.evaluate(() => {
          const audit = (
            window as unknown as {
              workerAudit: { created: number; terminated: number };
            }
          ).workerAudit;
          return audit.created - audit.terminated;
        });
      const preview = page.locator(".resume-pdf-preview"),
        dialog = page.getByRole("dialog");
      const ready = async () => {
        await expect(dialog.locator(".pdf-text-layer").first()).toContainText(
          "KEVIN YI",
        );
      };
      const open = async () => {
        await page
          .getByRole("button", { name: "Open document", exact: true })
          .click();
      };
      const close = async () => {
        await page.keyboard.press("Escape");
        await expect(dialog).toHaveCount(0);
        await expect(
          page.getByRole("button", { name: "Open document", exact: true }),
        ).toBeFocused();
      };
      await page.goto(origin);
      await page
        .getByLabel("Draft name", { exact: true })
        .fill("Unsaved changes survive worker failure");
      await expect(preview).toHaveAttribute("data-status", "ready");
      await expect.poll(() => activeWorkers(page)).toBe(1);

      await page.route(`**/assets/${workerFile}`, (route) =>
        route.fulfill({
          contentType: "text/javascript",
          body: 'self.postMessage("portfolio-pdf-worker-ready"); setTimeout(() => { throw new Error("Synthetic worker failure after readiness"); }, 0);',
        }),
      );
      await open();
      await expect(
        dialog.getByText(/This document could not be displayed/),
      ).toBeVisible();
      await expect.poll(() => activeWorkers(page)).toBe(1);
      await close();
      await page.unroute(`**/assets/${workerFile}`);

      // A syntactically valid worker that announces readiness but never answers
      // PDF.js requests must still be released promptly when its view is closed.
      const readyCount = await page.evaluate(
        () =>
          (window as unknown as { workerAudit: { ready: number } }).workerAudit
            .ready,
      );
      await page.route(`**/assets/${workerFile}`, (route) =>
        route.fulfill({
          contentType: "text/javascript",
          body: 'self.postMessage("portfolio-pdf-worker-ready");',
        }),
      );
      await open();
      await expect
        .poll(() =>
          page.evaluate(
            () =>
              (window as unknown as { workerAudit: { ready: number } })
                .workerAudit.ready,
          ),
        )
        .toBe(readyCount + 1);
      await expect(
        dialog.getByText("Loading document…", { exact: true }),
      ).toBeVisible();
      await close();
      await expect.poll(() => activeWorkers(page), { timeout: 2500 }).toBe(1);
      await page.unroute(`**/assets/${workerFile}`);

      const rawWorker = assets.find((name) =>
        /^pdf\.worker.*\.mjs$/.test(name),
      );
      assert.ok(rawWorker);
      await page.route(`**/assets/${rawWorker}`, (route) =>
        route.fulfill({
          status: 404,
          contentType: "text/plain",
          body: "Temporarily unavailable worker module",
        }),
      );
      await open();
      await expect(
        dialog.getByText(/This document could not be displayed/),
      ).toBeVisible();
      await expect.poll(() => activeWorkers(page)).toBe(1);
      await close();
      await page.unroute(`**/assets/${rawWorker}`);

      // Failure of the next native worker must not poison the already rendered cover,
      // later workers, or parent-owned draft state.
      let failing = true;
      await page.route(`**/assets/${workerFile}`, (route) =>
        failing ? route.abort("failed") : route.continue(),
      );
      await open();
      await expect(
        dialog.getByText(/This document could not be displayed/),
      ).toBeVisible();
      await expect(
        dialog.getByRole("link", { name: "Download", exact: true }),
      ).toHaveAttribute("href", "/assets/resume/sample-resume.pdf");
      await expect(preview).toHaveAttribute("data-status", "ready");
      await expect.poll(() => activeWorkers(page)).toBe(1);
      failing = false;
      await close();
      await open();
      await ready();
      await expect.poll(() => activeWorkers(page)).toBe(2);
      // Message decoding errors after the document has loaded also stay local.
      await page.evaluate(() =>
        (
          window as unknown as { workerAudit: { workers: Worker[] } }
        ).workerAudit.workers
          .at(-1)!
          .dispatchEvent(new MessageEvent("messageerror")),
      );
      await expect(
        dialog.getByText(/This document could not be displayed/),
      ).toBeVisible();
      await expect.poll(() => activeWorkers(page)).toBe(1);
      await close();
      await open();
      await ready();
      await expect.poll(() => activeWorkers(page)).toBe(2);
      await dialog
        .getByRole("button", {
          name: "Toggle independent preview",
          exact: true,
        })
        .click();
      await expect(preview).toHaveCount(0);
      await expect.poll(() => activeWorkers(page)).toBe(1);
      await dialog
        .getByRole("button", { name: "Zoom in", exact: true })
        .click();
      await ready();
      await dialog
        .getByRole("button", {
          name: "Toggle independent preview",
          exact: true,
        })
        .click();
      await expect(preview).toHaveAttribute("data-status", "ready");
      await expect.poll(() => activeWorkers(page)).toBe(2);
      await close();
      await expect.poll(() => activeWorkers(page)).toBe(1);
      await expect(page.getByLabel("Draft name", { exact: true })).toHaveValue(
        "Unsaved changes survive worker failure",
      );

      // Cancel while the new worker script is still in flight. A late response must
      // not resurrect the dismissed viewer or terminate the independent preview.
      await page.unroute(`**/assets/${workerFile}`);
      let release!: () => void, entered!: () => void;
      const pending = new Promise<void>((resolve) => (release = resolve));
      const requested = new Promise<void>((resolve) => (entered = resolve));
      await page.route(`**/assets/${workerFile}`, async (route) => {
        entered();
        await pending;
        await route.continue().catch(() => undefined);
      });
      try {
        await open();
        await requested;
        await expect(
          dialog.getByText("Loading document…", { exact: true }),
        ).toBeVisible();
        await close();
        await expect.poll(() => activeWorkers(page)).toBe(1);
        release();
        await page.unroute(`**/assets/${workerFile}`);
        await open();
        await ready();
        await close();
        await expect(preview).toHaveAttribute("data-status", "ready");
      } finally {
        release();
      }
      await page
        .getByRole("button", { name: "Toggle preview", exact: true })
        .click();
      await expect.poll(() => activeWorkers(page)).toBe(0);
      await expect(page.getByLabel("Draft name", { exact: true })).toHaveValue(
        "Unsaved changes survive worker failure",
      );
      assert.deepEqual(errors, []);
    } finally {
      await browser.close();
      if (server)
        await new Promise<void>((resolve) => server!.close(() => resolve()));
      assert.equal(path.dirname(fixture), parent);
      assert.ok(path.basename(fixture).startsWith("pdf-worker-recovery-"));
      await fs.rm(fixture, { recursive: true, force: true });
    }
  },
);
