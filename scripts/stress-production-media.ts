/** Production-only owner/media endurance fixture. No live website or repository content writes. */
import assert from "node:assert/strict";
import { promises as fs, createWriteStream } from "node:fs";
import path from "node:path";
import { createHash } from "node:crypto";
import { build } from "vite";
import react from "@vitejs/plugin-react";
import { chromium, expect, type Locator } from "@playwright/test";
import { hostedFixture } from "../server/hosted-test-fixture";
import worker from "../server/hosted";
import { pdfAssets } from "../build/pdf-assets";
import type { PortfolioData } from "../src/types";
import { textId } from "../src/text/textIds";

const argument = (name: string, fallback: number) =>
  Number(
    process.argv
      .find((value) => value.startsWith(`--${name}=`))
      ?.split("=")[1] ?? fallback,
  );
const cycles = argument("cycles", 50),
  period = argument("period-ms", 30_000);
const probe = process.argv
  .find((value) => value.startsWith("--probe="))
  ?.split("=")[1];
assert(probe === undefined || ["open", "edit", "import"].includes(probe));
// The installed Playwright setInputFiles path retains an internal retargeted
// ElementHandle. Native File events exercise the same app handler without that artifact.
const inputMode =
  process.argv
    .find((value) => value.startsWith("--input-mode="))
    ?.split("=")[1] ?? "native";
assert(["payload", "path", "native"].includes(inputMode));
assert(
  Number.isInteger(cycles) &&
    cycles > 0 &&
    cycles <= 100 &&
    period >= 0 &&
    period <= 30_000,
);
const repository = process.cwd(),
  parent = path.join(repository, ".local");
await fs.mkdir(parent, { recursive: true });
const directory = await fs.mkdtemp(
    path.join(parent, "production-media-stress-"),
  ),
  snapshot = path.join(directory, "snapshot");
await fs.mkdir(snapshot);
await fs.cp(path.join(repository, "src"), path.join(snapshot, "src"), {
  recursive: true,
});
await fs.copyFile(
  path.join(repository, "index.html"),
  path.join(snapshot, "index.html"),
);
const hash = createHash("sha256");
let files = 0;
async function hashSource(folder: string) {
  for (const item of (await fs.readdir(folder, { withFileTypes: true })).sort(
    (a, b) => a.name.localeCompare(b.name),
  )) {
    const file = path.join(folder, item.name),
      relative = path
        .relative(path.join(snapshot, "src"), file)
        .replaceAll("\\", "/");
    if (item.isDirectory()) await hashSource(file);
    else if (relative !== "content/portfolio.json") {
      hash.update(relative + "\0");
      hash.update(await fs.readFile(file));
      hash.update("\0");
      files++;
    }
  }
}
await hashSource(path.join(snapshot, "src"));
const frozenSource = {
  sha256: hash.digest("hex"),
  files,
  excludes: ["controlled portfolio.json fixture data"],
};
const reportPath = path.join(directory, "report.jsonl"),
  started = Date.now();
const report = async (record: Record<string, unknown>) => {
  const row = { at: new Date().toISOString(), ...record };
  await fs.appendFile(reportPath, JSON.stringify(row) + "\n");
  console.log(JSON.stringify(row));
};
const fixture = await hostedFixture();
const data = JSON.parse(
  await fs.readFile(path.join(snapshot, "src/content/portfolio.json"), "utf8"),
) as PortfolioData;
data.textStyleVersion = 2;
data.textStyles = [];
data.copy = {};
data.settings.showPlaceholders = true;
data.profile.name = "Production stress owner";
data.profile.resume = {
  id: "shared",
  kind: "pdf",
  src: "assets/resume/sample-resume.pdf",
  title: "Production stress resume",
  category: "Resume",
  sample: false,
};
data.profile.resumePreview = data.profile.resume.src;
data.nature = {
  title: "Production gallery",
  description: "",
  photos: [
    {
      id: "shared",
      src: "assets/nature/forest.jpg",
      alt: "First production photograph",
      caption: "First caption",
    },
    {
      id: "other--item",
      src: "assets/nature/coast.jpg",
      alt: "Second production photograph",
      caption: "Second caption",
    },
  ],
};
data.afrotc = {
  title: "Other production gallery",
  description: "",
  photos: [{ ...data.nature.photos[0], src: "assets/nature/lake.jpg" }],
};
data.customSections = [
  {
    id: "production",
    title: "Production documents",
    description: "",
    entries: [
      {
        id: "shared",
        title: "Production entry",
        thumbnail: "assets/nature/mountain.jpg",
        thumbnailSample: false,
        description: "",
        acquiredHow: "",
        blocks: [],
        images: [],
        resources: [
          {
            id: "shared",
            title: "Nested production PDF",
            category: "PDF",
            kind: "pdf",
            src: "assets/coursework/sample-report.pdf",
          },
        ],
      },
    ],
  },
];
let saved = structuredClone(data),
  completed = 0,
  saves = 0,
  imports = 0,
  failuresInjected = 0;
fixture.db.sqlite
  .prepare(
    "INSERT INTO portfolio_data(id,json,revision,updated_at) VALUES(1,?,1,?)",
  )
  .run(JSON.stringify(data), Math.floor(Date.now() / 1000));
await fs.writeFile(
  path.join(snapshot, "src/content/portfolio.json"),
  JSON.stringify(data),
);
await report({
  event: "building",
  directory,
  frozenSource,
  cycles,
  probe,
  inputMode,
  periodMs: period,
  scope:
    "Production bundles, real hosted API with in-memory SQLite/R2 adapter, browser-local HTTPS request fulfillment; no Vite HMR or public requests.",
});
await build({
  configFile: false,
  root: snapshot,
  base: "/",
  publicDir: path.join(repository, "public"),
  plugins: [react(), pdfAssets()],
  define: { "import.meta.env.VITE_HOSTED_EDITOR": '"true"' },
  logLevel: "silent",
  build: { outDir: "dist", emptyOutDir: true },
});
const dist = path.join(snapshot, "dist"),
  assetNames = await fs.readdir(path.join(dist, "assets"));
const wrapper = (
  await Promise.all(
    assetNames
      .filter((name) => /^pdf\.worker.*\.js$/.test(name))
      .map(async (name) => ({
        name,
        source: await fs.readFile(path.join(dist, "assets", name), "utf8"),
      })),
  )
).find((item) => item.source.includes("portfolio-pdf-worker-ready"))?.name;
const rawWorker = assetNames.find((name) => /^pdf\.worker.*\.mjs$/.test(name));
assert(wrapper && rawWorker);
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
const browser = await chromium.launch({ channel: "chrome", headless: true }),
  context = await browser.newContext({
    viewport: { width: 1440, height: 1000 },
    reducedMotion: "reduce",
    serviceWorkers: "block",
  });
const page = await context.newPage(),
  errors: string[] = [];
let created = 0,
  closed = 0,
  peakWorkers = 0,
  failPath: string | undefined,
  apiWrites = 0;
page.setDefaultTimeout(12_000);
page.on("pageerror", (error) => errors.push(error.message));
page.on("worker", (item) => {
  created++;
  peakWorkers = Math.max(peakWorkers, page.workers().length);
  item.on("close", () => closed++);
});
try {
  const auth = await fixture.login();
  assert(auth.data.authenticated);
  const split = auth.cookie.indexOf("=");
  await context.addCookies([
    {
      name: auth.cookie.slice(0, split),
      value: auth.cookie.slice(split + 1),
      domain: "portfolio.test",
      path: "/",
      secure: true,
      httpOnly: true,
      sameSite: "Strict",
    },
  ]);
  await context.route("**/*", async (route) => {
    const request = route.request(),
      url = new URL(request.url());
    if (url.origin !== "https://portfolio.test") {
      errors.push(`Unexpected external request: ${url.origin}`);
      return route.abort();
    }
    if (url.pathname.startsWith("/api/")) {
      if (!["GET", "HEAD"].includes(request.method())) apiWrites++;
      const requestBody = request.postDataBuffer();
      const response = await worker.fetch(
        new Request(request.url(), {
          method: request.method(),
          headers: request.headers(),
          body: requestBody ? Uint8Array.from(requestBody).buffer : undefined,
        }),
        fixture.env,
      );
      return route.fulfill({
        status: response.status,
        headers: Object.fromEntries(response.headers),
        body: Buffer.from(await response.arrayBuffer()),
      });
    }
    if (failPath === url.pathname) {
      failuresInjected++;
      return route.fulfill({
        status: 404,
        contentType: "text/plain",
        body: "Controlled temporary worker outage",
      });
    }
    const file = path.resolve(
        dist,
        url.pathname === "/"
          ? "index.html"
          : `.${decodeURIComponent(url.pathname)}`,
      ),
      relative = path.relative(dist, file);
    if (relative.startsWith("..") || path.isAbsolute(relative))
      return route.fulfill({ status: 404, body: "Not found" });
    try {
      return route.fulfill({
        status: 200,
        contentType: mime[path.extname(file)] ?? "application/octet-stream",
        headers: { "Cache-Control": "no-store" },
        body: await fs.readFile(file),
      });
    } catch {
      return route.fulfill({ status: 404, body: "Not found" });
    }
  });
  const cdp = await context.newCDPSession(page);
  let stopped = false;
  const stopRequested = () =>
    fs.access(path.join(directory, "STOP")).then(
      () => true,
      () => false,
    );
  const captureHeap = async () => {
    const stream = createWriteStream(
      path.join(directory, "stopped.heapsnapshot"),
    );
    const chunk = (event: { chunk: string }) => {
      stream.write(event.chunk);
    };
    cdp.on("HeapProfiler.addHeapSnapshotChunk", chunk);
    try {
      await cdp.send("HeapProfiler.takeHeapSnapshot", {
        reportProgress: false,
      });
    } finally {
      cdp.off("HeapProfiler.addHeapSnapshotChunk", chunk);
      await new Promise<void>((resolve, reject) => {
        stream.on("error", reject);
        stream.end(resolve);
      });
    }
  };
  const sample = async (label: string, cycle: number) => {
    await cdp.send("HeapProfiler.collectGarbage");
    await cdp.send("HeapProfiler.collectGarbage");
    await report({
      event: "sample",
      label,
      cycle,
      completed,
      imports,
      saves,
      elapsedSeconds: (Date.now() - started) / 1000,
      heap: await cdp.send("Runtime.getHeapUsage"),
      dom: await cdp.send("Memory.getDOMCounters"),
      ui: await page.evaluate(() => ({
        elements: document.querySelectorAll("*").length,
        dialogs: document.querySelectorAll("dialog").length,
        canvases: document.querySelectorAll("canvas").length,
        overflow: document.body.style.overflow,
      })),
      workers: page.workers().length,
      created,
      closed,
    });
  };
  await page.goto("https://portfolio.test/");
  const preview = page.locator(".resume-pdf-preview"),
    resumeButton = page.locator(".resume-preview"),
    viewer = page.locator("dialog.document-modal");
  await expect(page.locator(".intro-title h1")).toContainText(
    data.profile.name,
  );
  await expect(preview).toHaveAttribute("data-status", "ready");
  await expect.poll(() => page.workers().length).toBe(1);
  const enter = async () => {
    await page
      .locator(".developer-button")
      .filter({ hasText: /^(Developer Mode|Return to editing)$/ })
      .click();
    const editor = page
      .locator("dialog")
      .filter({
        has: page.getByRole("button", { name: "Save changes", exact: true }),
      });
    await expect(
      editor.getByRole("button", { name: "Save changes", exact: true }),
    ).toBeEnabled();
    return editor;
  };
  const close = async () => {
    const count = await page.locator("dialog").count();
    await page.keyboard.press("Escape");
    await expect(page.locator("dialog")).toHaveCount(count - 1);
  };
  const pdfReady = async () => {
    await expect(viewer.locator("canvas").first()).toBeVisible();
    await expect(viewer.locator(".pdf-text-layer").first()).not.toBeEmpty();
  };
  const importDraft = async (editor: Locator, next: PortfolioData) => {
    const input = editor.locator(
        'input[type="file"][accept=".json,application/json"]',
      ),
      body = JSON.stringify(next);
    if (inputMode === "native") {
      await input.evaluate((element, text) => {
        const transfer = new DataTransfer();
        transfer.items.add(
          new File([text], "owner-draft.json", { type: "application/json" }),
        );
        (element as HTMLInputElement).files = transfer.files;
        element.dispatchEvent(new Event("input", { bubbles: true }));
        element.dispatchEvent(new Event("change", { bubbles: true }));
      }, body);
    } else if (inputMode === "path") {
      const filename = path.join(directory, `owner-draft-${imports + 1}.json`);
      await fs.writeFile(filename, body);
      await input.setInputFiles(filename);
    } else
      await input.setInputFiles({
        name: "owner-draft.json",
        mimeType: "application/json",
        buffer: Buffer.from(body),
      });
    imports++;
  };
  const pdfFiles = [
    "assets/resume/sample-resume.pdf",
    "assets/coursework/sample-report.pdf",
    "assets/coursework/sample-notes.pdf",
  ];
  await sample("initial", 0);
  const loopStarted = Date.now();
  await report({
    event: "start",
    browser: browser.version(),
    frozenSource,
    loopStarted: new Date(loopStarted).toISOString(),
  });
  for (let cycle = 0; cycle < cycles; cycle++) {
    if (await stopRequested()) {
      stopped = true;
      await captureHeap();
      break;
    }
    const cycleStart = Date.now(),
      next = structuredClone(saved);
    next.profile.name = `Production draft ${cycle}`;
    next.profile.introduction =
      `Immutable owner draft ${cycle}. ` +
      "Engineering portfolio text. ".repeat(20);
    if (probe) {
      const editor = await enter();
      if (probe === "edit")
        await editor
          .getByLabel("Name", { exact: true })
          .fill(next.profile.name);
      if (probe === "import") {
        await importDraft(editor, next);
        await expect(editor.getByLabel("Name", { exact: true })).toHaveValue(
          next.profile.name,
        );
      }
      if (probe !== "open") {
        await editor
          .getByRole("button", { name: "Discard changes", exact: true })
          .click();
        await editor
          .getByRole("button", { name: "Discard unsaved changes", exact: true })
          .click();
        await expect(editor.getByLabel("Name", { exact: true })).toHaveValue(
          saved.profile.name,
        );
      }
      await editor
        .getByRole("button", { name: "Exit Developer Mode", exact: true })
        .click();
      await expect(page.locator("dialog")).toHaveCount(0);
      completed++;
      await sample(`probe-${probe}`, completed);
      assert.deepEqual(errors, []);
      continue;
    }
    next.profile.resume.src = pdfFiles[cycle % pdfFiles.length];
    next.profile.resumePreview = next.profile.resume.src;
    if (cycle % 2) next.nature.photos.reverse();
    next.nature.photos[0].caption = `Current production caption ${cycle}`;
    next.nature.photos[0].src =
      cycle % 2 ? "assets/nature/coast.jpg" : "assets/nature/forest.jpg";
    const editor = await enter();
    await importDraft(editor, next);
    await expect(editor.getByLabel("Name", { exact: true })).toHaveValue(
      next.profile.name,
    );
    await editor
      .getByRole("button", { name: "Preview public view", exact: true })
      .click();
    await expect(page.locator(".intro-title h1")).toContainText(
      next.profile.name,
    );
    await resumeButton.scrollIntoViewIfNeeded();
    await expect(preview).toHaveAttribute("data-status", "ready");
    await expect.poll(() => page.workers().length).toBe(1);
    if (cycle % 10 === 0) {
      failPath = `/assets/${cycle % 20 ? rawWorker : wrapper}`;
      await resumeButton.click();
      await expect(
        viewer.getByText(/This document could not be displayed/),
      ).toBeVisible();
      await expect(preview).toHaveAttribute("data-status", "ready");
      await expect.poll(() => page.workers().length).toBe(1);
      await close();
      failPath = undefined;
    }
    await resumeButton.click();
    await pdfReady();
    await expect(
      viewer.getByRole("link", { name: "Download", exact: true }),
    ).toHaveAttribute("href", `/${next.profile.resume.src}`);
    await expect.poll(() => page.workers().length).toBe(2);
    await page.setViewportSize({
      width: [390, 768, 1440][cycle % 3],
      height: 900,
    });
    await pdfReady();
    await close();
    await expect.poll(() => page.workers().length).toBe(1);
    await page.setViewportSize({ width: 1440, height: 1000 });
    const gallery = page
      .locator(".photo-subsection")
      .filter({
        has: page.getByRole("heading", {
          name: "Production gallery",
          exact: true,
        }),
      });
    await gallery.locator(".gallery-photo").first().click();
    await expect(page.locator(".lightbox-stage img")).toHaveAttribute(
      "src",
      `/${next.nature.photos[0].src}`,
    );
    await expect(
      page.locator(".lightbox-caption p [data-text-id]"),
    ).toHaveAttribute(
      "data-text-id",
      textId("nature", "photos", next.nature.photos[0].id, "caption"),
    );
    await page.keyboard.press("ArrowRight");
    await expect(page.locator(".lightbox-stage img")).toHaveAttribute(
      "src",
      `/${next.nature.photos[1].src}`,
    );
    await close();
    await expect(page.locator(".intro-title h1")).toContainText(
      next.profile.name,
    );
    const finalEditor = await enter();
    await expect(finalEditor.getByLabel("Name", { exact: true })).toHaveValue(
      next.profile.name,
    );
    if (cycle % 5 === 4) {
      await finalEditor
        .getByRole("button", { name: "Save changes", exact: true })
        .click();
      await expect(
        finalEditor.getByRole("button", {
          name: "Discard changes",
          exact: true,
        }),
      ).toBeDisabled();
      saved = next;
      saves++;
      const stored = fixture.db.sqlite
        .prepare("SELECT json FROM portfolio_data WHERE id=1")
        .get() as { json: string };
      assert.equal(JSON.parse(stored.json).profile.name, saved.profile.name);
    } else {
      await finalEditor
        .getByRole("button", { name: "Discard changes", exact: true })
        .click();
      await finalEditor
        .getByRole("button", { name: "Discard unsaved changes", exact: true })
        .click();
      await expect(finalEditor.getByLabel("Name", { exact: true })).toHaveValue(
        saved.profile.name,
      );
    }
    await finalEditor
      .getByRole("button", { name: "Exit Developer Mode", exact: true })
      .click();
    await expect(page.locator("dialog")).toHaveCount(0);
    await expect(page.locator(".intro-title h1")).toContainText(
      saved.profile.name,
    );
    await resumeButton.scrollIntoViewIfNeeded();
    await expect(preview).toHaveAttribute("data-status", "ready");
    await expect.poll(() => page.workers().length).toBe(1);
    assert.deepEqual(errors, []);
    completed++;
    await report({
      event: "cycle",
      completed,
      imports,
      saves,
      failuresInjected,
      activeMs: Date.now() - cycleStart,
      workers: page.workers().length,
    });
    const remaining = period - (Date.now() - cycleStart);
    if (remaining > 0)
      await new Promise((resolve) => setTimeout(resolve, remaining));
    if (completed % 5 === 0 || completed === cycles)
      await sample("settled-preview-mounted", completed);
  }
  // Let passive effects and bounded teardown settle without another user action.
  await new Promise((resolve) => setTimeout(resolve, 3000));
  await sample("final-preview-mounted", completed);
  await report({
    event: stopped ? "stopped" : "complete",
    completed,
    imports,
    saves,
    apiWrites,
    failuresInjected,
    elapsedSeconds: (Date.now() - loopStarted) / 1000,
    peakWorkers,
    created,
    closed,
    pageErrors: errors,
    expectedResidentWorkers: 1,
  });
} catch (error) {
  await page
    .screenshot({ path: path.join(directory, "failure.png"), fullPage: true })
    .catch(() => {});
  await report({
    event: "failure",
    completed,
    error: String(error),
    stack: error instanceof Error ? error.stack : undefined,
    pageErrors: errors,
  });
  process.exitCode = 1;
} finally {
  await browser.close();
  fixture.close();
  await report({ event: "closed", created, closed, reportPath });
}
