import assert from "node:assert/strict";
import { test } from "node:test";
import { promises as fs } from "node:fs";
import path from "node:path";
import { chromium, expect, type Page } from "@playwright/test";
import AxeBuilder from "@axe-core/playwright";
import react from "@vitejs/plugin-react";
import { createServer, type ViteDevServer } from "vite";
import { localEditorPlugin } from "./local-editor";
import { validatePortfolio } from "../src/editor/schema";
import type { PortfolioData } from "../src/types";
import original from "../src/content/portfolio.json";

test("section order is optional, unique, confined to safe anchors, and leaves legacy content unchanged", () => {
  const legacy = structuredClone(original) as PortfolioData;
  delete legacy.sectionOrder;
  const before = JSON.stringify(legacy);
  validatePortfolio(legacy);
  assert.equal(JSON.stringify(legacy), before);
  validatePortfolio({
    ...legacy,
    sectionOrder: ["contact", "custom-section-removed_123", "summary"],
  });
  for (const sectionOrder of [
    ["summary", "summary"],
    ["unrecognized"],
    ["custom-section-../secret"],
    ["custom-section-"],
    ["custom-section-" + "a".repeat(101)],
    [1],
  ])
    assert.throws(() => validatePortfolio({ ...legacy, sectionOrder }));
});

test(
  "section headings reorder by pointer and keyboard, preview page/navigation together, and survive Save/reload/export while Discard restores order",
  { timeout: 120_000 },
  async () => {
    const repository = process.cwd();
    const parent = path.join(repository, ".local");
    await fs.mkdir(parent, { recursive: true });
    const fixture = await fs.mkdtemp(
      path.join(parent, "section-order-editor-"),
    );
    const contentFile = path.join(fixture, "src/content/portfolio.json");
    const browser = await chromium.launch({
      channel: "chrome",
      headless: true,
    });
    let server: ViteDevServer | undefined;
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
        await fs.readFile(contentFile, "utf8"),
      ) as PortfolioData;
      delete data.sectionOrder;
      data.textStyleVersion = 2;
      data.copy = { workHistory: "Career & experience" };
      data.textStyles = [{ id: "copy--workHistory", scale: 125 }];
      data.settings.showPlaceholders = true;
      data.profile.resume = {
        ...data.profile.resume,
        kind: "image",
        src: "assets/system/image-unavailable.svg",
        sample: false,
      };
      data.profile.resumePreview = data.profile.resume.src;
      data.customSections = [
        {
          id: "skills",
          title: "Practical skills",
          description: "",
          entries: [],
        },
        {
          id: "research",
          title: "Research notebook",
          description: "",
          entries: [],
        },
        {
          id: "private",
          title: "Private experiments",
          description: "",
          entries: [],
          hidden: true,
        },
      ];
      await fs.writeFile(contentFile, JSON.stringify(data, null, 2));
      server = await createServer({
        configFile: false,
        root: fixture,
        cacheDir: path.join(fixture, ".vite"),
        plugins: [react(), localEditorPlugin()],
        logLevel: "silent",
        server: {
          host: "127.0.0.1",
          port: 0,
          fs: { allow: [fixture, path.join(repository, "node_modules")] },
        },
      });
      await server.listen();
      const url = server.resolvedUrls!.local[0];
      const context = await browser.newContext({
        viewport: { width: 1440, height: 1100 },
        reducedMotion: "reduce",
      });
      const page = await context.newPage();
      const errors: string[] = [];
      page.on("pageerror", (error) => errors.push(error.message));
      await page.goto(url);
      const defaults = [
        "summary",
        "work-history",
        "university-projects",
        "coursework",
        "custom-section-skills",
        "fun-facts",
        "custom-section-research",
        "custom-section-private",
        "contact",
      ];
      const publicOrder = (order: string[]) =>
        order.filter((id) => id !== "custom-section-private");
      const pageOrder = () =>
        page
          .locator("main > section[id]")
          .evaluateAll((nodes) => nodes.map((node) => node.id));
      const navOrder = () =>
        page
          .locator('nav[aria-label="Main navigation"] a')
          .evaluateAll((nodes) =>
            nodes.map((node) => node.getAttribute("href")!.slice(1)),
          );
      const checkPublicOrder = async (order: string[]) => {
        await expect.poll(pageOrder).toEqual(publicOrder(order));
        await expect.poll(navOrder).toEqual(publicOrder(order));
        await expect
          .poll(() =>
            page
              .locator("main > section[id] .section-number")
              .allTextContents(),
          )
          .toEqual(
            publicOrder(order).map((_, index) =>
              String(index + 1).padStart(2, "0"),
            ),
          );
      };
      const openOrder = async (page: Page, label = "Developer Mode") => {
        await page.getByRole("button", { name: label, exact: true }).click();
        await page
          .getByRole("navigation", { name: "Editable sections" })
          .getByRole("button", { name: "Section order", exact: true })
          .click();
        await expect(
          page
            .locator('[data-sortable-path="sectionOrder"] .editor-drag-handle')
            .first(),
        ).toBeEnabled();
      };
      await checkPublicOrder(defaults);
      await openOrder(page);
      const list = page.getByRole("list", { name: "Page section order" });
      const rows = list.locator(":scope > [data-sortable-key]");
      const order = () =>
        rows.evaluateAll((nodes) =>
          nodes.map((node) => (node as HTMLElement).dataset.sortableKey),
        );
      await expect.poll(order).toEqual(defaults);
      await expect(
        list.getByText("Career & experience", { exact: true }),
      ).toBeVisible();
      await expect(
        list.getByText("Practical skills", { exact: true }),
      ).toBeVisible();
      await expect(
        list.getByText("Not shown publicly", { exact: true }),
      ).toHaveCount(1);
      await expect(list.getByRole("button", { name: /^Remove / })).toHaveCount(
        0,
      );
      await expect(list.locator("input,textarea,select")).toHaveCount(0);
      const source = rows
        .nth(0)
        .getByRole("button", { name: "Drag to reorder Summary", exact: true });
      await source.scrollIntoViewIfNeeded();
      const start = (await source.boundingBox())!,
        target = (await rows.nth(1).boundingBox())!;
      assert.ok(start && target);
      await page.mouse.move(
        start.x + start.width / 2,
        start.y + start.height / 2,
      );
      await page.mouse.down();
      await page.mouse.move(
        start.x + start.width / 2,
        target.y + target.height - 4,
        { steps: 8 },
      );
      await expect(list.locator(".is-drop-before")).toHaveCount(1);
      assert.deepEqual(
        await order(),
        defaults,
        "Pointer movement is not a draft mutation until release.",
      );
      await page.mouse.up();
      const reordered = [...defaults];
      reordered.splice(0, 2, "work-history", "summary");
      await expect.poll(order).toEqual(reordered);
      await expect(
        list.getByRole("button", {
          name: "Drag to reorder Summary",
          exact: true,
        }),
      ).toBeFocused();
      await page
        .getByRole("button", { name: "Preview public view", exact: true })
        .click();
      await checkPublicOrder(reordered);
      await openOrder(page, "Return to editing");
      const response = page.waitForResponse(
        (response) =>
          response.url().endsWith("/__portfolio/save") &&
          response.request().method() === "PUT",
      );
      await page
        .getByRole("button", { name: "Save changes", exact: true })
        .click();
      assert.equal((await response).status(), 200);
      const saved = JSON.parse(
        await fs.readFile(contentFile, "utf8"),
      ) as PortfolioData;
      assert.deepEqual(saved.sectionOrder, reordered);
      const { sectionOrder: ignored, ...savedContent } = saved;
      assert.ok(ignored);
      assert.deepEqual(
        savedContent,
        data,
        "Only the requested ordering field is written; all data and text-style IDs are preserved.",
      );
      await page.reload();
      await checkPublicOrder(reordered);
      await openOrder(page);
      await list
        .getByRole("button", { name: "Move Contact up", exact: true })
        .click();
      const draftOrder = [...reordered];
      draftOrder.splice(
        draftOrder.length - 2,
        2,
        "contact",
        "custom-section-private",
      );
      await expect.poll(order).toEqual(draftOrder);
      await expect(
        list.getByRole("button", { name: "Move Contact up", exact: true }),
      ).toBeFocused();
      await page
        .getByRole("button", { name: "Discard changes", exact: true })
        .click();
      await page
        .getByRole("button", { name: "Discard unsaved changes", exact: true })
        .click();
      await expect.poll(order).toEqual(reordered);
      const pendingDownload = page.waitForEvent("download");
      await page
        .getByRole("button", { name: "Export portfolio data", exact: true })
        .click();
      const archive = JSON.parse(
        await fs.readFile((await (await pendingDownload).path())!, "utf8"),
      );
      assert.deepEqual(archive.data.sectionOrder, reordered);
      assert.deepEqual(archive.data.textStyles, data.textStyles);
      await page
        .getByRole("navigation", { name: "Editable sections" })
        .getByRole("button", { name: "Skills & custom sections", exact: true })
        .click();
      const research = page.locator(
        '[data-sortable-path="customSections"] > [data-sortable-key="research"]',
      );
      await research.locator("summary").first().click();
      await research
        .getByRole("button", { name: "Move Research notebook up", exact: true })
        .click();
      const customReordered = reordered.map((id) =>
        id === "custom-section-skills"
          ? "custom-section-research"
          : id === "custom-section-research"
            ? "custom-section-skills"
            : id,
      );
      await checkPublicOrder(customReordered);
      await page
        .getByRole("navigation", { name: "Editable sections" })
        .getByRole("button", { name: "Section order", exact: true })
        .click();
      await expect.poll(order).toEqual(customReordered);
      assert.deepEqual(
        customReordered.filter((id) => !id.startsWith("custom-section-")),
        reordered.filter((id) => !id.startsWith("custom-section-")),
      );
      await page
        .getByRole("button", { name: "Discard changes", exact: true })
        .click();
      await page
        .getByRole("button", { name: "Discard unsaved changes", exact: true })
        .click();
      await expect.poll(order).toEqual(reordered);
      await checkPublicOrder(reordered);

      // Move the old last section first and leave Fun Facts last. This exercises
      // navigation assumptions independently of the initial adjacent-row move.
      await page.setViewportSize({ width: 1440, height: 1800 });
      const contactHandle = list.getByRole("button", {
        name: "Drag to reorder Contact",
        exact: true,
      });
      await contactHandle.scrollIntoViewIfNeeded();
      await expect(rows.first()).toBeInViewport();
      const contactStart = (await contactHandle.boundingBox())!;
      const firstRow = (await rows.first().boundingBox())!;
      await page.mouse.move(
        contactStart.x + contactStart.width / 2,
        contactStart.y + contactStart.height / 2,
      );
      await page.mouse.down();
      await page.mouse.move(
        contactStart.x + contactStart.width / 2,
        firstRow.y + 4,
        { steps: 12 },
      );
      await expect(list.locator(".is-drop-before")).toHaveCount(1);
      await page.mouse.up();
      const navigationOrder = [
        "contact",
        ...reordered.filter((id) => id !== "contact"),
      ];
      await expect.poll(order).toEqual(navigationOrder);
      while (
        navigationOrder.indexOf("fun-facts") <
        navigationOrder.length - 1
      ) {
        await list
          .getByRole("button", { name: "Move Fun Facts down", exact: true })
          .click();
        const index = navigationOrder.indexOf("fun-facts");
        navigationOrder.splice(index, 1);
        navigationOrder.splice(index + 1, 0, "fun-facts");
        await expect.poll(order).toEqual(navigationOrder);
      }
      const navigationSave = page.waitForResponse(
        (response) =>
          response.url().endsWith("/__portfolio/save") &&
          response.request().method() === "PUT",
      );
      await page
        .getByRole("button", { name: "Save changes", exact: true })
        .click();
      assert.equal((await navigationSave).status(), 200);
      await expect(
        page.getByRole("button", { name: "Discard changes", exact: true }),
      ).toBeDisabled();
      await page.reload();
      await page.setViewportSize({ width: 1440, height: 1100 });
      await checkPublicOrder(navigationOrder);
      await openOrder(page);
      await page
        .getByRole("button", { name: "Preview public view", exact: true })
        .click();
      const nav = page.getByRole("navigation", { name: "Main navigation" });
      const clickDestination = async (id: string) => {
        const toggle = page.getByRole("button", {
          name: "Open navigation",
          exact: true,
        });
        if (await toggle.isVisible()) await toggle.click();
        const link = nav.locator(`a[href="#${id}"]`);
        await link.click();
        await expect(link).toHaveAttribute("aria-current", "location");
        await expect(page.locator(`#${id}`)).toBeInViewport();
        assert.equal(new URL(page.url()).hash, `#${id}`);
      };
      await clickDestination("contact");
      await clickDestination("coursework");
      await clickDestination("summary");
      await page.mouse.move(1400, 650);
      await page.mouse.wheel(0, 100_000);
      await expect
        .poll(() =>
          page.evaluate(
            () =>
              innerHeight + scrollY >=
              document.documentElement.scrollHeight - 8,
          ),
        )
        .toBe(true);
      await expect(nav.locator('a[href="#fun-facts"]')).toHaveAttribute(
        "aria-current",
        "location",
      );
      assert.equal(
        new URL(page.url()).hash,
        "#summary",
        "Manual scroll updates the active section without rewriting the last selected fragment.",
      );
      const backToTop = page.getByRole("link", {
        name: "Back to top",
        exact: true,
      });
      await expect(backToTop).toHaveAttribute("href", "#contact");
      await expect(page.locator(".skip-link")).toHaveAttribute(
        "href",
        "#contact",
      );
      await backToTop.click();
      await expect(page.locator("#contact")).toBeInViewport();
      await expect(nav.locator('a[href="#contact"]')).toHaveAttribute(
        "aria-current",
        "location",
      );
      assert.equal(new URL(page.url()).hash, "#contact");
      await clickDestination("summary");
      await page.mouse.move(1400, 650);
      await page.mouse.wheel(0, -100_000);
      await expect.poll(() => page.evaluate(() => scrollY)).toBe(0);
      await expect(nav.locator('a[href="#contact"]')).toHaveAttribute(
        "aria-current",
        "location",
      );
      await openOrder(page, "Return to editing");
      await expect.poll(order).toEqual(navigationOrder);

      for (const width of [1440, 390]) {
        await page.setViewportSize({
          width,
          height: width === 390 ? 844 : 1100,
        });
        const violations = (
          await new AxeBuilder({ page })
            .include(".portfolio-editor")
            .withTags(["wcag2a", "wcag2aa", "wcag21aa", "wcag22aa"])
            .analyze()
        ).violations;
        assert.deepEqual(
          violations.map(({ id, nodes }) => ({
            id,
            targets: nodes.map((node) => node.target),
          })),
          [],
        );
        assert.ok(
          await page.evaluate(
            () => document.documentElement.scrollWidth <= innerWidth + 1,
          ),
        );
      }
      assert.deepEqual(errors, []);
      await context.close();
    } finally {
      await browser.close();
      await server?.close();
      assert.equal(path.dirname(fixture), parent);
      assert.ok(path.basename(fixture).startsWith("section-order-editor-"));
      await fs.rm(fixture, { recursive: true, force: true });
    }
  },
);
