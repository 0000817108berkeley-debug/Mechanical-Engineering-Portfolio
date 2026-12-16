import { test, expect } from "@playwright/test";
import { readFile } from "node:fs/promises";

test("all seven navigation links scroll to a visible section without leaving the page", async ({
  page,
}) => {
  const errors: string[] = [];
  page.on("pageerror", (error) => errors.push(error.message));
  await page.goto("/");
  await expect(page.getByRole("heading", { name: /^Kevin Yi/ })).toBeVisible();
  const navigation = page.getByRole("navigation");
  const names = [
    "Summary",
    "Work History",
    "University Projects",
    "Coursework",
    "Fun Facts",
    "Skills",
    "Contact",
  ];
  for (const name of names) {
    const link = navigation.getByRole("link", { name, exact: true });
    await link.click();
    const href = await link.getAttribute("href");
    expect(href).toMatch(/^#/);
    const section = page.locator(href!);
    await expect(section).toBeInViewport();
    await expect(link).toHaveAttribute("aria-current", "location");
    expect(new URL(page.url()).pathname).toBe("/");
  }
  expect(errors).toEqual([]);
});

for (const width of [1920, 1440, 1280, 768, 390]) {
  test(`page and navigation fit a ${width}px viewport`, async ({ page }) => {
    await page.setViewportSize({ width, height: 1000 });
    await page.goto("/");
    await expect(
      page.getByRole("heading", { name: /^Kevin Yi/ }),
    ).toBeVisible();
    await page.evaluate(() => document.fonts.ready);
    const overflow = await page.evaluate(() => ({
      viewport: innerWidth,
      document: document.documentElement.scrollWidth,
    }));
    expect(overflow.document).toBeLessThanOrEqual(overflow.viewport + 1);
    for (const image of await page.locator("img").all()) {
      await image.scrollIntoViewIfNeeded();
      await expect
        .poll(() =>
          image.evaluate(
            (element) => element.complete && element.naturalWidth > 0,
          ),
        )
        .toBe(true);
    }
    await page.evaluate(() => scrollTo(0, 0));
    if (width === 1440)
      await page.screenshot({ path: "test-results/home-1440-first.png" });
    await page.screenshot({
      path: `test-results/home-${width}.png`,
      fullPage: true,
    });
    const missingImages = await page
      .locator("img")
      .evaluateAll((images) =>
        images
          .filter((image) => image.complete && image.naturalWidth === 0)
          .map((image) => image.src),
      );
    expect(missingImages).toEqual([]);
  });
}

test("resume PDF renders, zooms, downloads, traps focus, and restores its trigger", async ({
  page,
}) => {
  const samplePdf = await readFile("public/assets/resume/sample-resume.pdf");
  const saved = JSON.parse(
    await readFile("src/content/portfolio.json", "utf8"),
  );
  let fixtureRequested = false;
  // Exercise a known document without depending on or replacing the user's PDF.
  await page.route(
    (url) => /\.pdf$/i.test(url.pathname),
    async (route) => {
      const source = await page
        .locator(".resume-preview")
        .getAttribute("data-resume-source");
      if (
        source &&
        route.request().url() === new URL(source, page.url()).href
      ) {
        fixtureRequested = true;
        await route.fulfill({
          contentType: "application/pdf",
          body: samplePdf,
        });
      } else {
        await route.continue();
      }
    },
  );
  await page.goto("/");
  const trigger = page.getByRole("button", {
    name: "Open resume",
    exact: true,
  });
  await trigger.click();
  const modal = page.getByRole("dialog");
  await expect(modal).toHaveAccessibleName(saved.profile.resume.title);
  await expect(modal.locator(".pdf-page > canvas")).toBeVisible();
  await expect
    .poll(() =>
      modal.locator(".pdf-page > canvas").evaluate((canvas) => canvas.width),
    )
    .toBeGreaterThan(300);
  await expect(modal.locator(".pdf-text-layer")).toContainText("KEVIN YI");
  expect(fixtureRequested).toBe(true);
  const documentRegion = modal.locator(".document-scroll");
  await documentRegion.focus();
  await page.keyboard.press("PageDown");
  await expect
    .poll(() => documentRegion.evaluate((element) => element.scrollTop))
    .toBeGreaterThan(0);
  await modal.getByRole("button", { name: "Zoom in", exact: true }).click();
  await expect(modal.locator(".zoom-value")).toHaveText("125%");
  await modal.getByRole("button", { name: "Zoom out", exact: true }).click();
  await expect(modal.locator(".zoom-value")).toHaveText("100%");
  const downloadPromise = page.waitForEvent("download");
  await modal.getByRole("link", { name: "Download", exact: true }).click();
  expect((await downloadPromise).suggestedFilename()).toMatch(/\.pdf$/);
  await page.keyboard.press("Tab");
  expect(
    await page.evaluate(
      () => document.activeElement?.closest("dialog") !== null,
    ),
  ).toBe(true);
  await page.keyboard.press("Escape");
  await expect(modal).toHaveCount(0);
  await expect(trigger).toBeFocused();
  expect(await page.evaluate(() => document.body.style.overflow)).not.toBe(
    "hidden",
  );
});

for (const width of [1440, 390]) {
  test(`landscape presentation pages, selectable text, and toolbar work at ${width}px`, async ({
    page,
  }) => {
    await page.setViewportSize({ width, height: 844 });
    await page.goto("/");
    await page.getByRole("button", { name: /^ME 132 / }).click();
    await page
      .getByRole("dialog")
      .getByRole("button", { name: /Sample presentation/ })
      .click();
    const modal = page.locator("dialog[open]").last();
    await expect(modal.locator(".pdf-page")).toHaveCount(3);
    await expect
      .poll(() => modal.locator(".pdf-text-layer").first().textContent())
      .toMatch(/SAMPLE/);
    const box = await modal.locator(".pdf-page").first().boundingBox();
    expect(box!.width / box!.height).toBeCloseTo(16 / 9, 1);
    await modal.getByRole("button", { name: "Next document page" }).click();
    await expect(
      modal.getByLabel("Document page", { exact: true }),
    ).toHaveValue("2");
    await modal.getByLabel("Document page", { exact: true }).selectOption("3");
    await expect(
      modal.getByLabel("Document page", { exact: true }),
    ).toHaveValue("3");
    await modal.getByRole("button", { name: "Previous document page" }).click();
    await expect(
      modal.getByLabel("Document page", { exact: true }),
    ).toHaveValue("2");
    await modal.getByRole("button", { name: "Zoom in", exact: true }).click();
    await expect(modal.locator(".zoom-value")).toHaveText("125%");
    await modal.getByRole("button", { name: "Fit document to width" }).click();
    await expect(modal.locator(".zoom-value")).toHaveText("100%");
    const toolbar = await modal
      .locator(".document-toolbar")
      .evaluate((element) => ({
        client: element.clientWidth,
        scroll: element.scrollWidth,
      }));
    expect(toolbar.scroll).toBeLessThanOrEqual(toolbar.client + 1);
    await expect(
      modal.getByRole("link", { name: "Original file" }),
    ).toHaveAttribute("href", /\.pptx$/);
    await page.screenshot({ path: `test-results/presentation-${width}.png` });
  });
}

test("course PDF and image previews close back to the same course and scroll position", async ({
  page,
}) => {
  await page.goto("/");
  await page.getByRole("button", { name: /^ME 132 / }).click();
  const course = page.locator("dialog[open]").first();
  await expect(course).toHaveAccessibleName(/ME 132/);
  const resource = course.locator(".resource-row").first();
  await resource.scrollIntoViewIfNeeded();
  const scrollBefore = await course
    .locator(".modal__body")
    .evaluate((element) => element.scrollTop);
  await resource.click();
  await expect(page.locator("dialog[open]")).toHaveCount(2);
  await expect(
    page.locator("dialog[open]").last().locator(".pdf-page > canvas"),
  ).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(page.locator("dialog[open]")).toHaveCount(1);
  expect(
    await course
      .locator(".modal__body")
      .evaluate((element) => element.scrollTop),
  ).toBe(scrollBefore);
  await expect(resource).toBeFocused();
  await course
    .getByRole("button", { name: /Sample handwritten notes/ })
    .click();
  const imageModal = page.locator("dialog[open]").last();
  await expect(imageModal.locator(".document-image")).toBeVisible();
  await imageModal
    .getByRole("button", { name: "Zoom in", exact: true })
    .click();
  await expect(imageModal.locator(".zoom-value")).toHaveText("125%");
  await page.keyboard.press("Escape");
  await page.keyboard.press("Escape");
  await expect(page.locator("dialog[open]")).toHaveCount(0);
});

test("project previous/next and return-to-top work and closing preserves the page", async ({
  page,
}) => {
  await page.goto("/");
  const tile = page
    .getByRole("button", { name: /Spherical Wrist Robot/ })
    .first();
  await tile.scrollIntoViewIfNeeded();
  const scrollBefore = await page.evaluate(() => scrollY);
  await tile.click();
  const dialog = page.getByRole("dialog");
  await expect(dialog).toHaveAccessibleName("Spherical Wrist Robot");
  await dialog
    .getByRole("button", { name: "Return to top", exact: true })
    .click();
  await expect
    .poll(() =>
      dialog.locator(".modal__body").evaluate((element) => element.scrollTop),
    )
    .toBe(0);
  await dialog.getByRole("button", { name: "Next project" }).click();
  await expect(dialog).toHaveAccessibleName("ROS2 Robotic Bartender");
  await dialog.getByRole("button", { name: "Previous project" }).click();
  await expect(dialog).toHaveAccessibleName("Spherical Wrist Robot");
  await page.keyboard.press("Escape");
  await expect(dialog).toHaveCount(0);
  expect(await page.evaluate(() => scrollY)).toBe(scrollBefore);
  await expect(tile).toBeFocused();
});

test("portrait and photo galleries open full images and support keyboard navigation", async ({
  page,
}) => {
  await page.goto("/");
  await page
    .getByRole("button", { name: "Expand profile placeholder photograph" })
    .click();
  await expect(
    page.getByRole("dialog").locator(".lightbox-stage img"),
  ).toBeVisible();
  await page.keyboard.press("Escape");
  await page.locator(".gallery-photo").first().click();
  const dialog = page.getByRole("dialog");
  await expect(dialog.locator(".lightbox-caption")).toContainText("1 / 4");
  const firstAlt = await dialog
    .locator(".lightbox-stage img")
    .getAttribute("alt");
  await page.keyboard.press("ArrowRight");
  await expect(dialog.locator(".lightbox-caption")).toContainText("2 / 4");
  expect(
    await dialog.locator(".lightbox-stage img").getAttribute("alt"),
  ).not.toBe(firstAlt);
  // Sample photographs share the requested gray icon while their identity and
  // caption still follow keyboard navigation.
  const image = dialog.locator(".lightbox-stage img");
  if (await image.getAttribute("data-empty-image"))
    await expect(image).toHaveAttribute(
      "src",
      /assets\/system\/image-unavailable\.svg$/,
    );
  await page.keyboard.press("ArrowLeft");
  await expect(dialog.locator(".lightbox-caption")).toContainText("1 / 4");
  await expect(image).toHaveAttribute("alt", firstAlt!);
  await dialog.getByRole("button", { name: "Next photograph" }).click();
  await expect(dialog.locator(".lightbox-caption")).toContainText("2 / 4");
  await page.keyboard.press("Escape");
  await expect(dialog).toHaveCount(0);
});

test("external links require a preview and open an isolated new tab", async ({
  page,
  context,
}) => {
  await context.route("https://www.linkedin.com/**", (route) =>
    route.fulfill({ body: "<title>External link test</title>" }),
  );
  await page.goto("/");
  await page.getByRole("button", { name: "View LinkedIn link" }).click();
  const dialog = page.getByRole("dialog");
  await expect(dialog).toHaveAccessibleName("Visit LinkedIn");
  const link = dialog.getByRole("link", { name: "Open LinkedIn" });
  await expect(link).toHaveAttribute("rel", "noopener noreferrer");
  const popupPromise = page.waitForEvent("popup");
  await link.click();
  const popup = await popupPromise;
  await expect(popup).toHaveURL("https://www.linkedin.com/");
  await expect(dialog).toHaveCount(0);
  await popup.close();
});

test("work and veterans supporting material opens in nested document viewers", async ({
  page,
}) => {
  await page.goto("/");
  await page
    .getByRole("button", { name: "Supporting materials", exact: true })
    .first()
    .click();
  await expect(page.getByRole("dialog")).toHaveAccessibleName(
    "Amazon — Project Kuiper",
  );
  await page
    .getByRole("button", { name: /Sample supporting document/ })
    .click();
  await expect(page.locator("dialog[open]")).toHaveCount(2);
  await expect(
    page.locator("dialog[open]").last().locator(".pdf-page > canvas"),
  ).toBeVisible();
  await page.keyboard.press("Escape");
  await page.keyboard.press("Escape");
  await page
    .getByRole("button", {
      name: /Eagle Scout Service Project Veterans History Project/,
    })
    .click();
  await expect(page.getByRole("dialog")).toHaveAccessibleName(
    "Veterans History Project",
  );
  await page.getByRole("button", { name: /Sample archive document/ }).click();
  await expect(page.locator("dialog[open]")).toHaveCount(2);
  await expect(
    page.locator("dialog[open]").last().locator(".pdf-page > canvas"),
  ).toBeVisible();
});

test("piano audio and video play and stop when the modal closes", async ({
  page,
}) => {
  await page.goto("/");
  await page
    .getByRole("button", { name: /Selected Performances Piano Portfolio/ })
    .click();
  const dialog = page.getByRole("dialog");
  const audio = await dialog.locator("audio").elementHandle();
  const video = await dialog.locator("video").elementHandle();
  await audio!.evaluate(async (element) => {
    element.muted = true;
    await element.play();
  });
  await video!.evaluate(async (element) => {
    element.muted = true;
    await element.play();
  });
  expect(await audio!.evaluate((element) => element.paused)).toBe(false);
  expect(await video!.evaluate((element) => element.paused)).toBe(false);
  await page.keyboard.press("Escape");
  await expect(dialog).toHaveCount(0);
  await expect
    .poll(() => audio!.evaluate((element) => element.paused))
    .toBe(true);
  await expect
    .poll(() => video!.evaluate((element) => element.paused))
    .toBe(true);
});

test("mobile menu, project modal, and document viewer fit the screen", async ({
  page,
}) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("/");
  const toggle = page.getByRole("button", { name: "Open navigation" });
  await toggle.click();
  await page
    .getByRole("navigation", { name: "Main navigation" })
    .getByRole("link", { name: "University Projects" })
    .click();
  await expect(toggle).toHaveAttribute("aria-expanded", "false");
  await page.getByRole("button", { name: /Spherical Wrist Robot/ }).click();
  const dialog = page.getByRole("dialog");
  const box = await dialog.boundingBox();
  expect(box!.x).toBeGreaterThanOrEqual(0);
  expect(box!.width + box!.x).toBeLessThanOrEqual(390);
  await expect(
    dialog.getByRole("button", { name: "Close dialog" }),
  ).toBeInViewport();
  await page.screenshot({ path: "test-results/project-mobile.png" });
  await page.keyboard.press("Escape");
  await page.getByRole("button", { name: "Open navigation" }).click();
  await page
    .getByRole("navigation", { name: "Main navigation" })
    .getByRole("link", { name: "Summary", exact: true })
    .click();
  await page.getByRole("button", { name: "Open resume" }).click();
  await expect(
    page.getByRole("dialog").locator(".pdf-page > canvas"),
  ).toBeVisible();
  await expect(
    page.getByRole("dialog").getByRole("button", { name: "Close dialog" }),
  ).toBeInViewport();
  await page.screenshot({ path: "test-results/document-mobile.png" });
});

test("editor previews and discards text, visibility, and ordering without saving", async ({
  page,
}) => {
  const saved = JSON.parse(
    await readFile("src/content/portfolio.json", "utf8"),
  );
  const selectedResume = /\.pdf(?:[?#]|$)/i.test(saved.profile.resumePreview)
    ? saved.profile.resumePreview
    : saved.profile.resume.src;
  const hasPersonalResume =
    !saved.profile.resume.hidden &&
    (!saved.profile.resume.sample ||
      /^(?:\.\/|\/)?assets\/uploads\//.test(selectedResume));
  await page.goto("/");
  await page.getByRole("button", { name: "Developer Mode" }).click();
  const editor = page.getByRole("dialog");
  await expect(
    editor.getByRole("button", { name: "Save changes", exact: true }),
  ).toBeEnabled();
  await editor.getByLabel("Name", { exact: true }).fill("Draft review only");
  await editor.getByRole("button", { name: "Preview public view" }).click();
  await expect(
    page.getByRole("heading", { name: "Draft review only." }),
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
    .getByRole("navigation", { name: "Editable sections" })
    .getByRole("button", { name: "University Projects", exact: true })
    .click();
  await editor.locator(".editor-entry > summary").first().click();
  await editor
    .getByRole("button", {
      name: "Move Spherical Wrist Robot down",
      exact: true,
    })
    .click();
  await expect(editor.locator(".editor-entry > summary").first()).toContainText(
    "ROS2 Robotic Bartender",
  );
  await editor
    .getByRole("button", { name: "Discard changes", exact: true })
    .click();
  await editor
    .getByRole("button", { name: "Discard unsaved changes", exact: true })
    .click();
  await expect(editor.locator(".editor-entry > summary").first()).toContainText(
    "Spherical Wrist Robot",
  );
  await editor
    .getByRole("navigation", { name: "Editable sections" })
    .getByRole("button", { name: "Publishing settings", exact: true })
    .click();
  await editor
    .getByLabel("Show placeholder content", { exact: true })
    .uncheck();
  await editor.getByRole("button", { name: "Preview public view" }).click();
  await expect(page.locator(".project-tile")).toHaveCount(3);
  await expect(
    page.getByRole("button", { name: "Open resume", exact: true }),
  ).toHaveCount(hasPersonalResume ? 1 : 0);
  if (hasPersonalResume)
    await expect(page.locator(".resume-preview")).toHaveAttribute(
      "data-resume-source",
      selectedResume,
    );
  await expect(page.locator(".gallery-photo")).toHaveCount(0);
  await page.getByRole("button", { name: "Return to editing" }).click();
  await editor
    .getByRole("button", { name: "Discard changes", exact: true })
    .click();
  await editor
    .getByRole("button", { name: "Discard unsaved changes", exact: true })
    .click();
  await editor
    .getByRole("button", { name: "Exit Developer Mode", exact: true })
    .click();
  await expect(editor).toHaveCount(0);
  await expect(page.getByRole("heading", { name: /^Kevin Yi/ })).toHaveCount(1);
});

test("editor export includes assets and raw JSON imports remain an unsaved draft", async ({
  page,
}) => {
  const saved = await readFile("src/content/portfolio.json", "utf8");
  await page.goto("/");
  await page.getByRole("button", { name: "Developer Mode" }).click();
  const editor = page.getByRole("dialog");
  await expect(
    editor.getByRole("button", { name: "Export portfolio data" }),
  ).toBeEnabled();
  const downloadPromise = page.waitForEvent("download");
  await editor.getByRole("button", { name: "Export portfolio data" }).click();
  const downloadPath = await (await downloadPromise).path();
  const archive = JSON.parse(await readFile(downloadPath!, "utf8"));
  expect(archive.format).toBe("kevin-yi-portfolio");
  expect(archive.data.profile.name).toBe("Kevin Yi");
  expect(Object.keys(archive.assets)).toContain(
    "assets/resume/sample-resume.pdf",
  );
  expect(Object.keys(archive.assets).length).toBeGreaterThan(20);
  const draft = JSON.parse(saved);
  draft.profile.name = "Imported draft only";
  await editor
    .locator('input[type=file][accept=".json,application/json"]')
    .setInputFiles({
      name: "portfolio.json",
      mimeType: "application/json",
      buffer: Buffer.from(JSON.stringify(draft)),
    });
  await expect(editor.getByLabel("Name", { exact: true })).toHaveValue(
    "Imported draft only",
  );
  await editor
    .getByRole("button", { name: "Discard changes", exact: true })
    .click();
  await editor
    .getByRole("button", { name: "Discard unsaved changes", exact: true })
    .click();
  await expect(editor.getByLabel("Name", { exact: true })).toHaveValue(
    "Kevin Yi",
  );
  expect(await readFile("src/content/portfolio.json", "utf8")).toBe(saved);
});

test("contact details copy to clipboard and retain mail/telephone links", async ({
  page,
  context,
}) => {
  await context.grantPermissions(["clipboard-read", "clipboard-write"]);
  await page.goto("/");
  await page.getByRole("button", { name: "Copy email", exact: true }).click();
  expect(await page.evaluate(() => navigator.clipboard.readText())).toBe(
    "kevin.yi@example.com",
  );
  await page
    .getByRole("button", { name: "Copy phone number", exact: true })
    .click();
  expect(await page.evaluate(() => navigator.clipboard.readText())).toBe(
    "+1 (555) 010-2027",
  );
  await expect(page.locator('#contact a[href^="mailto:"]')).toHaveAttribute(
    "href",
    "mailto:kevin.yi@example.com",
  );
  await expect(page.locator('#contact a[href^="tel:"]')).toHaveAttribute(
    "href",
    "tel:+15550102027",
  );
});

test("an unavailable PDF shows a download fallback and remains dismissible", async ({
  page,
}) => {
  let failedResume = false;
  await page.route(
    (url) => /\.pdf$/i.test(url.pathname),
    async (route) => {
      const source = await page
        .locator(".resume-preview")
        .getAttribute("data-resume-source");
      if (
        source &&
        route.request().url() === new URL(source, page.url()).href
      ) {
        failedResume = true;
        await route.fulfill({ status: 404, body: "Unavailable document" });
      } else {
        await route.continue();
      }
    },
  );
  await page.goto("/");
  await page.getByRole("button", { name: "Open resume" }).click();
  const modal = page.getByRole("dialog");
  await expect(
    modal.getByText(/This document could not be displayed/),
  ).toBeVisible();
  expect(failedResume).toBe(true);
  await expect(
    modal.getByRole("link", { name: "Download", exact: true }),
  ).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(modal).toHaveCount(0);
});
