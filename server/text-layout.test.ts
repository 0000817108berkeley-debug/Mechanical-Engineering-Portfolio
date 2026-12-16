import assert from "node:assert/strict";
import { test } from "node:test";
import { promises as fs } from "node:fs";
import path from "node:path";
import { chromium, firefox, webkit, expect } from "@playwright/test";
import react from "@vitejs/plugin-react";
import { createServer } from "vite";
import { pdfAssets } from "../build/pdf-assets";
import { within } from "./local-editor";
import { textIdForPath } from "../src/text/textIds";
import type { PortfolioData } from "../src/types";

for (const engine of [chromium, firefox, webkit])
  test(
    `${engine.name()}: long 400% text preserves header navigation, work rows, footer controls and scrollable modal content`,
    { timeout: 90_000 },
    async () => {
      const repository = process.cwd(),
        parent = path.join(repository, ".local");
      await fs.mkdir(parent, { recursive: true });
      const fixture = await fs.mkdtemp(path.join(parent, "text-layout-"));
      await fs.cp(path.join(repository, "src"), path.join(fixture, "src"), {
        recursive: true,
      });
      await fs.copyFile(
        path.join(repository, "index.html"),
        path.join(fixture, "index.html"),
      );
      const file = path.join(fixture, "src/content/portfolio.json");
      const data = JSON.parse(await fs.readFile(file, "utf8")) as PortfolioData;
      data.settings.showPlaceholders = true;
      data.profile.name = "Kevin Yi — Mechanical Engineering and Robotics";
      data.copy = {
        ...data.copy,
        headerName: "{name}",
        universityProjects:
          "University Projects and Independent Engineering Research",
        footerCopyright: "© {year} {name}",
        footerNote:
          "DESIGNED WITH CARE. REFINED THROUGH CONTINUOUS LEARNING AND ENGINEERING PRACTICE.",
      };
      data.projects[0].hidden = false;
      data.projects[0].doNotExpand = false;
      data.projects[0].title =
        "Design and Experimental Validation of a Compact Three-Axis Spherical Wrist for Robotic Manipulation";
      data.semesters[0].hidden = false;
      data.semesters[0].courses[0].hidden = false;
      data.semesters[0].courses[0].doNotExpand = false;
      data.semesters[0].courses[0].title =
        "Advanced Dynamics, Feedback Control, and Experimental Methods for Mechanical Systems";
      data.semesters[0].courses[0].resources = [
        {
          id: "layout-document",
          title: "Supporting calculations and experimental procedure",
          category: "Reference",
          kind: "pdf",
          src: "assets/coursework/sample-notes.pdf",
        },
      ];
      data.work[0].dates =
        "May 2025 – August 2026 · Part-time research and summer internship";
      data.work[0].location =
        "San Francisco Bay Area, California — Collaborative Engineering Laboratory";
      const targets: (string | number)[][] = [
        ["copy", "headerName"],
        ["copy", "universityProjects"],
        ["copy", "footerCopyright"],
        ["copy", "footerNote"],
        ["projects", 0, "title"],
        ["semesters", 0, "courses", 0, "title"],
        ["work", 0, "dates"],
        ["work", 0, "location"],
      ];
      data.textStyleVersion = 2;
      data.textStyles = targets.map((target) => ({
        id: textIdForPath(data, target),
        scale: 400,
      }));
      await fs.writeFile(file, JSON.stringify(data));
      const server = await createServer({
        configFile: false,
        root: fixture,
        publicDir: path.join(repository, "public"),
        cacheDir: path.join(fixture, "node_modules/.vite"),
        plugins: [react(), pdfAssets()],
        logLevel: "silent",
        server: { host: "127.0.0.1", port: 0, fs: { allow: [repository] } },
      });
      const browser = await engine.launch({
        ...(engine === chromium ? { channel: "chrome" } : {}),
        headless: true,
      });
      try {
        await server.listen();
        const address = server.httpServer!.address();
        assert.ok(address && typeof address !== "string");
        const origin = `http://127.0.0.1:${address.port}`;
        for (const width of [1440, 390, 320]) {
          const page = await browser.newPage({
            viewport: { width, height: 844 },
            reducedMotion: "reduce",
          });
          const errors: string[] = [];
          page.on("pageerror", (error) => errors.push(error.message));
          await page.goto(origin);
          await page.evaluate(() => document.fonts.ready);
          await expect(page.locator(".mobile-toggle")).toBeVisible();
          if (width === 1440) {
            for (const nextWidth of [390, 1440, 390, 1440]) {
              await page.setViewportSize({ width: nextWidth, height: 844 });
              if (nextWidth === 390)
                await expect(page.locator(".site-header")).toHaveAttribute(
                  "data-tall-header",
                  "",
                );
              else
                await expect(page.locator(".site-header")).not.toHaveAttribute(
                  "data-tall-header",
                  "",
                );
              await page.locator(".mobile-toggle").click();
              await expect(page.locator(".navigation.is-open")).toBeVisible();
              await page.keyboard.press("Escape");
              await expect(page.locator(".navigation.is-open")).toHaveCount(0);
              if (nextWidth === 390)
                await expect(page.locator(".site-header")).toHaveAttribute(
                  "data-tall-header",
                  "",
                );
              else
                await expect(page.locator(".site-header")).not.toHaveAttribute(
                  "data-tall-header",
                  "",
                );
            }
          }
          assert.equal(
            await page.evaluate(() => document.documentElement.scrollWidth),
            width,
          );
          const wordmark = await page.locator(".wordmark").boundingBox(),
            header = await page.locator(".site-header").boundingBox();
          assert.ok(
            wordmark &&
              header &&
              wordmark.y >= header.y &&
              wordmark.x + wordmark.width <= width,
          );
          assert.ok(wordmark.y + wordmark.height <= header.y + header.height);
          await page.locator(".mobile-toggle").click();
          const menu = page.locator(".navigation.is-open");
          await expect(menu).toBeVisible();
          const menuBounds = await menu.boundingBox();
          assert.ok(
            menuBounds &&
              menuBounds.y >= 0 &&
              menuBounds.y + menuBounds.height <= 845,
          );
          await menu
            .getByRole("link", { name: "Contact", exact: true })
            .click();
          await expect(menu).toHaveCount(0);
          const contact = await page.locator("#contact").boundingBox();
          const sticky = await page
            .locator(".site-header")
            .evaluate((element) =>
              getComputedStyle(element).position === "sticky"
                ? element.getBoundingClientRect().bottom
                : 0,
            );
          assert.ok(
            contact && contact.y >= sticky - 1,
            "Anchor navigation must account for the actual sticky header.",
          );
          const back = page.locator(".back-top");
          await back.scrollIntoViewIfNeeded();
          const backBounds = await back.boundingBox();
          assert.ok(backBounds && backBounds.width >= 60);

          for (const selector of [".project-tile", ".course-block"]) {
            const trigger = page.locator(selector).first();
            await trigger.click();
            const modal = page.locator("dialog[open]").last();
            const region = modal.locator(".modal__title-region");
            await expect(region).toHaveAttribute("tabindex", "0");
            assert.ok(
              (await modal
                .locator(".modal__body")
                .evaluate((element) => element.clientHeight)) > 200,
            );
            await region.focus();
            await page.keyboard.press("PageDown");
            await expect
              .poll(() => region.evaluate((element) => element.scrollTop))
              .toBeGreaterThan(0);
            const close = modal.getByRole("button", {
              name: "Close dialog",
              exact: true,
            });
            const closeBounds = await close.boundingBox();
            assert.ok(
              closeBounds &&
                closeBounds.y >= 0 &&
                closeBounds.y + closeBounds.height <= 844,
            );
            if (selector === ".course-block") {
              const resource = modal.locator(".resource-row").first();
              await resource.click();
              await expect(page.locator("dialog[open]")).toHaveCount(2);
              await page
                .locator("dialog[open]")
                .last()
                .getByRole("button", { name: "Close dialog", exact: true })
                .click();
              await expect(page.locator("dialog[open]")).toHaveCount(1);
              await expect(resource).toBeFocused();
            }
            await close.click();
            await expect(page.locator("dialog[open]")).toHaveCount(0);
            await expect(trigger).toBeFocused();
          }
          assert.equal(
            await page.evaluate(() => document.documentElement.scrollWidth),
            width,
          );
          assert.deepEqual(errors, []);
          if (width === 390) {
            const previousName = data.profile.name;
            const previousStyles: PortfolioData["textStyles"] = data.textStyles;
            data.profile.name = "Kevin Yi";
            data.textStyles = [];
            await fs.writeFile(file, JSON.stringify(data));
            await expect
              .poll(() =>
                page
                  .locator(".site-header")
                  .evaluate(
                    (element) => element.getBoundingClientRect().height,
                  ),
              )
              .toBe(62);
            await expect(page.locator(".site-header")).not.toHaveAttribute(
              "data-tall-header",
              "",
            );
            await expect
              .poll(() =>
                page.evaluate(() =>
                  document.documentElement.style.getPropertyValue(
                    "--sticky-header-height",
                  ),
                ),
              )
              .toBe("62px");
            data.profile.name = previousName;
            data.textStyles = previousStyles;
            await fs.writeFile(file, JSON.stringify(data));
            await expect(page.locator(".site-header")).toHaveAttribute(
              "data-tall-header",
              "",
            );
          }
          await page.close();
        }
        // A shorter enlarged name stays sticky and uses its actual height for anchors.
        data.profile.name = "Kevin Yi";
        await fs.writeFile(file, JSON.stringify(data));
        server.moduleGraph.invalidateAll();
        const page = await browser.newPage({
          viewport: { width: 390, height: 844 },
          reducedMotion: "reduce",
        });
        await page.goto(origin);
        await page.evaluate(() => document.fonts.ready);
        await expect(page.locator(".site-header")).not.toHaveAttribute(
          "data-tall-header",
          "",
        );
        const height = await page
          .locator(".site-header")
          .evaluate((element) => element.getBoundingClientRect().height);
        assert.ok(height > 62);
        await page.locator(".mobile-toggle").click();
        await page
          .locator(".navigation.is-open")
          .getByRole("link", { name: "Contact", exact: true })
          .click();
        assert.ok(
          (await page.locator("#contact").boundingBox())!.y >= height - 1,
        );
        const refreshed = page.waitForResponse((response) =>
          response.url().includes("/src/hooks/useNavigationFit.ts?t="),
        );
        await fs.appendFile(
          path.join(fixture, "src/hooks/useNavigationFit.ts"),
          "\n// Isolated layout fixture hot reload.\n",
        );
        await refreshed;
        await page.evaluate(
          () =>
            new Promise<void>((resolve) =>
              requestAnimationFrame(() =>
                requestAnimationFrame(() => resolve()),
              ),
            ),
        );
        await expect
          .poll(() =>
            page.evaluate(() => {
              const measured = document
                .querySelector(".site-header")!
                .getBoundingClientRect().height;
              return Math.abs(
                parseFloat(
                  document.documentElement.style.getPropertyValue(
                    "--sticky-header-height",
                  ),
                ) - measured,
              );
            }),
          )
          .toBeLessThan(1);
        await page.close();
      } finally {
        await browser.close();
        await server.close();
        assert.ok(
          within(parent, fixture) &&
            path.basename(fixture).startsWith("text-layout-"),
        );
        await fs.rm(fixture, { recursive: true, force: true });
      }
    },
  );
