import assert from "node:assert/strict";
import { test } from "node:test";
import { promises as fs } from "node:fs";
import path from "node:path";
import { chromium, expect, type Locator } from "@playwright/test";
import react from "@vitejs/plugin-react";
import { createServer, type ViteDevServer } from "vite";
import { localEditorPlugin, within } from "./local-editor";
import type { PortfolioData } from "../src/types";

/** Real editor + public UI in a disposable checkout; the live portfolio is untouched. */
test(
  "text edits, size, visibility, clearing and icon scale survive saving and restart",
  { timeout: 120_000 },
  async () => {
    const repository = process.cwd();
    const fixtureParent = path.join(repository, ".local");
    await fs.mkdir(fixtureParent, { recursive: true });
    const fixture = await fs.mkdtemp(
      path.join(fixtureParent, "editor-typography-"),
    );
    const original = await fs.readFile(
      path.join(repository, "src/content/portfolio.json"),
      "utf8",
    );
    const contentPath = path.join(fixture, "src/content/portfolio.json");
    const readData = async () =>
      JSON.parse(await fs.readFile(contentPath, "utf8")) as PortfolioData;
    const browser = await chromium.launch({
      channel: "chrome",
      headless: true,
    });
    let server: ViteDevServer | undefined;
    let origin = "";
    const start = async () => {
      server = await createServer({
        configFile: false,
        root: fixture,
        cacheDir: path.join(fixture, "node_modules/.vite"),
        plugins: [react(), localEditorPlugin()],
        logLevel: "silent",
        server: {
          host: "127.0.0.1",
          port: 0,
          fs: { allow: [fixture, path.join(repository, "node_modules")] },
        },
      });
      await server.listen();
      const address = server.httpServer!.address();
      assert(address && typeof address !== "string");
      origin = `http://127.0.0.1:${address.port}`;
    };
    const textScale = async (locator: Locator, scale: number) => {
      await expect
        .poll(() =>
          locator.evaluate(
            (element) =>
              parseFloat(getComputedStyle(element).fontSize) /
              parseFloat(getComputedStyle(element.parentElement!).fontSize),
          ),
        )
        .toBeCloseTo(scale, 2);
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
      const initial = await readData();
      // Older portfolios without Appearance still get the new 70%-larger default.
      delete initial.appearance;
      await fs.writeFile(contentPath, JSON.stringify(initial, null, 2));
      await start();
      const page = await browser.newPage({
        viewport: { width: 1440, height: 1000 },
        reducedMotion: "reduce",
      });
      const errors: string[] = [];
      page.on("pageerror", (error) => errors.push(error.message));
      await page.goto(origin);
      await expect
        .poll(() =>
          page
            .locator(".social-link svg")
            .first()
            .evaluate((element) => parseFloat(getComputedStyle(element).width)),
        )
        .toBeCloseTo(34, 1);
      await expect
        .poll(() =>
          page
            .locator(".cal-logo")
            .evaluate((element) => parseFloat(getComputedStyle(element).width)),
        )
        .toBeCloseTo(132.6, 1);
      const publicText = (id: string) =>
        page.locator(`[data-text-id="${id}"]`).first();
      const field = (id: string) =>
        page
          .locator(".editor-field")
          .filter({ has: page.locator(`#editor-${id}`) });
      const preview = () =>
        page
          .getByRole("button", { name: "Preview public view", exact: true })
          .click();
      const returnToEditor = () =>
        page
          .getByRole("button", { name: "Return to editing", exact: true })
          .click();
      await page
        .getByRole("button", { name: "Developer Mode", exact: true })
        .click();
      await expect(page.locator("#editor-profile-introduction")).toBeEnabled();
      await page
        .locator("#editor-profile-introduction")
        .fill("A typography persistence fixture.");
      await field("profile-introduction")
        .locator('.text-style-controls input[type="number"]')
        .fill("150");
      await preview();
      await expect(publicText("profile--introduction")).toHaveText(
        "A typography persistence fixture.",
      );
      await textScale(publicText("profile--introduction"), 1.5);
      await returnToEditor();
      await field("profile-introduction")
        .locator('.text-style-controls input[type="checkbox"]')
        .check();
      await preview();
      await expect(publicText("profile--introduction")).toHaveCount(0);
      await returnToEditor();
      await field("profile-introduction")
        .locator('.text-style-controls input[type="checkbox"]')
        .uncheck();
      await page.locator("#editor-profile-introduction").fill("");
      await preview();
      await expect(publicText("profile--introduction")).toHaveCount(0);
      await returnToEditor();
      await page
        .locator("#editor-profile-introduction")
        .fill("A typography persistence fixture.");

      await page
        .getByRole("button", { name: "Website text", exact: true })
        .click();
      await page
        .locator("#editor-copy-workNote")
        .fill("Rewritten work section note");
      await field("copy-workNote")
        .locator('.text-style-controls input[type="number"]')
        .fill("125");
      await page
        .locator("#editor-copy-projectsNote")
        .fill("Rewritten project section note");
      await field("copy-projectsNote")
        .locator('.text-style-controls input[type="number"]')
        .fill("140");
      await preview();
      await expect(publicText("copy--workNote")).toHaveText(
        "Rewritten work section note",
      );
      await expect(publicText("copy--projectsNote")).toHaveText(
        "Rewritten project section note",
      );
      await textScale(publicText("copy--workNote"), 1.25);
      await textScale(publicText("copy--projectsNote"), 1.4);
      await returnToEditor();
      await page
        .getByRole("button", { name: "Website text", exact: true })
        .click();
      await field("copy-workNote")
        .locator('.text-style-controls input[type="checkbox"]')
        .check();
      await page.locator("#editor-copy-projectsNote").fill("");
      await field("copy-documentPage")
        .locator('.text-style-controls input[type="number"]')
        .fill("150");
      await field("copy-documentPage")
        .locator('.text-style-controls input[type="checkbox"]')
        .check();

      await page
        .getByRole("button", { name: "Appearance", exact: true })
        .click();
      await page
        .getByRole("button", { name: "Add appearance", exact: true })
        .click();
      await expect(
        page.locator("#editor-appearance-introIconScale"),
      ).toHaveValue("1.7");
      await page.locator("#editor-appearance-introIconScale").fill("2.1");
      await preview();
      await expect(publicText("copy--workNote")).toHaveCount(0);
      await expect(publicText("copy--projectsNote")).toHaveCount(0);
      await expect
        .poll(() =>
          page
            .locator(".social-link svg")
            .first()
            .evaluate((element) => parseFloat(getComputedStyle(element).width)),
        )
        .toBeCloseTo(42, 1);
      await returnToEditor();
      await page
        .getByRole("button", { name: "Save changes", exact: true })
        .click();
      await expect(page.getByRole("status")).toContainText(
        "Saved to src/content/portfolio.json",
      );
      const saved = await readData();
      assert.equal(
        saved.profile.introduction,
        "A typography persistence fixture.",
      );
      assert.equal(saved.copy?.workNote, "Rewritten work section note");
      assert.equal(saved.copy?.projectsNote, "");
      assert.equal(saved.appearance?.introIconScale, 2.1);
      assert(
        saved.textStyles?.some(
          (style) =>
            style.id === "profile--introduction" &&
            style.scale === 150 &&
            !style.hidden,
        ),
      );
      assert(
        saved.textStyles?.some(
          (style) =>
            style.id === "copy--workNote" &&
            style.scale === 125 &&
            style.hidden,
        ),
      );
      await page.close();
      await server!.close();
      await start();
      const reopened = await browser.newPage({
        viewport: { width: 1440, height: 1000 },
        reducedMotion: "reduce",
      });
      reopened.on("pageerror", (error) => errors.push(error.message));
      await reopened.goto(origin);
      const introduction = reopened.locator(
        '[data-text-id="profile--introduction"]',
      );
      await expect(introduction).toHaveText(
        "A typography persistence fixture.",
      );
      await textScale(introduction, 1.5);
      await expect(
        reopened.locator('[data-text-id="copy--workNote"]'),
      ).toHaveCount(0);
      await expect(
        reopened.locator('[data-text-id="copy--projectsNote"]'),
      ).toHaveCount(0);
      await expect
        .poll(() =>
          reopened
            .locator(".social-link svg")
            .first()
            .evaluate((element) => parseFloat(getComputedStyle(element).width)),
        )
        .toBeCloseTo(42, 1);
      await reopened.getByRole("button", { name: /^ME 132 / }).click();
      const presentation = initial.semesters
        .flatMap((semester) => semester.courses)
        .find((course) => course.code === "ME 132")!
        .resources.find((resource) =>
          resource.src.endsWith("sample-presentation.pdf"),
        )!;
      await reopened
        .getByRole("dialog")
        .getByRole("button", { name: new RegExp(presentation.title) })
        .click();
      const selector = reopened.locator("#document-page-select");
      await expect(selector).toHaveCount(1);
      await expect(selector).toBeHidden();
      await expect(selector).toHaveAttribute("style", /font-size: 1\.5em/);
      const next = reopened.getByRole("button", {
        name: "Next document page",
        exact: true,
      });
      await expect(next).toBeVisible();
      await next.click();
      await expect(selector).toHaveValue("2");
      assert.equal(errors.length, 0, errors.join("\n"));
      assert.equal(
        await fs.readFile(
          path.join(repository, "src/content/portfolio.json"),
          "utf8",
        ),
        original,
      );
    } finally {
      await browser.close();
      await server?.close();
      assert(
        within(path.resolve(fixtureParent), path.resolve(fixture)) &&
          path.basename(fixture).startsWith("editor-typography-"),
      );
      await fs.rm(fixture, { recursive: true, force: true });
    }
  },
);
