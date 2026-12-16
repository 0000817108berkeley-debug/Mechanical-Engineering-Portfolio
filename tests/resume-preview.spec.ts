import { test, expect, type Page } from "@playwright/test";
import { readFile } from "node:fs/promises";
import type { PortfolioData } from "../src/types";

async function previewDraft(page: Page, data: PortfolioData) {
  await page.getByRole("button", { name: "Developer Mode" }).click();
  const editor = page.getByRole("dialog");
  await expect(
    editor.getByRole("button", { name: "Save changes", exact: true }),
  ).toBeEnabled();
  await editor
    .locator('input[type=file][accept=".json,application/json"]')
    .setInputFiles({
      name: "portfolio.json",
      mimeType: "application/json",
      buffer: Buffer.from(JSON.stringify(data)),
    });
  await expect(editor.getByRole("status")).toContainText(
    "Imported into your draft",
  );
  await editor.getByRole("button", { name: "Preview public view" }).click();
}

async function discardDraft(page: Page) {
  await page.getByRole("button", { name: "Return to editing" }).click();
  await page
    .getByRole("button", { name: "Discard changes", exact: true })
    .click();
  await page
    .getByRole("button", { name: "Discard unsaved changes", exact: true })
    .click();
  await page
    .getByRole("button", { name: "Exit Developer Mode", exact: true })
    .click();
}

async function expectPreview(page: Page, ratio: number) {
  const preview = page.locator(".resume-pdf-preview");
  await expect(preview).toHaveAttribute("data-status", "ready");
  const canvas = preview.locator("canvas");
  const box = await canvas.boundingBox();
  const card = await page
    .getByRole("button", { name: "Open resume", exact: true })
    .boundingBox();
  expect(box!.width / box!.height).toBeCloseTo(ratio, 2);
  expect(box!.width).toBeLessThan(card!.width);
  expect(box!.height).toBeLessThan(card!.height);
  expect(await canvas.evaluate((element) => element.width)).toBeGreaterThan(
    150,
  );
  expect(
    await canvas.evaluate((element) => {
      const pixels = element
        .getContext("2d")!
        .getImageData(0, 0, element.width, element.height).data;
      let darkPixels = 0;
      for (let offset = 0; offset < pixels.length; offset += 4) {
        if (pixels[offset] < 180 && pixels[offset + 3] > 0) darkPixels++;
      }
      return darkPixels;
    }),
  ).toBeGreaterThan(50);
  await expect(page.locator(".resume-pdf-preview canvas")).toHaveCount(1);
}

test("PDF resume renders its first page at desktop and mobile sizes and still opens the full viewer", async ({
  page,
}) => {
  const saved = await readFile("src/content/portfolio.json", "utf8");
  const draft = JSON.parse(saved) as PortfolioData;
  const baselinePreview =
    draft.profile.resumePreview || draft.profile.resume.src;
  draft.profile.resume.src = "assets/resume/sample-resume.pdf";
  draft.profile.resume.sample = false;
  draft.profile.resumePreview = draft.profile.resume.src;
  await page.goto("/");
  await previewDraft(page, draft);
  await expectPreview(page, 8.5 / 11);
  await page.screenshot({ path: "test-results/resume-pdf-desktop.png" });
  await page.setViewportSize({ width: 390, height: 844 });
  await page
    .getByRole("button", { name: "Open resume", exact: true })
    .scrollIntoViewIfNeeded();
  await expectPreview(page, 8.5 / 11);
  expect(
    await page.evaluate(() => document.documentElement.scrollWidth),
  ).toBeLessThanOrEqual(390);
  await page.screenshot({ path: "test-results/resume-pdf-mobile.png" });
  await page.getByRole("button", { name: "Open resume", exact: true }).click();
  const modal = page.locator("dialog[open]").last();
  await expect(modal.locator(".pdf-page > canvas")).toBeVisible();
  await expect(modal.locator(".pdf-text-layer")).not.toBeEmpty();
  await expect(
    modal.getByRole("link", { name: "Download", exact: true }),
  ).toHaveAttribute(
    "href",
    new RegExp(draft.profile.resume.src.replaceAll(".", "\\.")),
  );
  await page.keyboard.press("Escape");
  await discardDraft(page);
  if (/\.pdf(?:[?#]|$)/i.test(baselinePreview)) {
    await expect(page.locator(".resume-pdf-preview")).toHaveAttribute(
      "data-status",
      "ready",
    );
  } else {
    await expect(page.locator(".resume-preview > img")).toHaveAttribute(
      "src",
      new RegExp(baselinePreview.replaceAll(".", "\\.")),
    );
  }
  expect(await readFile("src/content/portfolio.json", "utf8")).toBe(saved);
});

test("an empty preview uses the resume PDF and preserves a landscape first page", async ({
  page,
}) => {
  const saved = await readFile("src/content/portfolio.json", "utf8");
  const draft = JSON.parse(saved) as PortfolioData;
  draft.profile.resume.src = "assets/coursework/sample-presentation.pdf";
  draft.profile.resumePreview = "";
  await page.goto("/");
  await previewDraft(page, draft);
  await expectPreview(page, 16 / 9);
  await page.getByRole("button", { name: "Open resume", exact: true }).click();
  const modal = page.locator("dialog[open]").last();
  await expect(
    modal.getByLabel("Document page", { exact: true }).locator("option"),
  ).toHaveCount(3);
  await page.keyboard.press("Escape");
  await discardDraft(page);
  expect(await readFile("src/content/portfolio.json", "utf8")).toBe(saved);
});

test("an unavailable PDF preview keeps its open action and selected-file download available", async ({
  page,
}) => {
  const saved = await readFile("src/content/portfolio.json", "utf8");
  const draft = JSON.parse(saved) as PortfolioData;
  draft.profile.resumePreview = "assets/resume/unavailable-preview.pdf";
  await page.route("**/assets/resume/unavailable-preview.pdf", (route) =>
    route.fulfill({
      contentType: "application/pdf",
      body: "Invalid PDF fixture",
    }),
  );
  await page.goto("/");
  await previewDraft(page, draft);
  await expect(page.locator(".resume-pdf-preview")).toHaveAttribute(
    "data-status",
    "error",
  );
  await expect(
    page.getByText("Preview unavailable", { exact: true }),
  ).toBeVisible();
  await page.getByRole("button", { name: "Open resume", exact: true }).click();
  const modal = page.locator("dialog[open]").last();
  await expect(modal.locator(".empty-state")).toBeVisible();
  await expect(
    modal.getByRole("link", { name: "Download", exact: true }),
  ).toHaveAttribute("href", /assets\/resume\/unavailable-preview\.pdf$/);
  await page.keyboard.press("Escape");
  await discardDraft(page);
  expect(await readFile("src/content/portfolio.json", "utf8")).toBe(saved);
});
