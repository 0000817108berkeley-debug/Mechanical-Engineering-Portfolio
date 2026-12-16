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

test("appended project follows the same year order in the grid and modal navigation", async ({
  page,
}) => {
  const saved = await readFile("src/content/portfolio.json", "utf8");
  const draft = JSON.parse(saved) as PortfolioData;
  const existing2026 = draft.projects.filter(
    (project) => project.year === 2026,
  );
  const first2025 = draft.projects.find((project) => project.year === 2025)!;
  draft.projects.push({
    ...structuredClone(existing2026[0]),
    id: "qa-added-2026",
    title: "Sample: Appended 2026 draft",
    blocks: [],
  });
  await page.goto("/");
  await previewDraft(page, draft);
  const firstYearTiles = page
    .locator("#university-projects .project-year")
    .first()
    .locator(".project-tile");
  await expect(firstYearTiles).toHaveCount(existing2026.length + 1);
  await expect(firstYearTiles.last()).toContainText(
    "Sample: Appended 2026 draft",
  );
  await firstYearTiles.nth(existing2026.length - 1).click();
  const modal = page.getByRole("dialog");
  await modal
    .getByRole("button", { name: "Next project", exact: true })
    .click();
  await expect(modal).toHaveAccessibleName("Sample: Appended 2026 draft");
  await modal
    .getByRole("button", { name: "Next project", exact: true })
    .click();
  await expect(modal).toHaveAccessibleName(first2025.title);
  await modal
    .getByRole("button", { name: "Previous project", exact: true })
    .click();
  await expect(modal).toHaveAccessibleName("Sample: Appended 2026 draft");
  await page.keyboard.press("Escape");
  await discardDraft(page);
  expect(await readFile("src/content/portfolio.json", "utf8")).toBe(saved);
});

test("piano, project, and course video captions and transcripts load from an unsaved draft", async ({
  page,
}) => {
  const saved = await readFile("src/content/portfolio.json", "utf8");
  const draft = JSON.parse(saved) as PortfolioData;
  const captions = "assets/test-caption.vtt";
  const transcript =
    "Test transcript for a synthetic recording. No personal performance is claimed.";
  const fixture =
    "WEBVTT\n\n00:00.000 --> 00:04.000\nSynthetic caption for viewer testing.\n";
  await page.route("**/assets/test-caption.vtt", (route) =>
    route.fulfill({ contentType: "text/vtt; charset=utf-8", body: fixture }),
  );
  const performance = draft.piano.performances[0];
  performance.captions = captions;
  performance.transcript = transcript;
  const project = draft.projects.find(
    (entry) => entry.id === "spherical-wrist",
  )!;
  const block = project.blocks.find((entry) => entry.type === "video")!;
  block.captions = captions;
  block.transcript = transcript;
  const course = draft.semesters
    .flatMap((semester) => semester.courses)
    .find((entry) => entry.code === "ME 132")!;
  course.resources.push({
    id: "qa-video-resource",
    title: "Test video resource",
    category: "Reference sheets",
    kind: "video",
    src: performance.video!,
    captions,
    transcript,
    sample: true,
  });
  await page.goto("/");
  await previewDraft(page, draft);
  const checkPlayer = async () => {
    const modal = page.locator("dialog[open]").last();
    const video = modal.locator("video").first();
    await video.scrollIntoViewIfNeeded();
    await video.evaluate(async (element) => {
      element.muted = true;
      await element.play();
    });
    await expect
      .poll(() => video.locator("track").evaluate((track) => track.readyState))
      .toBe(2);
    await expect
      .poll(() =>
        video.evaluate((element) => element.textTracks[0]?.cues?.length ?? 0),
      )
      .toBeGreaterThan(0);
    const wrapper = modal
      .locator(".media-player")
      .filter({ has: page.locator("video") })
      .first();
    await wrapper.locator(".media-transcript summary").click();
    await expect(wrapper.locator(".media-transcript div")).toHaveText(
      transcript,
    );
  };
  await page
    .getByRole("button", { name: /Selected Performances Piano Portfolio/ })
    .click();
  await checkPlayer();
  await page.keyboard.press("Escape");
  await expect(page.locator("dialog[open]")).toHaveCount(0);
  await page
    .getByRole("button", { name: /Spherical Wrist Robot/ })
    .first()
    .click();
  await checkPlayer();
  await page.keyboard.press("Escape");
  await expect(page.locator("dialog[open]")).toHaveCount(0);
  await page.getByRole("button", { name: /^ME 132 / }).click();
  await page
    .getByRole("dialog")
    .getByRole("button", { name: /Test video resource/ })
    .click();
  await checkPlayer();
  await page.keyboard.press("Escape");
  await expect(page.locator("dialog[open]")).toHaveCount(1);
  await page.keyboard.press("Escape");
  await expect(page.locator("dialog[open]")).toHaveCount(0);
  await discardDraft(page);
  expect(await readFile("src/content/portfolio.json", "utf8")).toBe(saved);
});
