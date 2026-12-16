import { test, expect } from "@playwright/test";

test("desktop anchors, nested native dialogs, PDF text, and focus restoration", async ({
  page,
}) => {
  const errors: string[] = [];
  page.on("pageerror", (error) => errors.push(error.message));
  await page.setViewportSize({ width: 1440, height: 1000 });
  await page.goto("/");
  const nav = page.getByRole("navigation", { name: "Main navigation" });
  await expect(nav.getByRole("link")).toHaveCount(7);
  await nav.getByRole("link", { name: "Skills", exact: true }).click();
  await expect(page.locator("#custom-section-skills")).toBeInViewport();
  await expect(
    nav.getByRole("link", { name: "Skills", exact: true }),
  ).toHaveAttribute("aria-current", "location");
  await nav.getByRole("link", { name: "Coursework", exact: true }).click();
  await expect(page.locator("#coursework")).toBeInViewport();
  await expect(
    nav.getByRole("link", { name: "Coursework", exact: true }),
  ).toHaveAttribute("aria-current", "location");
  const courseTrigger = page.getByRole("button", { name: /^ME 132 / });
  await courseTrigger.click();
  const course = page.locator("dialog[open]").first();
  const resource = course.locator(".resource-row").first();
  await resource.click();
  await expect(page.locator("dialog[open]")).toHaveCount(2);
  const viewer = page.locator("dialog[open]").last();
  await expect(viewer.locator(".pdf-page > canvas")).toBeVisible();
  await expect
    .poll(() => viewer.locator(".pdf-text-layer").textContent())
    .toMatch(/SAMPLE/i);
  await viewer.getByRole("button", { name: "Zoom in", exact: true }).click();
  await expect(viewer.locator(".zoom-value")).toHaveText("125%");
  await viewer.locator(".document-scroll").focus();
  await page.keyboard.press("PageDown");
  await expect
    .poll(() =>
      viewer
        .locator(".document-scroll")
        .evaluate((element) => element.scrollTop),
    )
    .toBeGreaterThan(0);
  await page.keyboard.press("Escape");
  await expect(page.locator("dialog[open]")).toHaveCount(1);
  await expect(resource).toBeFocused();
  await page.keyboard.press("Escape");
  await expect(page.locator("dialog[open]")).toHaveCount(0);
  await expect(courseTrigger).toBeFocused();
  expect(errors).toEqual([]);
});

test("mobile navigation, project/photo overlays, and local editor draft forms", async ({
  page,
}) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("/");
  await page.getByRole("button", { name: "Open navigation" }).click();
  const mobileNav = page.getByRole("navigation", { name: "Main navigation" });
  await expect(mobileNav.getByRole("link")).toHaveCount(7);
  await mobileNav.getByRole("link", { name: "Skills", exact: true }).click();
  await expect(page.locator("#custom-section-skills")).toBeInViewport();
  await expect(
    page.getByRole("button", { name: "Open navigation" }),
  ).toHaveAttribute("aria-expanded", "false");
  await page.getByRole("button", { name: "Open navigation" }).click();
  await page
    .getByRole("navigation", { name: "Main navigation" })
    .getByRole("link", { name: "University Projects" })
    .click();
  await expect(
    page.getByRole("button", { name: "Open navigation" }),
  ).toHaveAttribute("aria-expanded", "false");
  await page.getByRole("button", { name: /Spherical Wrist Robot/ }).click();
  const project = page.getByRole("dialog");
  await expect(
    project.getByRole("button", { name: "Close dialog" }),
  ).toBeInViewport();
  await project.getByRole("button", { name: "Next project" }).click();
  await expect(project).toHaveAccessibleName("ROS2 Robotic Bartender");
  await page.keyboard.press("Escape");
  await page.locator(".gallery-photo").first().click();
  await page.keyboard.press("ArrowRight");
  await expect(
    page.getByRole("dialog").locator(".lightbox-caption"),
  ).toContainText("2 / 4");
  await page.keyboard.press("Escape");
  await page.getByRole("button", { name: "Developer Mode" }).click();
  const editor = page.getByRole("dialog");
  await expect(
    editor.getByRole("button", { name: "Save changes", exact: true }),
  ).toBeEnabled();
  await editor.getByLabel("Name", { exact: true }).fill("Engine draft review");
  await editor.getByRole("button", { name: "Preview public view" }).click();
  await expect(
    page.getByRole("heading", { name: "Engine draft review." }),
  ).toBeVisible();
  await page.getByRole("button", { name: "Return to editing" }).click();
  await editor
    .getByRole("button", { name: "Discard changes", exact: true })
    .click();
  await editor
    .getByRole("button", { name: "Discard unsaved changes", exact: true })
    .click();
  await expect(editor.getByLabel("Name", { exact: true })).toHaveValue(
    "Kevin Yi",
  );
  await editor
    .getByRole("button", { name: "Exit Developer Mode", exact: true })
    .click();
  expect(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= innerWidth + 1,
    ),
  ).toBe(true);
});

test("native sample audio/video playback stops on modal close", async ({
  page,
}) => {
  await page.goto("/");
  await page
    .getByRole("button", { name: /Selected Performances Piano Portfolio/ })
    .click();
  const dialog = page.getByRole("dialog");
  const media = await dialog.locator("audio, video").elementHandles();
  expect(media).toHaveLength(2);
  for (const player of media) {
    await player.evaluate(async (element) => {
      const mediaElement = element as HTMLMediaElement;
      mediaElement.muted = true;
      await mediaElement.play();
    });
    expect(
      await player.evaluate((element) => (element as HTMLMediaElement).paused),
    ).toBe(false);
  }
  await page.keyboard.press("Escape");
  await expect(dialog).toHaveCount(0);
  for (const player of media)
    await expect
      .poll(() =>
        player.evaluate((element) => (element as HTMLMediaElement).paused),
      )
      .toBe(true);
});
