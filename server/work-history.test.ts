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
  "whole work rows expand by pointer and keyboard even without resources",
  { timeout: 60_000 },
  async () => {
    const repository = process.cwd();
    const fixtureParent = path.join(repository, ".local");
    await fs.mkdir(fixtureParent, { recursive: true });
    const fixture = await fs.mkdtemp(path.join(fixtureParent, "work-history-"));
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
      const work = data.work[0];
      work.resources = [];
      work.hidden = false;
      work.sample = false;
      work.doNotExpand = false;
      await fs.writeFile(contentPath, JSON.stringify(data, null, 2));
      server = await createServer({
        configFile: false,
        root: fixture,
        cacheDir: path.join(fixture, "node_modules", ".vite"),
        plugins: [react()],
        logLevel: "silent",
        server: {
          host: "127.0.0.1",
          port: 5192,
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
      await page.goto("http://127.0.0.1:5192/");
      const row = page.locator(".work-row").first();
      const expand = row.getByRole("button", {
        name: `Expand ${work.organization} work experience`,
        exact: true,
      });
      await expect(
        row.getByRole("heading", { name: work.organization, exact: true }),
      ).toBeVisible();
      await expect(row.locator(".text-link")).toHaveCount(0);
      await expect(row.locator("button button, button a")).toHaveCount(0);
      const rowBounds = await row.boundingBox();
      const buttonBounds = await expand.boundingBox();
      assert.ok(rowBounds && buttonBounds);
      assert.ok(
        Math.abs(rowBounds.width - buttonBounds.width) <= 1 &&
          Math.abs(rowBounds.height - buttonBounds.height) <= 1,
        "The expand button covers the row.",
      );
      const before = await row.evaluate(
        (element) => getComputedStyle(element).backgroundColor,
      );
      await row.hover();
      await expect
        .poll(() =>
          row.evaluate((element) => getComputedStyle(element).backgroundColor),
        )
        .not.toBe(before);
      await expect(row.locator(".work-expand-indicator")).toBeVisible();
      // Click a blank area near the left edge, away from the heading and supporting links.
      await row.click({ position: { x: 5, y: rowBounds.height / 2 } });
      await expect(page.getByRole("dialog")).toHaveAccessibleName(
        work.organization,
      );
      await expect(page.getByRole("dialog")).toContainText(work.role);
      await expect(page.getByRole("dialog")).toContainText(work.dates);
      await expect(page.getByRole("dialog")).toContainText(work.location);
      await expect(page.getByRole("dialog")).toContainText(work.description);
      for (const bullet of work.bullets)
        await expect(page.getByRole("dialog")).toContainText(bullet);
      await page.keyboard.press("Escape");
      for (const key of ["Enter", "Space"]) {
        await expand.focus();
        await expect(expand).toBeFocused();
        await expect
          .poll(() =>
            expand.evaluate(
              (element) => getComputedStyle(element).outlineStyle,
            ),
          )
          .toBe("solid");
        await page.keyboard.press(key);
        await expect(page.getByRole("dialog")).toHaveAccessibleName(
          work.organization,
        );
        await page.keyboard.press("Escape");
        await expect(expand).toBeFocused();
      }
      const supporting = page.locator(".work-row .text-link").first();
      if (await supporting.count()) {
        await supporting.click();
        await expect(page.getByRole("dialog")).toBeVisible();
        await page.keyboard.press("Escape");
      }
      await page.setViewportSize({ width: 390, height: 844 });
      await expect
        .poll(() =>
          page.evaluate(
            () => document.documentElement.scrollWidth <= window.innerWidth,
          ),
        )
        .toBe(true);
      await expand.click({ position: { x: 5, y: 5 } });
      await expect(page.getByRole("dialog")).toHaveAccessibleName(
        work.organization,
      );
      await page.keyboard.press("Escape");
      assert.deepEqual(errors, []);
      await page.close();
    } finally {
      await browser.close();
      await server?.close();
      assert.ok(
        within(path.resolve(fixtureParent), path.resolve(fixture)) &&
          path.basename(fixture).startsWith("work-history-"),
      );
      await fs.rm(fixture, { recursive: true, force: true });
    }
  },
);
