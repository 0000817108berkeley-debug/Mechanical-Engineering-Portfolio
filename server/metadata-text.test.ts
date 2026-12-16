import assert from "node:assert/strict";
import { test } from "node:test";
import { promises as fs } from "node:fs";
import path from "node:path";
import { chromium, expect } from "@playwright/test";
import react from "@vitejs/plugin-react";
import { createServer, type ViteDevServer } from "vite";
import { within } from "./local-editor";
import type { PortfolioData } from "../src/types";

test(
  "hidden text removes orphan metadata separators and empty category or grade badges",
  { timeout: 60_000 },
  async () => {
    const repository = process.cwd();
    const fixtureParent = path.join(repository, ".local");
    await fs.mkdir(fixtureParent, { recursive: true });
    const fixture = await fs.mkdtemp(
      path.join(fixtureParent, "metadata-text-"),
    );
    let server: ViteDevServer | undefined;
    const browser = await chromium.launch({
      channel: "chrome",
      headless: true,
    });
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
      const contentPath = path.join(
        fixture,
        "src",
        "content",
        "portfolio.json",
      );
      const data = JSON.parse(
        await fs.readFile(contentPath, "utf8"),
      ) as PortfolioData;
      data.settings.showPlaceholders = true;
      data.textStyles = [];
      data.copy = {};
      const semester = data.semesters[0];
      const course = semester.courses[0];
      semester.hidden = false;
      course.hidden = false;
      course.doNotExpand = false;
      course.code = "QA 1";
      course.title = "QA course";
      course.categories = { humanities: true };
      course.grade = "A";
      course.hideGrade = false;
      const resource = course.resources[0];
      resource.hidden = false;
      resource.sample = true;
      resource.title = "QA resource";
      resource.category = "QA notes";
      resource.kind = "pdf";
      course.resources = [resource];
      data.profile.photo.hidden = false;
      data.profile.photo.sample = true;
      data.profile.photo.location = "Sample place";
      data.profile.photo.date = "2026";
      const courseKey = `semesters--${semester.id}--courses--${course.id}`;
      const resourceKey = `${courseKey}--resources--${resource.id}`;
      const saveFixture = async () =>
        fs.writeFile(contentPath, JSON.stringify(data, null, 2));
      await saveFixture();
      server = await createServer({
        configFile: false,
        root: fixture,
        cacheDir: path.join(fixture, "node_modules", ".vite"),
        plugins: [react()],
        logLevel: "silent",
        server: {
          host: "127.0.0.1",
          port: 5189,
          strictPort: true,
          fs: { allow: [fixture, path.join(repository, "node_modules")] },
        },
      });
      await server.listen();
      const page = await browser.newPage({
        viewport: { width: 1440, height: 1000 },
        reducedMotion: "reduce",
      });
      const errors: string[] = [];
      page.on("pageerror", (error) => errors.push(error.message));
      await page.goto("http://127.0.0.1:5189/");
      await page.locator(".course-block").first().click();
      const dialog = page.getByRole("dialog");
      const metadata = dialog.locator(".resource-row .mono").first();
      await expect(dialog).toHaveAccessibleName("QA 1 · QA course");
      await expect(metadata).toHaveText("QA notes · PDF · SAMPLE", {
        useInnerText: true,
      });
      await expect(dialog.locator(".course-category")).toBeVisible();
      await expect(dialog.locator(".course-grade")).toBeVisible();
      data.textStyles = [
        { id: `${courseKey}--code`, hidden: true },
        { id: `${resourceKey}--kind`, hidden: true },
        { id: "copy--humanities", hidden: true },
      ];
      // Clearing nested grade copy leaves its FieldText wrapper empty; the badge must vanish.
      data.copy = { gradeValue: "" };
      await saveFixture();
      await expect(dialog).toHaveAccessibleName("QA course");
      await expect(metadata).toHaveText("QA notes · SAMPLE", {
        useInnerText: true,
      });
      await expect(metadata.locator(".metadata-separator:visible")).toHaveCount(
        1,
      );
      await expect(dialog.locator(".course-category")).toBeHidden();
      await expect(dialog.locator(".course-grade")).toBeHidden();
      await expect(dialog.locator(".course-classification")).toBeHidden();
      data.textStyles.push(
        { id: `${courseKey}--title`, hidden: true },
        { id: `${resourceKey}--category`, hidden: true },
        { id: "copy--sampleResource", hidden: true },
      );
      await saveFixture();
      await expect(dialog.locator(".modal__header h2")).toHaveText("", {
        useInnerText: true,
      });
      await expect(metadata).toHaveText("", { useInnerText: true });
      await expect(metadata.locator(".metadata-separator:visible")).toHaveCount(
        0,
      );
      data.textStyles = [];
      data.copy = { metadataDot: ":" };
      await saveFixture();
      await expect(dialog).toHaveAccessibleName("QA 1 : QA course");
      await expect(metadata).toHaveText("QA notes : PDF : SAMPLE", {
        useInnerText: true,
      });
      await expect(dialog.locator(".course-category")).toBeVisible();
      await expect(dialog.locator(".course-grade")).toBeVisible();
      await page.keyboard.press("Escape");
      await page.locator(".portrait-preview").click();
      const photoMetadata = page.locator(".lightbox-caption > div > .mono");
      await expect(photoMetadata).toHaveText(
        "Sample place / 2026 / SAMPLE PHOTOGRAPH · NOT PERSONAL DOCUMENTATION",
        { useInnerText: true },
      );
      data.textStyles = [{ id: "profile--photo--date", hidden: true }];
      await saveFixture();
      await expect(photoMetadata).toHaveText(
        "Sample place / SAMPLE PHOTOGRAPH · NOT PERSONAL DOCUMENTATION",
        { useInnerText: true },
      );
      await expect(
        photoMetadata.locator(".metadata-separator:visible"),
      ).toHaveCount(1);
      data.textStyles.push(
        { id: "profile--photo--location", hidden: true },
        { id: "copy--samplePhotoDetail", hidden: true },
      );
      await saveFixture();
      await expect(photoMetadata).toHaveText("", { useInnerText: true });
      await expect(
        photoMetadata.locator(".metadata-separator:visible"),
      ).toHaveCount(0);
      await page.keyboard.press("Escape");
      const award = data.certifications[0];
      Object.assign(award, {
        hidden: false,
        organization: "QA authority",
        date: "2026",
      });
      data.textStyles = [];
      await saveFixture();
      const awardDate = page.locator(".award-date").first();
      await expect(awardDate).toHaveText("/ 2026", { useInnerText: true });
      award.date = "";
      await saveFixture();
      await expect(awardDate).toBeHidden();
      award.date = "2026";
      award.organization = "";
      await saveFixture();
      await expect(awardDate).toHaveText("2026", { useInnerText: true });
      award.organization = "QA authority";
      data.copy = { metadataSlash: ":" };
      await saveFixture();
      await expect(awardDate).toHaveText(": 2026", { useInnerText: true });
      assert.deepEqual(errors, []);
      await page.close();
    } finally {
      await browser.close();
      await server?.close();
      assert.ok(
        within(path.resolve(fixtureParent), path.resolve(fixture)) &&
          path.basename(fixture).startsWith("metadata-text-"),
      );
      await fs.rm(fixture, { recursive: true, force: true });
    }
  },
);
