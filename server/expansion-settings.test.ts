import assert from "node:assert/strict";
import { test } from "node:test";
import { promises as fs } from "node:fs";
import path from "node:path";
import { chromium, expect, type Page } from "@playwright/test";
import react from "@vitejs/plugin-react";
import { createServer, type ViteDevServer } from "vite";
import { localEditorPlugin, within } from "./local-editor";
import type { PortfolioData } from "../src/types";

test(
  "Do Not Expand preserves visible work, projects, and courses while removing activation",
  { timeout: 120_000 },
  async () => {
    const repository = process.cwd();
    const fixtureParent = path.join(repository, ".local");
    await fs.mkdir(fixtureParent, { recursive: true });
    const fixture = await fs.mkdtemp(
      path.join(fixtureParent, "expansion-settings-"),
    );
    let server: ViteDevServer | undefined;
    const browser = await chromium.launch({
      channel: "chrome",
      headless: true,
    });
    const openSettings = async (page: Page, label: string, pathId: string) => {
      await page
        .getByRole("navigation", { name: "Editable sections" })
        .getByRole("button", { name: label, exact: true })
        .click();
      const first = page.locator(".editor-form .editor-entry").first();
      if (
        !(await first.evaluate(
          (element) => (element as HTMLDetailsElement).open,
        ))
      )
        await first.locator(":scope > summary").click();
      if (label === "Coursework") {
        const course = first.locator(".editor-entry").first();
        if (
          !(await course.evaluate(
            (element) => (element as HTMLDetailsElement).open,
          ))
        )
          await course.locator(":scope > summary").click();
      }
      const flag = page.locator(`#editor-${pathId}-doNotExpand`);
      await expect(flag).toBeEnabled();
      await expect(flag).toHaveAccessibleName("Do Not Expand");
      return flag;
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
      const contentPath = path.join(
        fixture,
        "src",
        "content",
        "portfolio.json",
      );
      const data = JSON.parse(
        await fs.readFile(contentPath, "utf8"),
      ) as PortfolioData;
      delete data.work[0].doNotExpand;
      delete data.projects[0].doNotExpand;
      delete data.semesters[0].courses[0].doNotExpand;
      await fs.writeFile(contentPath, JSON.stringify(data, null, 2));
      server = await createServer({
        configFile: false,
        root: fixture,
        cacheDir: path.join(fixture, "node_modules", ".vite"),
        plugins: [react(), localEditorPlugin()],
        logLevel: "silent",
        server: {
          host: "127.0.0.1",
          port: 5191,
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
      await page.goto("http://127.0.0.1:5191/");
      const work = page.locator(".work-row").first();
      const project = page.locator(".project-tile").first();
      const course = page.locator(".course-block").first();
      await page
        .getByRole("button", { name: "Developer Mode", exact: true })
        .click();
      for (const [label, pathId] of [
        ["Work History", "work-0"],
        ["University Projects", "projects-0"],
        ["Coursework", "semesters-0-courses-0"],
      ]) {
        const flag = await openSettings(page, label, pathId);
        await expect(flag).not.toBeChecked();
        await flag.check();
      }
      await page
        .getByRole("button", { name: "Preview public view", exact: true })
        .click();
      for (const item of [work, project, course]) {
        await expect(item).toHaveClass(/is-static/);
        await expect(item.getByRole("button")).toHaveCount(0);
        assert.equal(await item.evaluate((element) => element.tabIndex), -1);
        await item.click();
        await expect(page.getByRole("dialog")).toHaveCount(0);
        await expect
          .poll(() =>
            item.evaluate((element) => getComputedStyle(element).cursor),
          )
          .toBe("default");
      }
      assert.equal(
        await project.evaluate((element) => element.tagName),
        "ARTICLE",
      );
      assert.equal(await course.evaluate((element) => element.tagName), "DIV");
      await expect(work).toContainText(data.work[0].organization);
      await expect(project).toContainText(data.projects[0].title);
      await expect(course).toContainText(data.semesters[0].courses[0].title);
      await expect(
        work.locator(".work-expand-indicator, .text-link"),
      ).toHaveCount(0);
      await expect(
        project.locator(".tile-expand, .project-caption > svg"),
      ).toHaveCount(0);
      await project.hover();
      if (await project.locator("img").count())
        await expect
          .poll(() =>
            project
              .locator("img")
              .evaluate((element) => getComputedStyle(element).transform),
          )
          .toBe("none");
      // The disabled first project is skipped by the modal's previous/next list as well.
      const enabledProjects = data.projects
        .filter((entry) => !entry.hidden && !entry.doNotExpand)
        .sort((a, b) => b.year - a.year)
        .filter((entry) => entry.id !== data.projects[0].id);
      await page.locator("button.project-tile").first().click();
      await expect(page.getByRole("dialog")).toHaveAccessibleName(
        enabledProjects[0].title,
      );
      await page
        .getByRole("button", { name: "Previous project", exact: true })
        .click();
      await expect(page.getByRole("dialog")).toHaveAccessibleName(
        enabledProjects.at(-1)!.title,
      );
      await page.keyboard.press("Escape");
      await page
        .getByRole("button", { name: "Return to editing", exact: true })
        .click();
      for (const [label, pathId] of [
        ["Work History", "work-0"],
        ["University Projects", "projects-0"],
        ["Coursework", "semesters-0-courses-0"],
      ]) {
        const flag = await openSettings(page, label, pathId);
        await flag.uncheck();
      }
      await page
        .getByRole("button", { name: "Preview public view", exact: true })
        .click();
      await expect(work).not.toHaveClass(/is-static/);
      await expect(project).not.toHaveClass(/is-static/);
      await expect(course).not.toHaveClass(/is-static/);
      await work.locator(".work-expand-button").click();
      await expect(page.getByRole("dialog")).toHaveAccessibleName(
        data.work[0].organization,
      );
      await page.keyboard.press("Escape");
      await project.click();
      await expect(page.getByRole("dialog")).toHaveAccessibleName(
        data.projects[0].title,
      );
      await page.keyboard.press("Escape");
      await course.focus();
      await page.keyboard.press("Enter");
      await expect(page.getByRole("dialog")).toHaveAccessibleName(
        `${data.semesters[0].courses[0].code} · ${data.semesters[0].courses[0].title}`,
      );
      await page.keyboard.press("Escape");
      await page
        .getByRole("button", { name: "Return to editing", exact: true })
        .click();
      await page
        .getByRole("button", { name: "Discard changes", exact: true })
        .click();
      await page
        .getByRole("button", { name: "Discard unsaved changes", exact: true })
        .click();
      assert.deepEqual(
        JSON.parse(await fs.readFile(contentPath, "utf8")),
        data,
        "Preview changes must not write the fixture file.",
      );
      assert.deepEqual(errors, []);
      await page.close();
    } finally {
      await browser.close();
      await server?.close();
      assert.ok(
        within(path.resolve(fixtureParent), path.resolve(fixture)) &&
          path.basename(fixture).startsWith("expansion-settings-"),
      );
      await fs.rm(fixture, { recursive: true, force: true });
    }
  },
);
