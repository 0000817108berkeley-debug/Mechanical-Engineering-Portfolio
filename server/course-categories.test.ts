import assert from "node:assert/strict";
import { test } from "node:test";
import { promises as fs } from "node:fs";
import path from "node:path";
import { chromium, expect, type Page } from "@playwright/test";
import react from "@vitejs/plugin-react";
import { createServer, type ViteDevServer } from "vite";
import { localEditorPlugin, within } from "./local-editor";
import type { PortfolioData } from "../src/types";

/** Uses a disposable repository copy; the working portfolio is never saved by this test. */
test(
  "course categories and optional grades preview, discard, and persist with readable labels",
  { timeout: 120_000 },
  async () => {
    const repository = process.cwd();
    const fixtureParent = path.join(repository, ".local");
    await fs.mkdir(fixtureParent, { recursive: true });
    const fixture = await fs.mkdtemp(
      path.join(fixtureParent, "course-categories-"),
    );
    const contentPath = path.join(fixture, "src", "content", "portfolio.json");
    let server: ViteDevServer | undefined;
    const browser = await chromium.launch({
      channel: "chrome",
      headless: true,
    });
    const origin = "http://127.0.0.1:5193";
    const start = async () => {
      server = await createServer({
        configFile: false,
        root: fixture,
        cacheDir: path.join(fixture, "node_modules", ".vite"),
        plugins: [react(), localEditorPlugin()],
        logLevel: "silent",
        server: {
          host: "127.0.0.1",
          port: 5193,
          strictPort: true,
          fs: { allow: [fixture, path.join(repository, "node_modules")] },
        },
      });
      await server.listen();
    };
    const openCourseSettings = async (page: Page) => {
      await page
        .getByRole("navigation", { name: "Editable sections" })
        .getByRole("button", { name: "Coursework", exact: true })
        .click();
      const semester = page.locator(".editor-form .editor-entry").first();
      if (
        !(await semester.evaluate(
          (element) => (element as HTMLDetailsElement).open,
        ))
      )
        await semester.locator(":scope > summary").click();
      const course = semester.locator(".editor-entry").first();
      if (
        !(await course.evaluate(
          (element) => (element as HTMLDetailsElement).open,
        ))
      )
        await course.locator(":scope > summary").click();
      await expect(
        page.locator("#editor-semesters-0-courses-0-categories-humanities"),
      ).toBeEnabled();
      return course;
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
      // The fixture controls only its own first course; this does not classify actual portfolio data.
      const initial = JSON.parse(
        await fs.readFile(contentPath, "utf8"),
      ) as PortfolioData;
      delete initial.semesters[0].courses[0].categories;
      delete initial.semesters[0].courses[0].grade;
      delete initial.semesters[0].courses[0].hideGrade;
      await fs.writeFile(contentPath, JSON.stringify(initial, null, 2));
      await start();
      const page = await browser.newPage({
        viewport: { width: 1440, height: 1000 },
        reducedMotion: "reduce",
      });
      const errors: string[] = [];
      page.on("pageerror", (error) => errors.push(error.message));
      await page.goto(origin);
      const tile = page.locator(".course-block").first();
      await expect(tile.locator(".course-category")).toHaveCount(0);
      await expect(tile.locator(".course-grade")).toHaveCount(0);
      await page
        .getByRole("button", { name: "Developer Mode", exact: true })
        .click();
      let course = await openCourseSettings(page);
      for (const label of [
        "Humanities",
        "Core Technical",
        "Technical Elective",
      ])
        await expect(
          course.getByRole("checkbox", { name: label, exact: true }),
        ).not.toBeChecked();
      await expect(
        course.getByRole("checkbox", {
          name: "Do not indicate grade",
          exact: true,
        }),
      ).toBeChecked();
      await expect(
        course.getByRole("checkbox", { name: "Grade A+", exact: true }),
      ).not.toBeChecked();
      await expect(
        page.getByRole("button", { name: "Discard changes", exact: true }),
      ).toBeDisabled();
      for (const label of [
        "Humanities",
        "Core Technical",
        "Technical Elective",
      ])
        await course
          .getByRole("checkbox", { name: label, exact: true })
          .check();
      await course
        .getByRole("checkbox", { name: "Grade A+", exact: true })
        .check();
      await expect(
        course.getByRole("checkbox", {
          name: "Do not indicate grade",
          exact: true,
        }),
      ).not.toBeChecked();
      await page
        .getByRole("button", { name: "Preview public view", exact: true })
        .click();
      await expect(tile.locator(".course-category")).toHaveText([
        "Humanities",
        "Core Technical",
        "Technical Elective",
      ]);
      await expect(tile.locator(".course-grade")).toHaveText("A+");
      await expect(tile.locator(".course-grade")).toHaveClass(
        /course-grade--a/,
      );
      const colors = await tile
        .locator(".course-category")
        .evaluateAll((elements) =>
          elements.map((element) => {
            const style = getComputedStyle(element);
            return { color: style.color, background: style.backgroundColor };
          }),
        );
      const luminance = (value: string) => {
        const channels = value
          .match(/\d+(?:\.\d+)?/g)!
          .slice(0, 3)
          .map(Number)
          .map((channel) => {
            const normalized = channel / 255;
            return normalized <= 0.04045
              ? normalized / 12.92
              : ((normalized + 0.055) / 1.055) ** 2.4;
          });
        return (
          channels[0] * 0.2126 + channels[1] * 0.7152 + channels[2] * 0.0722
        );
      };
      const contrast = colors.map(({ color, background }) => {
        const a = luminance(color),
          b = luminance(background);
        return {
          color,
          ratio: (Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05),
        };
      });
      assert.equal(new Set(contrast.map((entry) => entry.color)).size, 3);
      assert.ok(
        contrast.every((entry) => entry.ratio >= 4.5),
        "Category text must meet normal-text contrast.",
      );
      const aColors = await tile
        .locator(".course-grade")
        .evaluate((element) => ({
          color: getComputedStyle(element).color,
          background: getComputedStyle(element).backgroundColor,
        }));
      assert.ok(
        (luminance(aColors.color) + 0.05) /
          (luminance(aColors.background) + 0.05) >=
          4.5,
        "A grade text must meet normal-text contrast.",
      );
      await tile.click();
      await expect(
        page.getByRole("dialog").locator(".course-category"),
      ).toHaveText(["Humanities", "Core Technical", "Technical Elective"]);
      await expect(
        page.getByRole("dialog").locator(".course-grade"),
      ).toHaveText("A+");
      await page.keyboard.press("Escape");
      await page.setViewportSize({ width: 320, height: 800 });
      await expect
        .poll(() =>
          page.evaluate(
            () => document.documentElement.scrollWidth <= window.innerWidth,
          ),
        )
        .toBe(true);
      const boundsFit = await tile
        .locator(".course-category")
        .evaluateAll((elements) =>
          elements.every((element) => {
            const bounds = element.getBoundingClientRect();
            const parent = element
              .closest(".course-block")!
              .getBoundingClientRect();
            return bounds.left >= parent.left && bounds.right <= parent.right;
          }),
        );
      assert.ok(boundsFit, "Labels wrap inside narrow course tiles.");
      await page.setViewportSize({ width: 1440, height: 1000 });
      await page
        .getByRole("button", { name: "Return to editing", exact: true })
        .click();
      course = await openCourseSettings(page);
      await course
        .getByRole("checkbox", { name: "Core Technical", exact: true })
        .uncheck();
      await course
        .getByRole("checkbox", { name: "Grade B+", exact: true })
        .check();
      await expect(
        course.getByRole("checkbox", { name: "Grade A+", exact: true }),
      ).not.toBeChecked();
      await page
        .getByRole("button", { name: "Preview public view", exact: true })
        .click();
      await expect(tile.locator(".course-category")).toHaveText([
        "Humanities",
        "Technical Elective",
      ]);
      await expect(tile.locator(".course-grade")).toHaveText("B+");
      await expect(tile.locator(".course-grade")).toHaveClass(
        /course-grade--b/,
      );
      const bColors = await tile
        .locator(".course-grade")
        .evaluate((element) => ({
          color: getComputedStyle(element).color,
          background: getComputedStyle(element).backgroundColor,
        }));
      assert.notEqual(
        aColors.color,
        bColors.color,
        "A and B grades use distinct green shades.",
      );
      assert.ok(
        (luminance(bColors.color) + 0.05) /
          (luminance(bColors.background) + 0.05) >=
          4.5,
        "B grade text must meet normal-text contrast.",
      );
      await page
        .getByRole("button", { name: "Return to editing", exact: true })
        .click();
      course = await openCourseSettings(page);
      await course
        .getByRole("checkbox", { name: "Do not indicate grade", exact: true })
        .check();
      await page
        .getByRole("button", { name: "Preview public view", exact: true })
        .click();
      await expect(tile.locator(".course-grade")).toHaveCount(0);
      await tile.click();
      await expect(
        page.getByRole("dialog").locator(".course-grade"),
      ).toHaveCount(0);
      await page.keyboard.press("Escape");
      await page
        .getByRole("button", { name: "Return to editing", exact: true })
        .click();
      course = await openCourseSettings(page);
      await course
        .getByRole("button", { name: "Clear grade", exact: true })
        .click();
      await expect(
        course
          .getByRole("checkbox", {
            name: /^Grade (A[+-]?|B[+-]?|C[+-]?|D[+-]?|F|P|NP)$/,
          })
          .and(course.locator(":checked")),
      ).toHaveCount(0);
      await page
        .getByRole("button", { name: "Discard changes", exact: true })
        .click();
      await page
        .getByRole("button", { name: "Discard unsaved changes", exact: true })
        .click();
      await page
        .getByRole("button", { name: "Preview public view", exact: true })
        .click();
      await expect(tile.locator(".course-category")).toHaveCount(0);
      await expect(tile.locator(".course-grade")).toHaveCount(0);
      await page
        .getByRole("button", { name: "Return to editing", exact: true })
        .click();
      course = await openCourseSettings(page);
      await expect(
        course.getByRole("checkbox", {
          name: "Do not indicate grade",
          exact: true,
        }),
      ).toBeChecked();
      await course
        .getByRole("checkbox", { name: "Core Technical", exact: true })
        .check();
      await course
        .getByRole("checkbox", { name: "Grade A-", exact: true })
        .check();
      await page
        .getByRole("button", { name: "Save changes", exact: true })
        .click();
      await expect(page.getByRole("status")).toContainText(
        "Saved to src/content/portfolio.json",
      );
      const saved = JSON.parse(
        await fs.readFile(contentPath, "utf8"),
      ) as PortfolioData;
      assert.equal(
        saved.semesters[0].courses[0].categories?.coreTechnical,
        true,
      );
      assert.ok(!saved.semesters[0].courses[0].categories?.humanities);
      assert.ok(!saved.semesters[0].courses[0].categories?.technicalElective);
      assert.equal(saved.semesters[0].courses[0].grade, "A-");
      assert.equal(saved.semesters[0].courses[0].hideGrade, false);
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
        reopened.locator(".course-block").first().locator(".course-category"),
      ).toHaveText(["Core Technical"]);
      await expect(
        reopened.locator(".course-block").first().locator(".course-grade"),
      ).toHaveText("A-");
      await reopened
        .getByRole("button", { name: "Developer Mode", exact: true })
        .click();
      course = await openCourseSettings(reopened);
      await expect(
        course.getByRole("checkbox", { name: "Core Technical", exact: true }),
      ).toBeChecked();
      await expect(
        course.getByRole("checkbox", { name: "Humanities", exact: true }),
      ).not.toBeChecked();
      await expect(
        course.getByRole("checkbox", {
          name: "Technical Elective",
          exact: true,
        }),
      ).not.toBeChecked();
      await expect(
        course.getByRole("checkbox", { name: "Grade A-", exact: true }),
      ).toBeChecked();
      await expect(
        course.getByRole("checkbox", {
          name: "Do not indicate grade",
          exact: true,
        }),
      ).not.toBeChecked();
      assert.deepEqual(errors, []);
      await reopened.close();
    } finally {
      await browser.close();
      await server?.close();
      assert.ok(
        within(path.resolve(fixtureParent), path.resolve(fixture)) &&
          path.basename(fixture).startsWith("course-categories-"),
      );
      await fs.rm(fixture, { recursive: true, force: true });
    }
  },
);
