import assert from "node:assert/strict";
import { test } from "node:test";
import { promises as fs } from "node:fs";
import path from "node:path";
import { chromium, expect, type Page } from "@playwright/test";
import react from "@vitejs/plugin-react";
import { createServer, type ViteDevServer } from "vite";
import { localEditorPlugin, within } from "./local-editor";
import { withDefaultCustomSections } from "../src/content/custom-sections";
import type { PortfolioData } from "../src/types";

test(
  "custom sections add, reorder, expand, and persist alongside linked project associations",
  { timeout: 120_000 },
  async () => {
    const repository = process.cwd();
    const fixtureParent = path.join(repository, ".local");
    await fs.mkdir(fixtureParent, { recursive: true });
    const fixture = await fs.mkdtemp(
      path.join(fixtureParent, "custom-sections-"),
    );
    const contentPath = path.join(fixture, "src", "content", "portfolio.json");
    let server: ViteDevServer | undefined;
    const browser = await chromium.launch({
      channel: "chrome",
      headless: true,
    });
    const start = async () => {
      server = await createServer({
        configFile: false,
        root: fixture,
        cacheDir: path.join(fixture, "node_modules", ".vite"),
        plugins: [react(), localEditorPlugin()],
        logLevel: "silent",
        server: {
          host: "127.0.0.1",
          port: 5188,
          strictPort: true,
          fs: { allow: [fixture, path.join(repository, "node_modules")] },
        },
      });
      await server.listen();
    };
    const selectSection = async (page: Page, label: string) =>
      page
        .getByRole("navigation", { name: "Editable sections" })
        .getByRole("button", { name: label, exact: true })
        .click();
    const openEntry = async (page: Page, index: number) => {
      const entry = page
        .locator(
          ".editor-form > .editor-array > .editor-sortable-items > .editor-sortable-row > .editor-entry",
        )
        .nth(index);
      if (
        !(await entry.evaluate(
          (element) => (element as HTMLDetailsElement).open,
        ))
      )
        await entry.locator(":scope > summary").click();
      return entry;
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
      const data = JSON.parse(
        await fs.readFile(contentPath, "utf8"),
      ) as PortfolioData;
      delete data.customSections;
      data.textStyles = [];
      data.copy = {};
      data.settings.showPlaceholders = true;
      data.projects.slice(0, 3).forEach((project) => {
        delete project.association;
        project.doNotExpand = false;
        project.hidden = false;
      });
      data.projects[0].coverSample = true;
      data.projects[0].cover = "assets/projects/2026/spherical-wrist/cover.svg";
      const course = data.semesters
        .flatMap((semester) => semester.courses)
        .find((entry) => entry.code === "ME 132")!;
      assert.ok(course);
      const courseSemester = data.semesters.find((semester) =>
        semester.courses.includes(course),
      )!;
      const courseReference = `${courseSemester.id}::${course.id}`;
      const normalized = withDefaultCustomSections(data);
      assert.equal(
        data.customSections,
        undefined,
        "Default seeding must not mutate existing data.",
      );
      assert.equal(normalized.customSections?.[0].title, "Skills");
      const intentionallyEmpty = { ...data, customSections: [] };
      assert.equal(
        withDefaultCustomSections(intentionallyEmpty),
        intentionallyEmpty,
      );
      await fs.writeFile(contentPath, JSON.stringify(data, null, 2));
      const beforeOpen = await fs.readFile(contentPath, "utf8");
      await start();
      const page = await browser.newPage({
        viewport: { width: 1440, height: 1000 },
        reducedMotion: "reduce",
      });
      const errors: string[] = [];
      page.on("pageerror", (error) => errors.push(error.message));
      await page.goto("http://127.0.0.1:5188/");
      await expect(
        page
          .getByRole("navigation", { name: "Main navigation" })
          .getByRole("link", { name: "Skills", exact: true }),
      ).toBeVisible();
      await page
        .getByRole("button", { name: "Developer Mode", exact: true })
        .click();
      await selectSection(page, "Skills & custom sections");
      const skills = await openEntry(page, 0);
      await expect(
        page.getByRole("button", { name: "Discard changes", exact: true }),
      ).toBeDisabled();
      assert.equal(
        await fs.readFile(contentPath, "utf8"),
        beforeOpen,
        "Opening a seeded section must not write the file.",
      );
      await skills
        .getByRole("button", { name: "Add entry", exact: true })
        .click();
      await page
        .locator("#editor-customSections-0-entries-0-title")
        .fill("Fixture CAD workflow");
      await page
        .locator("#editor-customSections-0-entries-0-description")
        .fill("A fixture description of the modeling workflow.");
      await page
        .locator("#editor-customSections-0-entries-0-acquiredHow")
        .fill("Developed in a disposable test example, not a portfolio claim.");
      await skills
        .getByLabel("Upload square thumbnail", { exact: true })
        .setInputFiles({
          name: "fixture.png",
          mimeType: "image/png",
          buffer: Buffer.from(
            "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+aD9sAAAAASUVORK5CYII=",
            "base64",
          ),
        });
      await expect(
        page.locator("#editor-customSections-0-entries-0-thumbnail"),
      ).toHaveValue(/^assets\/uploads\//);
      const toggle = skills
        .getByRole("checkbox", { name: "Use SVG for Square thumbnail" })
        .first();
      const picker = skills
        .getByLabel("Upload square thumbnail", { exact: true })
        .first();
      await toggle.check();
      await expect(picker).toHaveAttribute("accept", ".svg");
      await expect(
        page.locator("#editor-customSections-0-entries-0-thumbnail"),
      ).toHaveValue(/\.png$/);
      await picker.setInputFiles({
        name: "skill.svg",
        mimeType: "image/svg+xml",
        buffer: Buffer.from(
          '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 10 10"><circle cx="5" cy="5" r="4"/></svg>',
        ),
      });
      await expect(
        page.locator("#editor-customSections-0-entries-0-thumbnail"),
      ).toHaveValue(/\.svg$/);
      await toggle.uncheck();
      await expect(picker).toHaveAttribute("accept", /\.png/);
      const uploadedPath = await page
        .locator("#editor-customSections-0-entries-0-thumbnail")
        .inputValue();
      await skills
        .getByRole("button", { name: "Add image", exact: true })
        .click();
      await page
        .locator("#editor-customSections-0-entries-0-images-0-src")
        .fill(uploadedPath);
      await page
        .locator("#editor-customSections-0-entries-0-images-0-alt")
        .fill("Fixture pixel image");
      await page
        .locator("#editor-customSections-0-entries-0-images-0-caption")
        .fill("Fixture evidence image");
      await skills
        .getByRole("button", {
          name: "Add additional content block",
          exact: true,
        })
        .click();
      await page
        .locator("#editor-customSections-0-entries-0-blocks-0-title")
        .fill("Fixture process");
      await page
        .locator("#editor-customSections-0-entries-0-blocks-0-text")
        .fill("The reusable content block appears in the expanded skill.");
      await page.locator(".editor-form > .editor-array > .editor-add").click();
      await page.locator("#editor-customSections-1-title").fill("Methods");
      await page
        .locator("#editor-customSections-1-description")
        .fill("A second reusable section.");
      await page
        .getByRole("button", { name: "Move Methods up", exact: true })
        .click();
      await expect(page.locator("#editor-customSections-0-title")).toHaveValue(
        "Methods",
      );
      await selectSection(page, "University Projects");
      for (const [index, type, value] of [
        [0, "work", data.work[0].id],
        [1, "course", courseReference],
        [2, "manual", "Independent fixture prototype"],
      ] as const) {
        const project = await openEntry(page, index);
        await project
          .getByRole("button", { name: "Add project association", exact: true })
          .click();
        const group = project.locator(".editor-object").filter({
          has: page.locator(`#editor-projects-${index}-association-type`),
        });
        await group.locator(":scope > summary").click();
        await page
          .locator(`#editor-projects-${index}-association-type`)
          .selectOption(type);
        if (type === "manual")
          await page
            .locator(`#editor-projects-${index}-association-text`)
            .fill(value);
        else {
          const selector = page.locator(
            `#editor-projects-${index}-association-referenceId`,
          );
          await expect(selector).toContainText(
            type === "work" ? data.work[0].organization : course.code,
          );
          await selector.selectOption(value);
        }
      }
      await page
        .getByRole("button", { name: "Save changes", exact: true })
        .click();
      await expect(page.getByRole("status")).toContainText(
        "Saved to src/content/portfolio.json",
      );
      await page
        .getByRole("button", { name: "Preview public view", exact: true })
        .click();
      const links = await page
        .getByRole("navigation", { name: "Main navigation" })
        .getByRole("link")
        .allTextContents();
      assert.ok(
        links.indexOf("Methods") < links.indexOf("Skills"),
        "Custom navigation follows section ordering.",
      );
      const skillTile = page
        .locator("#custom-section-skills .custom-entry-tile")
        .first();
      await expect(skillTile).toContainText("Fixture CAD workflow");
      await expect(skillTile.locator("img")).not.toHaveAttribute(
        "data-empty-image",
        "true",
      );
      await skillTile.click();
      await expect(page.getByRole("dialog")).toContainText(
        "A fixture description of the modeling workflow.",
      );
      await expect(page.getByRole("dialog")).toContainText(
        "Developed in a disposable test example",
      );
      await expect(page.getByRole("dialog")).toContainText(
        "The reusable content block appears in the expanded skill.",
      );
      await page.getByRole("dialog").locator(".custom-entry-cover").click();
      await expect(page.locator("dialog[open]")).toHaveCount(2);
      await page.keyboard.press("Escape");
      await expect(page.locator("dialog.lightbox")).toHaveCount(0);
      await expect(page.locator("dialog[open]")).toHaveCount(1);
      await expect(
        page.getByRole("dialog").locator(".custom-entry-cover"),
      ).toBeFocused();
      await page.keyboard.press("Escape");
      await expect(page.locator("dialog[open]")).toHaveCount(0);
      await expect(skillTile).toBeFocused();
      const projectTiles = page.locator(".project-tile");
      await expect(
        projectTiles.nth(0).locator(".project-association"),
      ).toContainText(data.work[0].organization);
      await expect(
        projectTiles.nth(1).locator(".project-association"),
      ).toContainText(course.code);
      await expect(
        projectTiles.nth(2).locator(".project-association"),
      ).toContainText("Independent fixture prototype");
      await expect(projectTiles.nth(0).locator("img")).toHaveAttribute(
        "data-empty-image",
        "true",
      );
      await projectTiles.nth(0).click();
      await expect(
        page.getByRole("dialog").locator(".project-association"),
      ).toContainText(data.work[0].role);
      await page.keyboard.press("Escape");
      await expect(page.locator("dialog[open]")).toHaveCount(0);
      await page.mouse.move(0, 0);
      const rowColors = await page
        .locator(".course-block")
        .evaluateAll((elements) => [
          ...new Set(
            elements.map(
              (element) => getComputedStyle(element).backgroundColor,
            ),
          ),
        ]);
      assert.deepEqual(
        rowColors,
        ["rgb(18, 24, 32)"],
        "Every coursework row uses the same darker surface.",
      );
      await page.setViewportSize({ width: 390, height: 844 });
      await expect
        .poll(() =>
          page.evaluate(
            () => document.documentElement.scrollWidth <= innerWidth,
          ),
        )
        .toBe(true);
      const bounds = await skillTile
        .locator(".custom-entry-thumbnail")
        .boundingBox();
      assert.ok(
        bounds && Math.abs(bounds.width - bounds.height) <= 1,
        "Skill thumbnails stay square on mobile.",
      );
      await page.close();
      await server!.close();
      await start();
      const reopened = await browser.newPage();
      reopened.on("pageerror", (error) => errors.push(error.message));
      await reopened.goto("http://127.0.0.1:5188/");
      await expect(reopened.locator("#custom-section-skills")).toContainText(
        "Fixture CAD workflow",
      );
      await expect(reopened.locator(".project-tile").nth(2)).toContainText(
        "Independent fixture prototype",
      );
      const saved = JSON.parse(
        await fs.readFile(contentPath, "utf8"),
      ) as PortfolioData;
      assert.deepEqual(
        saved.customSections?.map((section) => section.title),
        ["Methods", "Skills"],
      );
      assert.equal(saved.projects[0].association?.referenceId, data.work[0].id);
      assert.equal(saved.projects[1].association?.referenceId, courseReference);
      assert.deepEqual(errors, []);
      await reopened.close();
    } finally {
      await browser.close();
      await server?.close();
      assert.ok(
        within(path.resolve(fixtureParent), path.resolve(fixture)) &&
          path.basename(fixture).startsWith("custom-sections-"),
      );
      await fs.rm(fixture, { recursive: true, force: true });
    }
  },
);
