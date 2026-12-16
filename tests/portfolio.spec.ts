import { test, expect } from '@playwright/test';

test('all six navigation links scroll to a visible section without leaving the page', async ({ page }) => {
  const errors: string[] = [];
  page.on('pageerror', error => errors.push(error.message));
  await page.goto('/');
  await expect(page.getByRole('heading', { name: 'Kevin Yi', exact: true })).toBeVisible();
  const navigation = page.getByRole('navigation');
  const names = ['Summary', 'Work History', 'University Projects', 'Coursework', 'Fun Facts', 'Contact'];
  for (const name of names) {
    const link = navigation.getByRole('link', { name, exact: true });
    await link.click();
    const href = await link.getAttribute('href');
    expect(href).toMatch(/^#/);
    const section = page.locator(href!);
    await expect(section).toBeInViewport();
    expect(new URL(page.url()).pathname).toBe('/');
  }
  expect(errors).toEqual([]);
});

for (const width of [1920, 1440, 1280, 768, 390]) {
  test(`page and navigation fit a ${width}px viewport`, async ({ page }) => {
    await page.setViewportSize({ width, height: 1000 });
    await page.goto('/');
    await expect(page.getByRole('heading', { name: 'Kevin Yi', exact: true })).toBeVisible();
    await page.evaluate(() => document.fonts.ready);
    const overflow = await page.evaluate(() => ({ viewport: innerWidth, document: document.documentElement.scrollWidth }));
    expect(overflow.document).toBeLessThanOrEqual(overflow.viewport + 1);
    await page.screenshot({ path: `test-results/home-${width}.png`, fullPage: true });
    const missingImages = await page.locator('img').evaluateAll(images => images.filter(image => image.complete && image.naturalWidth === 0).map(image => image.src));
    expect(missingImages).toEqual([]);
  });
}
