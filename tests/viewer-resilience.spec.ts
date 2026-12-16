import { test, expect } from "@playwright/test";

/** A small valid PDF fixture generated in memory: no file writes or portfolio mutation. */
function mixedPagesPdf(count = 20) {
  const objects: string[] = [];
  const pages = Array.from({ length: count }, (_, index) => 4 + index * 2);
  objects.push("<< /Type /Catalog /Pages 2 0 R >>");
  objects.push(
    `<< /Type /Pages /Count ${count} /Kids [${pages.map((id) => `${id} 0 R`).join(" ")}] >>`,
  );
  objects.push("<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>");
  for (let index = 0; index < count; index++) {
    const landscape = index % 2 === 1;
    const width = landscape ? 960 : 612;
    const height = landscape ? 540 : 792;
    const stream = `BT /F1 24 Tf 40 ${height - 60} Td (Synthetic test page ${index + 1}) Tj ET`;
    objects.push(
      `<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${width} ${height}] /Resources << /Font << /F1 3 0 R >> >> /Contents ${pages[index] + 1} 0 R >>`,
    );
    objects.push(
      `<< /Length ${stream.length} >>\nstream\n${stream}\nendstream`,
    );
  }
  let source = "%PDF-1.4\n";
  const offsets = [0];
  objects.forEach((object, index) => {
    offsets.push(source.length);
    source += `${index + 1} 0 obj\n${object}\nendobj\n`;
  });
  const start = source.length;
  source += `xref\n0 ${objects.length + 1}\n0000000000 65535 f \n${offsets
    .slice(1)
    .map((offset) => `${String(offset).padStart(10, "0")} 00000 n \n`)
    .join(
      "",
    )}trailer\n<< /Size ${objects.length + 1} /Root 1 0 R >>\nstartxref\n${start}\n%%EOF`;
  return Buffer.from(source, "ascii");
}

test("long mixed-orientation PDF jumps remain visible and release distant canvases", async ({
  page,
}) => {
  await page.route("**/assets/coursework/sample-notes.pdf", (route) =>
    route.fulfill({ contentType: "application/pdf", body: mixedPagesPdf() }),
  );
  await page.goto("/");
  await page.getByRole("button", { name: /^ME 132 / }).click();
  await page.getByRole("dialog").locator(".resource-row").first().click();
  const modal = page.locator("dialog[open]").last();
  const pagePicker = modal.getByLabel("Document page", { exact: true });
  await expect(pagePicker.locator("option")).toHaveCount(20);
  for (const number of [20, 10, 1]) {
    await pagePicker.selectOption(String(number));
    await expect(pagePicker).toHaveValue(String(number));
    const selected = modal.locator(`[data-page-number="${number}"]`);
    await expect(selected).toBeInViewport();
    await expect(selected.locator(".pdf-text-layer")).toContainText(
      `Synthetic test page ${number}`,
    );
    const box = await selected.boundingBox();
    expect(box!.width / box!.height).toBeCloseTo(
      number % 2 === 0 ? 16 / 9 : 612 / 792,
      1,
    );
    await expect
      .poll(() =>
        modal
          .locator(".pdf-page > canvas")
          .evaluateAll(
            (canvases) =>
              canvases.filter(
                (canvas) => (canvas as HTMLCanvasElement).width > 1,
              ).length,
          ),
      )
      .toBeLessThan(7);
  }
  await modal.getByRole("button", { name: "Zoom in", exact: true }).click();
  await expect(
    modal.locator('[data-page-number="1"] .pdf-text-layer'),
  ).toContainText("Synthetic test page 1");
  await modal.getByRole("button", { name: "Fit document to width" }).click();
  await expect(modal.locator(".zoom-value")).toHaveText("100%");
});

test("320 CSS-pixel reflow and nested-dialog keyboard focus stay within the active viewer", async ({
  browser,
}) => {
  // 320 CSS pixels at DPR 2 also exercises a narrow effective viewport under browser zoom.
  const context = await browser.newContext({
    viewport: { width: 320, height: 500 },
    deviceScaleFactor: 2,
    reducedMotion: "reduce",
  });
  const page = await context.newPage();
  try {
    await page.goto(process.env.PORTFOLIO_TEST_URL || "http://127.0.0.1:5173/");
    expect(
      await page.evaluate(
        () => document.documentElement.scrollWidth <= innerWidth + 1,
      ),
    ).toBe(true);
    await page.getByRole("button", { name: "Open navigation" }).click();
    await page
      .getByRole("navigation", { name: "Main navigation" })
      .getByRole("link", { name: "Coursework", exact: true })
      .click();
    await page.getByRole("button", { name: /^ME 132 / }).click();
    await page
      .getByRole("dialog")
      .getByRole("button", { name: /Sample presentation/ })
      .click();
    const modal = page.locator("dialog[open]").last();
    await expect(modal.locator(".pdf-page")).toHaveCount(3);
    const box = await modal.boundingBox();
    expect(box!.x + box!.width).toBeLessThanOrEqual(320);
    const toolbar = await modal
      .locator(".document-toolbar")
      .evaluate((element) => ({
        width: element.clientWidth,
        total: element.scrollWidth,
      }));
    expect(toolbar.total).toBeLessThanOrEqual(toolbar.width + 1);
    await modal.getByRole("button", { name: "Close dialog" }).focus();
    let documentFocusChecks = 0;
    for (const key of [
      ...Array(12).fill("Tab"),
      ...Array(12).fill("Shift+Tab"),
    ]) {
      await page.keyboard.press(key);
      const focusState = await page.evaluate(() => ({
        within:
          document.activeElement?.closest("dialog") ===
          [...document.querySelectorAll("dialog[open]")].at(-1),
        active: document.activeElement?.outerHTML.slice(0, 220),
        documentFocused: document.hasFocus(),
      }));
      // Native dialogs keep the page inert while still allowing Tab into browser chrome.
      if (focusState.documentFocused) {
        documentFocusChecks++;
        expect(focusState.within, `${key}: ${JSON.stringify(focusState)}`).toBe(
          true,
        );
      }
    }
    expect(documentFocusChecks).toBeGreaterThan(18);
    await modal.getByRole("button", { name: "Close dialog" }).focus();
    await page.screenshot({ path: "test-results/zoom-reflow-320.png" });
    await page.keyboard.press("Escape");
    await expect(page.locator("dialog[open]")).toHaveCount(1);
  } finally {
    await context.close();
  }
});
