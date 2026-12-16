import assert from "node:assert/strict";
import { test } from "node:test";
import { promises as fs } from "node:fs";
import path from "node:path";
import { chromium, expect } from "@playwright/test";
import react from "@vitejs/plugin-react";
import { createServer } from "vite";
import { pdfAssets } from "../build/pdf-assets";
import { localEditorPlugin, within } from "./local-editor";
import type { PortfolioData } from "../src/types";
import { replaceResumeReference, resolveResume } from "../src/resume";

async function fixture(editable = false) {
  const repository = process.cwd();
  const parent = path.join(repository, ".local");
  await fs.mkdir(parent, { recursive: true });
  const directory = await fs.mkdtemp(path.join(parent, "resume-lifecycle-"));
  await fs.cp(path.join(repository, "src"), path.join(directory, "src"), {
    recursive: true,
  });
  await fs.copyFile(
    path.join(repository, "index.html"),
    path.join(directory, "index.html"),
  );
  if (editable)
    await fs.cp(
      path.join(repository, "public"),
      path.join(directory, "public"),
      { recursive: true },
    );
  const content = path.join(directory, "src/content/portfolio.json");
  const data = JSON.parse(await fs.readFile(content, "utf8")) as PortfolioData;
  data.profile.resume = {
    ...data.profile.resume,
    kind: "pdf",
    src: "assets/resume/sample-resume.pdf",
    sample: false,
    hidden: false,
  };
  data.profile.resumePreview = data.profile.resume.src;
  await fs.writeFile(content, JSON.stringify(data));
  const server = await createServer({
    configFile: false,
    root: directory,
    publicDir: path.join(editable ? directory : repository, "public"),
    cacheDir: path.join(directory, ".vite"),
    plugins: [react(), pdfAssets(), ...(editable ? [localEditorPlugin()] : [])],
    logLevel: "silent",
    server: { host: "127.0.0.1", port: 0, fs: { allow: [repository] } },
  });
  await server.listen();
  const address = server.httpServer!.address();
  assert(address && typeof address !== "string");
  const browser = await chromium.launch({ channel: "chrome", headless: true });
  const page = await browser.newPage({
    viewport: { width: 1440, height: 1000 },
    reducedMotion: "reduce",
  });
  const errors: string[] = [];
  page.on("pageerror", (error) => errors.push(error.message));
  return {
    repository,
    directory,
    data,
    page,
    errors,
    origin: `http://127.0.0.1:${address.port}`,
    write: () => fs.writeFile(content, JSON.stringify(data)),
    close: async () => {
      await browser.close();
      await server.close();
      assert(
        within(parent, directory) &&
          path.basename(directory).startsWith("resume-lifecycle-"),
      );
      await fs.rm(directory, { recursive: true, force: true });
    },
  };
}

test(
  "a failed viewer import stays inside the modal and can retry without blanking the page",
  { timeout: 60_000 },
  async () => {
    const f = await fixture();
    try {
      let failOnce = true;
      await f.page.route("**/src/components/DocumentViewer.tsx*", (route) => {
        if (failOnce) {
          failOnce = false;
          return route.abort("failed");
        }
        return route.continue();
      });
      await f.page.goto(f.origin);
      await f.page
        .getByRole("button", { name: "Open resume", exact: true })
        .click();
      await expect(f.page.getByRole("dialog").getByRole("alert")).toBeVisible();
      assert(
        await f.page
          .locator("#root")
          .evaluate((element) => element.childElementCount > 0),
      );
      await expect(f.page.locator("#summary h1")).toBeVisible();
      await expect(
        f.page
          .getByRole("dialog")
          .getByRole("link", { name: "Download", exact: true }),
      ).toHaveAttribute("href", /sample-resume\.pdf$/);
      await f.page
        .getByRole("button", { name: "Retry viewer", exact: true })
        .click();
      await expect(f.page.locator(".pdf-text-layer")).toContainText("KEVIN YI");
      await f.page.keyboard.press("Escape");
      await expect(f.page.getByRole("dialog")).toHaveCount(0);
      await expect(
        f.page.getByRole("button", { name: "Open resume", exact: true }),
      ).toBeFocused();
      assert.deepEqual(f.errors, []);
    } finally {
      await f.close();
    }
  },
);

test(
  "a legacy uploaded PDF remains visible with samples off without changing saved metadata or an intentional image cover",
  { timeout: 60_000 },
  async () => {
    const f = await fixture();
    try {
      const uploaded = "assets/uploads/personal-resume.pdf";
      const bytes = await fs.readFile(
        path.join(f.repository, "public/assets/resume/sample-resume.pdf"),
      );
      f.data.profile.resume.sample = true;
      f.data.profile.resumePreview = uploaded;
      f.data.settings.showPlaceholders = false;
      const original = structuredClone(f.data.profile);
      const resolved = resolveResume(f.data.profile);
      assert.equal(resolved.resource.src, uploaded);
      assert.equal(resolved.resource.sample, false);
      assert.equal(resolved.resource.title, original.resume.title);
      assert.deepEqual(f.data.profile, original);
      const cover = replaceResumeReference(
        original,
        "preview",
        "assets/uploads/custom-cover.png",
      );
      assert.equal(cover.resume.src, uploaded);
      assert.equal(cover.resume.sample, false);
      assert.equal(
        resolveResume(replaceResumeReference(original, "preview", "")).resource
          .src,
        uploaded,
      );
      const sampleOnly = {
        ...original,
        resumePreview: "assets/resume/sample-resume.png",
      };
      assert.deepEqual(
        replaceResumeReference(
          sampleOnly,
          "preview",
          "assets/uploads/custom-cover.png",
        ).resume,
        sampleOnly.resume,
        "A sample document with an image cover stays a sample",
      );
      assert.deepEqual(f.data.profile, original);
      const realDocument = replaceResumeReference(original, "src", uploaded);
      const customCover = replaceResumeReference(
        realDocument,
        "preview",
        "assets/uploads/custom-cover.png",
      );
      assert.equal(resolveResume(customCover).resource.src, uploaded);
      assert.equal(
        resolveResume(customCover).previewSrc,
        "assets/uploads/custom-cover.png",
      );
      assert.equal(resolveResume(customCover).resource.sample, false);
      await f.write();
      const content = path.join(f.directory, "src/content/portfolio.json");
      const before = await fs.readFile(content, "utf8");
      await f.page.route("**/assets/uploads/personal-resume.pdf", (route) =>
        route.fulfill({ contentType: "application/pdf", body: bytes }),
      );
      await f.page.goto(f.origin);
      const trigger = f.page.getByRole("button", {
        name: "Open resume",
        exact: true,
      });
      await expect(trigger).toBeVisible();
      await expect(trigger).toHaveAttribute("data-resume-source", uploaded);
      await expect(f.page.locator(".resume-pdf-preview")).toHaveAttribute(
        "data-status",
        "ready",
      );
      await trigger.click();
      await expect(f.page.locator(".pdf-text-layer")).toContainText("KEVIN YI");
      await expect(
        f.page
          .getByRole("dialog")
          .getByRole("link", { name: "Download", exact: true }),
      ).toHaveAttribute("href", /assets\/uploads\/personal-resume\.pdf$/);
      await f.page.keyboard.press("Escape");
      assert.equal(await fs.readFile(content, "utf8"), before);
      f.data.profile.resume.hidden = true;
      await f.write();
      await expect(trigger).toHaveCount(0);
      assert.deepEqual(f.errors, []);
    } finally {
      await f.close();
    }
  },
);

test(
  "changing a legacy PDF cover preserves the actual document and explicit sample choices",
  { timeout: 90_000 },
  async () => {
    const f = await fixture(true);
    try {
      const page = f.page;
      const uploaded = "assets/uploads/cover-change-resume.pdf";
      const bytes = await fs.readFile(
        path.join(f.repository, "public/assets/resume/sample-resume.pdf"),
      );
      await fs.mkdir(path.join(f.directory, "public/assets/uploads"), {
        recursive: true,
      });
      await fs.writeFile(path.join(f.directory, "public", uploaded), bytes);
      f.data.profile.resume.sample = true;
      f.data.profile.resumePreview = uploaded;
      f.data.settings.showPlaceholders = false;
      await f.write();
      const content = path.join(f.directory, "src/content/portfolio.json");
      const before = await fs.readFile(content, "utf8");
      await page.goto(f.origin);
      const edit = async () => {
        await page
          .getByRole("button", { name: /^(Developer Mode|Return to editing)$/ })
          .click();
        await expect(
          page.locator("#editor-profile-resumePreview"),
        ).toBeEnabled();
      };
      const preview = () =>
        page
          .getByRole("button", { name: "Preview public view", exact: true })
          .click();
      const trigger = page.getByRole("button", {
        name: "Open resume",
        exact: true,
      });
      await expect(trigger).toBeVisible();
      await edit();
      await page
        .locator("#editor-profile-resumePreview")
        .fill("assets/nature/forest.jpg");
      await expect(page.locator("#editor-profile-resume-src")).toHaveValue(
        uploaded,
      );
      await expect(
        page.locator("#editor-profile-resume-sample"),
      ).not.toBeChecked();
      await preview();
      await expect(page.locator(".resume-preview > img")).toHaveAttribute(
        "src",
        /assets\/nature\/forest\.jpg$/,
      );
      await expect(trigger).toHaveAttribute("data-resume-source", uploaded);
      await trigger.click();
      await expect(page.locator(".pdf-text-layer")).toContainText("KEVIN YI");
      const downloadReady = page.waitForEvent("download");
      await page
        .getByRole("dialog")
        .getByRole("link", { name: "Download", exact: true })
        .click();
      const downloaded = await downloadReady;
      assert(
        (await fs.readFile((await downloaded.path())!)).equals(bytes),
        "Download must contain the same actual PDF bytes",
      );
      await page.keyboard.press("Escape");
      await edit();
      await page.locator("#editor-profile-resumePreview").fill("");
      await expect(page.locator("#editor-profile-resume-src")).toHaveValue(
        uploaded,
      );
      await preview();
      await expect(page.locator(".resume-pdf-preview")).toHaveAttribute(
        "data-status",
        "ready",
      );
      await trigger.click();
      await expect(
        page
          .getByRole("dialog")
          .getByRole("link", { name: "Download", exact: true }),
      ).toHaveAttribute("href", /assets\/uploads\/cover-change-resume\.pdf$/);
      await expect(page.locator(".pdf-text-layer")).toContainText("KEVIN YI");
      await page.keyboard.press("Escape");
      await edit();
      const resume = page
        .locator(".editor-object")
        .filter({ has: page.locator("#editor-profile-resume-src") });
      await resume.locator(":scope > summary").click();
      await page.locator("#editor-profile-resume-sample").check();
      await preview();
      await expect(trigger).toHaveCount(0);
      await edit();
      await resume.locator(":scope > summary").click();
      await page.locator("#editor-profile-resume-sample").uncheck();
      await preview();
      await expect(trigger).toHaveAttribute("data-resume-source", uploaded);
      assert.equal(await fs.readFile(content, "utf8"), before);
      assert.deepEqual(f.errors, []);
    } finally {
      await f.close();
    }
  },
);

test(
  "an open resume follows file changes and survives canceled loads, resize and component refresh",
  { timeout: 90_000 },
  async () => {
    const f = await fixture();
    try {
      const page = f.page;
      const trigger = page.getByRole("button", {
        name: "Open resume",
        exact: true,
      });
      const select = async (src: string, kind: "pdf" | "image") => {
        f.data.profile.resume.src = src;
        f.data.profile.resume.kind = kind;
        f.data.profile.resumePreview = src;
        await f.write();
        await expect(trigger).toHaveAttribute("data-resume-source", src);
      };
      await page.goto(f.origin);
      await expect(page.locator(".resume-pdf-preview")).toHaveAttribute(
        "data-status",
        "ready",
      );
      await trigger.click();
      await expect(page.locator(".pdf-text-layer")).toContainText("KEVIN YI");
      await select("assets/resume/sample-resume.png", "image");
      await expect(page.locator(".document-image")).toHaveAttribute(
        "src",
        /sample-resume\.png$/,
      );
      await expect(page.locator(".pdf-page")).toHaveCount(0);
      await expect(page.locator(".resume-preview > img")).toHaveAttribute(
        "src",
        /sample-resume\.png$/,
      );
      await select("assets/coursework/sample-presentation.pdf", "pdf");
      await expect(page.locator(".resume-pdf-preview")).toHaveAttribute(
        "data-status",
        "ready",
      );
      await expect(page.locator("#document-page-select option")).toHaveCount(3);
      await expect(page.locator(".pdf-text-layer").first()).not.toBeEmpty();
      // Refresh the actual components while their PDF workers and canvases are active.
      const refreshed = page.waitForResponse((response) =>
        response.url().includes("/src/components/DocumentViewer.tsx?t="),
      );
      await fs.appendFile(
        path.join(f.directory, "src/components/DocumentViewer.tsx"),
        "\n// Isolated lifecycle refresh.\n",
      );
      await fs.appendFile(
        path.join(f.directory, "src/components/ResumePreview.tsx"),
        "\n// Isolated lifecycle refresh.\n",
      );
      await refreshed;
      await expect(page.locator(".pdf-text-layer").first()).not.toBeEmpty();
      await expect(page.locator(".resume-pdf-preview")).toHaveAttribute(
        "data-status",
        "ready",
      );
      await page.keyboard.press("Escape");
      await expect(page.getByRole("dialog")).toHaveCount(0);
      const presentation = await fs.readFile(
        path.join(
          f.repository,
          "public/assets/coursework/sample-presentation.pdf",
        ),
      );
      let hold = true;
      let release: (() => void) | undefined;
      await page.route(
        "**/assets/coursework/sample-presentation.pdf",
        async (route) => {
          if (hold)
            await new Promise<void>((resolve) => {
              release = resolve;
            });
          try {
            await route.fulfill({
              contentType: "application/pdf",
              body: presentation,
            });
          } catch {
            /* Request was canceled with its closed viewer. */
          }
        },
      );
      for (const width of [390, 1440, 768, 390, 1440, 768]) {
        const request = page.waitForRequest((request) =>
          request.url().endsWith("sample-presentation.pdf"),
        );
        await trigger.click();
        await request;
        await page.keyboard.press("Escape");
        await expect(page.getByRole("dialog")).toHaveCount(0);
        release?.();
        await page.setViewportSize({ width, height: 844 });
        assert(
          await page
            .locator("#root")
            .evaluate((element) => element.childElementCount > 0),
        );
      }
      hold = false;
      await trigger.click();
      await expect(page.locator(".pdf-text-layer").first()).not.toBeEmpty();
      await page.getByRole("button", { name: "Zoom in", exact: true }).click();
      await expect(page.locator(".zoom-value")).toHaveText("125%");
      await page
        .getByRole("button", { name: "Fit document to width", exact: true })
        .click();
      await expect(page.locator(".zoom-value")).toHaveText("100%");
      const download = page.waitForEvent("download");
      await page.getByRole("link", { name: "Download", exact: true }).click();
      assert.match((await download).suggestedFilename(), /\.pdf$/);
      await page.route("**/assets/resume/lifecycle-invalid.pdf", (route) =>
        route.fulfill({
          contentType: "application/pdf",
          body: "Malformed fixture",
        }),
      );
      await select("assets/resume/lifecycle-invalid.pdf", "pdf");
      await expect(
        page
          .getByRole("dialog")
          .getByText(/This document could not be displayed/),
      ).toBeVisible();
      await select("assets/resume/sample-resume.png", "image");
      await expect(page.locator(".document-image")).toBeVisible();
      await expect(
        page
          .getByRole("dialog")
          .getByText(/This document could not be displayed/),
      ).toHaveCount(0);
      f.data.profile.resume.hidden = true;
      await f.write();
      await expect(page.getByRole("dialog")).toHaveCount(0);
      f.data.profile.resume.hidden = false;
      await f.write();
      await expect(trigger).toBeVisible();
      await expect(page.getByRole("dialog")).toHaveCount(0);
      assert.deepEqual(f.errors, []);
    } finally {
      await f.close();
    }
  },
);
