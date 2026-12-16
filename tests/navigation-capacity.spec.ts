import { test, expect } from "@playwright/test";
import { readFile } from "node:fs/promises";

test("additional custom sections use a fitted, scrollable menu without horizontal overflow", async ({
  page,
}) => {
  const data = JSON.parse(await readFile("src/content/portfolio.json", "utf8"));
  data.copy = {};
  data.textStyles = [];
  data.customSections = [
    "Skills",
    "Research Methods",
    "Technical Certificates",
    "Professional Development",
    "Community Engineering",
    "Design Explorations",
  ].map((title, index) => ({
    id: `capacity-${index}`,
    title,
    description: "",
    entries: [],
  }));
  await page.route("**/src/content/portfolio.json*", (route) =>
    route.fulfill({
      contentType: "application/javascript",
      body: `export default ${JSON.stringify(data)}`,
    }),
  );
  await page.goto("/");
  await page.evaluate(() => document.fonts.ready);
  const navigation = page.getByRole("navigation", { name: "Main navigation" });
  for (const [width, height] of [
    [1440, 1000],
    [851, 1000],
    [390, 480],
  ]) {
    await page.setViewportSize({ width, height });
    const toggle = page.getByRole("button", {
      name: "Open navigation",
      exact: true,
    });
    await expect(toggle).toBeVisible();
    expect(
      await page.evaluate(() => document.documentElement.scrollWidth),
    ).toBeLessThanOrEqual(width + 1);
    await toggle.click();
    await expect(navigation.getByRole("link")).toHaveCount(12);
    const box = await navigation.boundingBox();
    expect(box!.y + box!.height).toBeLessThanOrEqual(height + 1);
    if (height === 480) {
      expect(
        await navigation.evaluate(
          (element) => element.scrollHeight > element.clientHeight,
        ),
      ).toBe(true);
      await navigation
        .getByRole("link", { name: "Contact", exact: true })
        .focus();
      await page.keyboard.press("Enter");
      await expect(page.locator("#contact")).toBeInViewport();
    } else {
      await navigation
        .getByRole("link", { name: "Design Explorations", exact: true })
        .click();
      await expect(page.locator("#custom-section-capacity-5")).toBeInViewport();
    }
    await expect(navigation).not.toBeVisible();
  }
  await page
    .getByRole("button", { name: "Open navigation", exact: true })
    .click();
  await page.keyboard.press("Escape");
  await expect(
    page.getByRole("button", { name: "Open navigation", exact: true }),
  ).toBeFocused();
});

test("the seven default destinations retain the desktop row through the existing breakpoint", async ({
  page,
}) => {
  const data = JSON.parse(await readFile("src/content/portfolio.json", "utf8"));
  data.copy = {};
  data.textStyles = [];
  delete data.customSections;
  await page.route("**/src/content/portfolio.json*", (route) =>
    route.fulfill({
      contentType: "application/javascript",
      body: `export default ${JSON.stringify(data)}`,
    }),
  );
  await page.goto("/");
  await page.evaluate(() => document.fonts.ready);
  for (const width of [1440, 1100, 851]) {
    await page.setViewportSize({ width, height: 1000 });
    await expect(
      page.getByRole("navigation", { name: "Main navigation" }),
    ).toBeVisible();
    await expect(
      page.getByRole("button", { name: "Open navigation", exact: true }),
    ).not.toBeVisible();
    expect(
      await page.evaluate(() => document.documentElement.scrollWidth),
    ).toBeLessThanOrEqual(width + 1);
  }
  await page.setViewportSize({ width: 850, height: 1000 });
  await expect(
    page.getByRole("button", { name: "Open navigation", exact: true }),
  ).toBeVisible();
});

test("fresh section-fragment URLs scroll and activate after the application mounts", async ({
  page,
}) => {
  for (const target of [
    "work-history",
    "coursework",
    "custom-section-skills",
    "contact",
  ]) {
    // A blank document forces a new page load instead of same-document hash navigation.
    await page.goto("about:blank");
    await page.goto(`/#${target}`);
    await expect(page.locator(`#${target}`)).toBeInViewport();
    await expect(
      page.locator(`#primary-navigation a[href="#${target}"]`),
    ).toHaveAttribute("aria-current", "location");
    expect(await page.evaluate(() => scrollY)).toBeGreaterThan(0);
  }
});
