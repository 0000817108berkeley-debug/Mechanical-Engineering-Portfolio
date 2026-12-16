/** Optional, bounded endurance check. It never writes repository content or uses port 5173. */
import assert from "node:assert/strict";
import { promises as fs } from "node:fs";
import path from "node:path";
import { createHash } from "node:crypto";
import { chromium, expect, type Page } from "@playwright/test";
import react from "@vitejs/plugin-react";
import { createServer, type ViteDevServer } from "vite";
import { localEditorPlugin } from "../server/local-editor";
import { pdfAssets } from "../build/pdf-assets";
import { textId } from "../src/text/textIds";
import type { PortfolioData } from "../src/types";

const argument = (name: string, fallback: number) =>
  Number(
    process.argv
      .find((value) => value.startsWith(`--${name}=`))
      ?.split("=")[1] ?? fallback,
  );
const cycles = argument("cycles", 60),
  period = argument("period-ms", 26_000);
assert(Number.isInteger(cycles) && cycles >= 1 && cycles <= 120);
assert(Number.isFinite(period) && period >= 0 && period <= 30_000);
const repository = process.cwd(),
  parent = path.join(repository, ".local");
await fs.mkdir(parent, { recursive: true });
const runDirectory = await fs.mkdtemp(path.join(parent, "media-stress-"));
const directory = path.join(runDirectory, "snapshot"),
  reportPath = path.join(runDirectory, "report.jsonl");
await fs.mkdir(directory);
await fs.cp(path.join(repository, "src"), path.join(directory, "src"), {
  recursive: true,
});
await fs.copyFile(
  path.join(repository, "index.html"),
  path.join(directory, "index.html"),
);
async function hashTree(root: string) {
  const hash = createHash("sha256");
  let files = 0;
  async function walk(folder: string) {
    for (const entry of (
      await fs.readdir(folder, { withFileTypes: true })
    ).sort((a, b) => a.name.localeCompare(b.name))) {
      const file = path.join(folder, entry.name);
      if (entry.isDirectory()) await walk(file);
      else if (entry.isFile()) {
        const relative = path.relative(root, file).replaceAll("\\", "/");
        if (relative === "content/portfolio.json") continue;
        hash.update(relative + "\0");
        hash.update(await fs.readFile(file));
        hash.update("\0");
        files++;
      }
    }
  }
  await walk(root);
  return {
    sha256: hash.digest("hex"),
    files,
    excludes: ["content/portfolio.json (controlled fixture data)"],
  };
}
const frozenSource = await hashTree(path.join(directory, "src"));
const lockHash = createHash("sha256")
  .update(await fs.readFile(path.join(repository, "package-lock.json")))
  .digest("hex");
const content = path.join(directory, "src/content/portfolio.json");
const data = JSON.parse(await fs.readFile(content, "utf8")) as PortfolioData;
const imageFiles = [
  "assets/nature/forest.jpg",
  "assets/nature/coast.jpg",
  "assets/nature/lake.jpg",
  "assets/nature/mountain.jpg",
];
data.textStyleVersion = 2;
data.textStyles = [];
data.copy = {};
data.profile.name = "Stress owner";
data.settings.showPlaceholders = true;
data.profile.resume = {
  id: "shared",
  title: "Stress resume",
  category: "Resume",
  kind: "pdf",
  src: "assets/resume/sample-resume.pdf",
  sample: false,
};
data.profile.resumePreview = "assets/resume/sample-resume.png";
data.profile.photo = {
  ...data.profile.photo,
  src: imageFiles[0],
  hidden: false,
  sample: false,
};
const photoIds = [
  "shared",
  "two",
  "three",
  "four",
  "five",
  "six",
  "seven",
  "shared--tail",
];
data.nature = {
  title: "Stress nature",
  description: "",
  photos: photoIds.map((id, index) => ({
    id,
    src: imageFiles[index % 4],
    alt: `Nature ${index}`,
    caption: `Nature caption ${index}`,
    sample: false,
  })),
};
data.afrotc = {
  title: "Stress other gallery",
  description: "",
  photos: photoIds.map((id, index) => ({
    id,
    src: imageFiles[(index + 2) % 4],
    alt: `Other ${index}`,
    caption: `Other caption ${index}`,
    sample: false,
  })),
};
data.projects = Array.from({ length: 6 }, (_, index) => ({
  ...data.projects[0],
  id: `stress-project-${index}`,
  title: `Stress project ${index}`,
  year: 2026,
  hidden: false,
  sample: false,
  doNotExpand: false,
  cover: imageFiles[index % 4],
  coverSample: false,
  blocks: [
    {
      id: "shared",
      type: "image" as const,
      title: `Project image ${index}`,
      src: imageFiles[index % 4],
      sample: false,
    },
  ],
}));
data.customSections = [
  {
    id: "stress",
    title: "Stress custom",
    description: "",
    entries: Array.from({ length: 4 }, (_, index) => ({
      id: `entry-${index}`,
      title: `Stress entry ${index}`,
      thumbnail: imageFiles[index],
      thumbnailSample: false,
      description: "",
      acquiredHow: "",
      images: [],
      blocks: [],
      resources: [
        {
          id: "shared",
          title: `Stress document ${index}`,
          category: "Stress file",
          kind: "image" as const,
          src: imageFiles[index],
          sample: false,
        },
      ],
    })),
  },
];
await fs.writeFile(content, JSON.stringify(data));
const initialFixtureHash = createHash("sha256")
  .update(JSON.stringify(data))
  .digest("hex");
const report = async (record: Record<string, unknown>) => {
  const row = { at: new Date().toISOString(), ...record };
  await fs.appendFile(reportPath, JSON.stringify(row) + "\n");
  console.log(JSON.stringify(row));
};
let server: ViteDevServer | undefined, page: Page | undefined;
const browser = await chromium.launch({ channel: "chrome", headless: true });
const started = Date.now(),
  errors: string[] = [],
  metrics: Record<string, unknown>[] = [];
let refreshes = 0,
  completed = 0,
  workersCreated = 0,
  workersClosed = 0,
  peakWorkers = 0;
try {
  await report({
    event: "start",
    directory: runDirectory,
    cycles,
    periodMs: period,
    frozenSource,
    initialFixtureHash,
    lockHash,
    browser: browser.version(),
    scope:
      "Dedicated local Chrome/Vite fixture. HMR ESM cache can retain module versions; heap numbers are not a production memory-leak claim.",
  });
  server = await createServer({
    configFile: false,
    root: directory,
    cacheDir: path.join(directory, ".vite"),
    publicDir: path.join(repository, "public"),
    plugins: [react(), localEditorPlugin(), pdfAssets()],
    logLevel: "silent",
    server: { host: "127.0.0.1", port: 0, fs: { allow: [repository] } },
  });
  await server.listen();
  const address = server.httpServer!.address();
  assert(address && typeof address !== "string");
  const origin = `http://127.0.0.1:${address.port}`;
  page = await browser.newPage({
    viewport: { width: 1440, height: 1000 },
    reducedMotion: "reduce",
  });
  page.setDefaultTimeout(12_000);
  page.on("pageerror", (error) => errors.push(error.message));
  page.on("worker", (worker) => {
    workersCreated++;
    peakWorkers = Math.max(peakWorkers, page!.workers().length);
    worker.on("close", () => workersClosed++);
  });
  await page.route("**/*", async (route) => {
    const url = new URL(route.request().url());
    if (url.protocol === "http:" && url.origin === origin)
      await route.continue();
    else if (["data:", "blob:"].includes(url.protocol)) await route.continue();
    else {
      errors.push(`Unexpected external request: ${url.origin}`);
      await route.abort();
    }
  });
  const cdp = await page.context().newCDPSession(page);
  await cdp.send("Performance.enable");
  const sample = async (label: string, cycle: number) => {
    await cdp.send("HeapProfiler.collectGarbage");
    const heap = await cdp.send("Runtime.getHeapUsage"),
      dom = await cdp.send("Memory.getDOMCounters");
    const ui = await page!.evaluate(() => ({
      elements: document.querySelectorAll("*").length,
      dialogs: document.querySelectorAll("dialog").length,
      canvases: document.querySelectorAll("canvas").length,
      bodyOverflow: document.body.style.overflow,
    }));
    const row = {
      event: "sample",
      label,
      cycle,
      refreshes,
      elapsedSeconds: (Date.now() - started) / 1000,
      heap,
      dom,
      ui,
      workers: page!.workers().length,
      workersCreated,
      workersClosed,
    };
    metrics.push(row);
    await report(row);
  };
  await page.goto(origin);
  await expect(page.locator(".intro-title h1")).toContainText(
    data.profile.name,
  );
  const write = async (checkName = true) => {
    data.profile.name = `Stress source ${++refreshes}`;
    await fs.writeFile(content, JSON.stringify(data));
    if (checkName)
      await expect(page!.locator(".intro-title h1")).toContainText(
        data.profile.name,
      );
  };
  const closeAll = async () => {
    for (
      let count = 0;
      count < 5 && (await page!.locator("dialog").count());
      count++
    ) {
      const previous = await page!.locator("dialog").count();
      await page!.keyboard.press("Escape");
      await expect(page!.locator("dialog")).toHaveCount(previous - 1);
    }
    await expect(page!.locator("dialog")).toHaveCount(0);
  };
  const lightbox = page.locator("dialog.lightbox"),
    stage = lightbox.locator(".lightbox-stage img");
  const nature = page.locator(".photo-subsection").filter({
    has: page.getByRole("heading", { name: "Stress nature", exact: true }),
  });
  const openEntry = async (index: number) =>
    page!
      .locator(".custom-entry-tile")
      .filter({ hasText: data.customSections![0].entries[index].title })
      .click();
  await sample("initial", 0);
  for (let cycle = 0; cycle < cycles; cycle++) {
    const cycleStart = Date.now(),
      variant = cycle % 6,
      round = Math.floor(cycle / 6),
      file = imageFiles[(round + 1) % 4];
    await page.setViewportSize({ width: 1440, height: 1000 });
    if (variant === 0) {
      const position = round % data.nature.photos.length,
        chosen = data.nature.photos[position];
      await nature.locator(".gallery-photo").nth(position).click();
      chosen.src = file;
      chosen.caption = `Direct current ${cycle}`;
      data.nature.photos.reverse();
      await write();
      await expect(stage).toHaveAttribute("src", `/${file}`);
      await expect(
        lightbox.locator(".lightbox-caption p [data-text-id]"),
      ).toHaveAttribute(
        "data-text-id",
        textId("nature", "photos", chosen.id, "caption"),
      );
      await expect(lightbox).toHaveAccessibleName(chosen.caption);
      const index = data.nature.photos.indexOf(chosen);
      await page.keyboard.press("ArrowRight");
      const next = data.nature.photos[(index + 1) % data.nature.photos.length];
      await expect(stage).toHaveAttribute("src", `/${next.src}`);
      next.hidden = true;
      await write();
      await expect(stage).not.toHaveAttribute("alt", next.alt);
      await closeAll();
      next.hidden = false;
      await write();
    } else if (variant === 1) {
      const index = round % data.projects.length,
        project = data.projects[index],
        block = project.blocks[0];
      await page
        .locator(".project-tile")
        .filter({ hasText: project.title })
        .click();
      await page.locator("dialog .block-image").click();
      block.src = file;
      block.title = `Derived current ${cycle}`;
      await write();
      await expect(stage).toHaveAttribute("src", `/${file}`);
      await expect(
        lightbox.locator(".lightbox-caption p [data-text-id]"),
      ).toHaveAttribute(
        "data-text-id",
        textId("projects", project.id, "blocks", block.id, "title"),
      );
      block.sample = true;
      await write();
      await expect(stage).toHaveAttribute("data-empty-image", "true");
      data.settings.showPlaceholders = false;
      await write();
      await expect(lightbox).toHaveCount(0);
      block.sample = false;
      data.settings.showPlaceholders = true;
      await write();
      await page.locator("dialog .block-image").click();
      project.doNotExpand = true;
      await write();
      await expect(page.locator("dialog")).toHaveCount(0);
      project.doNotExpand = false;
      await write();
    } else if (variant === 2) {
      const index = round % 4,
        section = data.customSections![0],
        entry = section.entries[index];
      await openEntry(index);
      await page.locator("dialog .custom-entry-cover").click();
      entry.thumbnail = file;
      await write();
      await expect(stage).toHaveAttribute("src", `/${file}`);
      await expect(
        lightbox.locator(".lightbox-caption p [data-text-id]"),
      ).toHaveAttribute(
        "data-text-id",
        textId("customSections", section.id, "entries", entry.id, "title"),
      );
      if (round % 2) entry.hidden = true;
      else section.hidden = true;
      await write();
      await expect(page.locator("dialog")).toHaveCount(0);
      entry.hidden = false;
      section.hidden = false;
      await write();
      await expect(page.locator("dialog")).toHaveCount(0);
    } else if (variant === 3) {
      const index = round % 4,
        entry = data.customSections![0].entries[index],
        resource = entry.resources[0];
      resource.kind = round % 2 ? "pdf" : "image";
      resource.src =
        resource.kind === "pdf" ? "assets/coursework/sample-report.pdf" : file;
      await write();
      await openEntry(index);
      await page.locator("dialog .resource-row").click();
      const viewer = page.locator("dialog.document-modal");
      await expect(viewer).toHaveAccessibleName(resource.title);
      await expect(viewer.locator("h2 [data-text-id]")).toHaveAttribute(
        "data-text-id",
        textId(
          "customSections",
          "stress",
          "entries",
          entry.id,
          "resources",
          "shared",
          "title",
        ),
      );
      await expect(
        viewer.getByRole("link", { name: "Download", exact: true }),
      ).toHaveAttribute("href", `/${resource.src}`);
      if (resource.kind === "pdf") {
        await expect(viewer.locator("canvas").first()).toBeVisible();
        await expect(viewer.locator(".pdf-text-layer").first()).not.toBeEmpty();
        await sample("open-pdf", cycle + 1);
        resource.src = "assets/coursework/sample-notes.pdf";
      } else resource.src = imageFiles[(round + 2) % 4];
      resource.title = `Current document ${cycle}`;
      await write();
      await expect(viewer).toHaveAccessibleName(resource.title);
      await expect(
        viewer.getByRole("link", { name: "Download", exact: true }),
      ).toHaveAttribute("href", `/${resource.src}`);
      if (resource.kind === "image")
        await expect(viewer.locator(".document-image")).toHaveAttribute(
          "src",
          `/${resource.src}`,
        );
      else await expect(viewer.locator("canvas").first()).toBeVisible();
      entry.doNotExpand = true;
      await write();
      await expect(page.locator("dialog")).toHaveCount(0);
      entry.doNotExpand = false;
      await write();
    } else if (variant === 4) {
      await page
        .getByRole("button", { name: "Developer Mode", exact: true })
        .click();
      const editor = page.locator("dialog");
      await expect(
        editor.getByRole("button", { name: "Save changes", exact: true }),
      ).toBeEnabled();
      const draft = `Unsaved draft ${cycle}`;
      await editor.getByLabel("Name", { exact: true }).fill(draft);
      await editor
        .getByRole("button", { name: "Preview public view", exact: true })
        .click();
      await expect(page.locator(".intro-title h1")).toContainText(draft);
      data.nature.photos[0].caption = `Disk caption ${cycle}`;
      await write(false);
      await expect(page.locator(".content-sync-notice")).toBeVisible();
      await expect(page.locator(".intro-title h1")).toContainText(draft);
      await nature.locator(".gallery-photo").first().click();
      await closeAll();
      await page
        .getByRole("button", { name: "Return to editing", exact: true })
        .click();
      await expect(editor.getByLabel("Name", { exact: true })).toHaveValue(
        draft,
      );
      await editor
        .getByRole("button", { name: "Discard changes", exact: true })
        .click();
      await editor
        .getByRole("button", { name: "Discard unsaved changes", exact: true })
        .click();
      await expect(editor.getByLabel("Name", { exact: true })).toHaveValue(
        data.profile.name,
      );
      await editor
        .getByRole("button", { name: "Exit Developer Mode", exact: true })
        .click();
      await expect(page.locator(".intro-title h1")).toContainText(
        data.profile.name,
      );
    } else {
      for (const width of [390, 768, 1440]) {
        await page.setViewportSize({ width, height: 900 });
        await nature.locator(".gallery-photo").first().click();
        await expect(stage).toHaveAttribute(
          "src",
          `/${data.nature.photos[0].src}`,
        );
        await page.keyboard.press("ArrowRight");
        await page.keyboard.press("ArrowLeft");
        await expect(stage).toHaveAttribute(
          "src",
          `/${data.nature.photos[0].src}`,
        );
        await closeAll();
      }
      data.nature.photos[0].caption = `After rapid closes ${cycle}`;
      await write();
    }
    await closeAll();
    assert.deepEqual(errors, []);
    completed++;
    await report({
      event: "cycle",
      completed,
      variant,
      refreshes,
      activeMs: Date.now() - cycleStart,
    });
    const remaining = period - (Date.now() - cycleStart);
    if (remaining > 0)
      await new Promise((resolve) => setTimeout(resolve, remaining));
    if (completed % 6 === 0 || completed === cycles) {
      await page.evaluate(
        () =>
          new Promise<void>((resolve) =>
            requestAnimationFrame(() => requestAnimationFrame(() => resolve())),
          ),
      );
      await sample("settled", completed);
    }
  }
  await sample("final", completed);
  await report({
    event: "complete",
    completed,
    refreshes,
    elapsedSeconds: (Date.now() - started) / 1000,
    workersCreated,
    workersClosed,
    peakWorkers,
    pageErrors: errors,
    metrics: metrics.length,
  });
} catch (error) {
  if (page)
    await page
      .screenshot({
        path: path.join(runDirectory, "failure.png"),
        fullPage: true,
      })
      .catch(() => {});
  await report({
    event: "failure",
    completed,
    refreshes,
    elapsedSeconds: (Date.now() - started) / 1000,
    error: String(error),
    stack: error instanceof Error ? error.stack : undefined,
    pageErrors: errors,
  });
  process.exitCode = 1;
} finally {
  await browser.close();
  await server?.close();
  await report({ event: "closed", workersCreated, workersClosed, reportPath });
}
