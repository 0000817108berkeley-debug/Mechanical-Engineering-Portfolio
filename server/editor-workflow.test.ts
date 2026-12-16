import assert from "node:assert/strict";
import { test } from "node:test";
import { promises as fs } from "node:fs";
import path from "node:path";
import { chromium, expect } from "@playwright/test";
import react from "@vitejs/plugin-react";
import { createServer, type ViteDevServer } from "vite";
import { localEditorPlugin, within } from "./local-editor";
import type { PortfolioData } from "../src/types";

/** Optional end-to-end check: requires local Google Chrome. Never edits the working portfolio. */
test(
  "visual edits, uploaded assets, saving, restart, and archive recovery work together",
  { timeout: 120_000 },
  async () => {
    const repository = process.cwd();
    const fixtureParent = path.join(repository, ".local");
    await fs.mkdir(fixtureParent, { recursive: true });
    const fixture = await fs.mkdtemp(
      path.join(fixtureParent, "editor-workflow-"),
    );
    let server: ViteDevServer | undefined;
    const browser = await chromium.launch({
      channel: "chrome",
      headless: true,
    });
    const origin = "http://127.0.0.1:5196";
    const contentPath = path.join(fixture, "src", "content", "portfolio.json");
    const png = Buffer.from(
      "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+aD9sAAAAASUVORK5CYII=",
      "base64",
    );
    const readData = async () =>
      JSON.parse(await fs.readFile(contentPath, "utf8")) as PortfolioData;
    const start = async () => {
      server = await createServer({
        configFile: false,
        root: fixture,
        cacheDir: path.join(fixture, "node_modules", ".vite"),
        plugins: [react(), localEditorPlugin()],
        logLevel: "silent",
        server: {
          host: "127.0.0.1",
          port: 5196,
          strictPort: true,
          fs: { allow: [fixture, path.join(repository, "node_modules")] },
        },
      });
      await server.listen();
    };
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
      const seeded = await readData();
      seeded.profile.photo.sample = true;
      seeded.profile.resume.sample = true;
      await fs.writeFile(contentPath, JSON.stringify(seeded));
      await start();
      const page = await browser.newPage({
        viewport: { width: 1440, height: 1000 },
        reducedMotion: "reduce",
      });
      const errors: string[] = [];
      page.on("pageerror", (error) => errors.push(error.message));
      await page.goto(origin);
      await page
        .getByRole("button", { name: "Developer Mode", exact: true })
        .click();
      await expect(page.locator("#editor-profile-name")).toBeEnabled();
      await page
        .locator("#editor-profile-name")
        .fill("Isolated persistence check");
      const photo = page
        .locator(".editor-object")
        .filter({ has: page.locator("#editor-profile-photo-src") });
      await photo.locator(":scope > summary").click();
      await photo.getByLabel("Upload image", { exact: true }).setInputFiles({
        name: "test-portrait.png",
        mimeType: "image/png",
        buffer: png,
      });
      await expect(page.getByRole("status")).toContainText(
        "File uploaded locally",
      );
      await expect(
        photo.locator("#editor-profile-photo-sample"),
      ).not.toBeChecked();
      const uploadedPath = await photo
        .locator("#editor-profile-photo-src")
        .inputValue();
      assert.match(uploadedPath, /^assets\/uploads\/[a-f0-9]+\.png$/);
      const resume = page
        .locator(".editor-object")
        .filter({ has: page.locator("#editor-profile-resume-src") });
      await resume.locator(":scope > summary").click();
      await resume
        .locator("#editor-profile-resume-src")
        .fill("https://example.com/replaced-resume.pdf");
      await expect(page.locator("#editor-profile-resumePreview")).toHaveValue(
        "https://example.com/replaced-resume.pdf",
      );
      await expect(
        resume.locator("#editor-profile-resume-sample"),
      ).not.toBeChecked();
      await resume.locator("#editor-profile-resume-sample").check();
      const originalPdf = await fs.readFile(
        path.join(fixture, "public", (await readData()).profile.resume.src),
      );
      await resume
        .getByLabel("Upload preview file", { exact: true })
        .setInputFiles({
          name: "replacement-resume.pdf",
          mimeType: "application/pdf",
          buffer: originalPdf,
        });
      await expect(page.getByRole("status")).toContainText(
        "File uploaded locally",
      );
      const uploadedResume = await resume
        .locator("#editor-profile-resume-src")
        .inputValue();
      assert.match(uploadedResume, /^assets\/uploads\/[a-f0-9]+\.pdf$/);
      await expect(page.locator("#editor-profile-resumePreview")).toHaveValue(
        uploadedResume,
      );
      await expect(
        resume.locator("#editor-profile-resume-sample"),
      ).not.toBeChecked();
      await resume.locator("#editor-profile-resume-kind").selectOption("image");
      const typedPreview = "https://example.com/updated-resume.PDF?download=1";
      await page.locator("#editor-profile-resumePreview").fill(typedPreview);
      await expect(resume.locator("#editor-profile-resume-src")).toHaveValue(
        typedPreview,
      );
      await expect(resume.locator("#editor-profile-resume-kind")).toHaveValue(
        "pdf",
      );
      const previewField = page
        .locator(".editor-field")
        .filter({ has: page.locator("#editor-profile-resumePreview") });
      await previewField
        .getByLabel("Upload resume preview (pdf or image)", { exact: true })
        .setInputFiles({
          name: "resume-from-preview.pdf",
          mimeType: "application/pdf",
          buffer: originalPdf,
        });
      await expect(page.getByRole("status")).toContainText(
        "File uploaded locally",
      );
      await expect(page.locator("#editor-profile-resumePreview")).toHaveValue(
        uploadedResume,
      );
      await expect(resume.locator("#editor-profile-resume-src")).toHaveValue(
        uploadedResume,
      );
      // A separately chosen image thumbnail remains intentional across export/import.
      await page.locator("#editor-profile-resumePreview").fill(uploadedPath);
      await expect(resume.locator("#editor-profile-resume-src")).toHaveValue(
        uploadedResume,
      );
      await expect(resume.locator("#editor-profile-resume-kind")).toHaveValue(
        "pdf",
      );
      await page
        .getByRole("button", { name: "Save changes", exact: true })
        .click();
      await expect(page.getByRole("status")).toContainText(
        "Saved to src/content/portfolio.json",
      );
      assert.equal(
        await photo.evaluate((element) => (element as HTMLDetailsElement).open),
        true,
        "Saving should preserve the expanded form.",
      );
      await expect
        .poll(async () => (await readData()).profile.name)
        .toBe("Isolated persistence check");
      assert.equal((await readData()).profile.photo.src, uploadedPath);
      assert.equal((await readData()).profile.photo.sample, false);
      assert.equal((await readData()).profile.resume.src, uploadedResume);
      assert.equal((await readData()).profile.resume.sample, false);
      assert.equal((await readData()).profile.resumePreview, uploadedPath);
      assert.deepEqual(
        await fs.readFile(path.join(fixture, "public", uploadedPath)),
        png,
      );
      await page
        .getByRole("button", { name: "Exit Developer Mode", exact: true })
        .click();
      await page.close();
      await server!.close();
      await start();
      const reopened = await browser.newPage({
        viewport: { width: 1440, height: 1000 },
        reducedMotion: "reduce",
      });
      reopened.on("pageerror", (error) => errors.push(error.message));
      await reopened.goto(origin);
      await expect(
        reopened.getByRole("heading", { name: "Isolated persistence check." }),
      ).toBeVisible();
      const portrait = reopened.locator(".portrait-preview img");
      await expect
        .poll(() =>
          portrait.evaluate(
            (image) => (image as HTMLImageElement).naturalWidth,
          ),
        )
        .toBe(1);
      assert.ok((await portrait.getAttribute("src"))?.endsWith(uploadedPath));
      await reopened
        .getByRole("button", { name: "Developer Mode", exact: true })
        .click();
      await expect(reopened.locator("#editor-profile-name")).toBeEnabled();
      const downloadPromise = reopened.waitForEvent("download");
      await reopened
        .getByRole("button", { name: "Export portfolio data", exact: true })
        .click();
      const archive = await downloadPromise;
      const archivePath = path.join(fixture, "portfolio-export.json");
      await archive.saveAs(archivePath);
      const bundle = JSON.parse(await fs.readFile(archivePath, "utf8"));
      assert.equal(bundle.data.profile.name, "Isolated persistence check");
      assert.equal(bundle.assets[uploadedPath], png.toString("base64"));
      // Change only the draft, then recover the saved content/assets through the import UI.
      await reopened
        .locator("#editor-profile-name")
        .fill("Draft that will be replaced");
      const chooserPromise = reopened.waitForEvent("filechooser");
      await reopened
        .getByRole("button", { name: "Import portfolio data", exact: true })
        .click();
      await (await chooserPromise).setFiles(archivePath);
      await expect(reopened.getByRole("status")).toContainText(
        "Imported into your draft",
      );
      await expect(reopened.locator("#editor-profile-name")).toHaveValue(
        "Isolated persistence check",
      );
      const restoredPreview = await reopened
        .locator("#editor-profile-resumePreview")
        .inputValue();
      assert.match(restoredPreview, /\.png$/);
      assert.notEqual(
        restoredPreview,
        await reopened.locator("#editor-profile-resume-src").inputValue(),
      );
      await reopened
        .getByRole("button", { name: "Save changes", exact: true })
        .click();
      await expect(reopened.getByRole("status")).toContainText(
        "Saved to src/content/portfolio.json",
      );
      assert.equal(
        (await readData()).profile.name,
        "Isolated persistence check",
      );
      assert.deepEqual(
        await fs.readFile(
          path.join(fixture, "public", (await readData()).profile.photo.src),
        ),
        png,
      );
      assert.equal(errors.length, 0, errors.join("\n"));
      await reopened.close();
    } finally {
      await browser.close();
      await server?.close();
      assert.ok(
        within(path.resolve(fixtureParent), path.resolve(fixture)) &&
          path.basename(fixture).startsWith("editor-workflow-"),
      );
      await fs.rm(fixture, { recursive: true, force: true });
    }
  },
);
