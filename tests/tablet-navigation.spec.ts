import { test, expect } from "@playwright/test";

test("768px tablet menu keeps all seven destinations legible and closes after scrolling", async ({
  page,
}) => {
  await page.setViewportSize({ width: 768, height: 1000 });
  await page.goto("/");
  const navigation = page.getByRole("navigation", { name: "Main navigation" });
  const destinations = [
    "Work History",
    "University Projects",
    "Coursework",
    "Fun Facts",
    "Skills",
    "Contact",
    "Summary",
  ];
  for (const name of destinations) {
    await page.getByRole("button", { name: "Open navigation" }).click();
    await expect(navigation).toBeVisible();
    const link = navigation.getByRole("link", { name, exact: true });
    expect(
      await link.evaluate((element) =>
        parseFloat(getComputedStyle(element).fontSize),
      ),
    ).toBeGreaterThanOrEqual(12);
    const target = await link.getAttribute("href");
    await link.click();
    await expect(navigation).not.toBeVisible();
    await expect(page.locator(target!)).toBeInViewport();
    await expect(
      page.locator(`#primary-navigation a[href="${target}"]`),
    ).toHaveAttribute("aria-current", "location");
  }
  expect(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= innerWidth + 1,
    ),
  ).toBe(true);
  await page.screenshot({ path: "test-results/home-768-first.png" });
  await page.getByRole("button", { name: "Open navigation" }).click();
  await page.screenshot({ path: "test-results/home-768-menu.png" });
});
