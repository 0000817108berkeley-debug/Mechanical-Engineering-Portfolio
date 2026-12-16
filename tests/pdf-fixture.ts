import { expect, type APIRequestContext, type Page } from "@playwright/test";

// Original synthetic JPX image PDF: red/green/blue/yellow quadrants, no personal content.
// Embedded here so tests need neither Python nor a mutable fixture file.
const jpxPdf = Buffer.from(
  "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",
  "base64",
);

export async function verifyPdfAssetRoutes(request: APIRequestContext) {
  for (const reference of [
    "cmaps/UniJIS-UTF16-H.bcmap",
    "standard_fonts/FoxitSymbol.pfb",
    "wasm/openjpeg.wasm",
    "wasm/openjpeg_nowasm_fallback.js",
    "wasm/jbig2.wasm",
    "wasm/qcms_bg.wasm",
    "iccs/CGATS001Compat-v2-micro.icc",
  ]) {
    const response = await request.get(`./assets/pdfjs/${reference}`);
    expect(response.status(), reference).toBe(200);
    expect((await response.body()).length, reference).toBeGreaterThan(100);
    if (reference.endsWith(".wasm"))
      expect(response.headers()["content-type"]).toContain("application/wasm");
  }
  for (const reference of [
    "wasm/quickjs-eval.wasm",
    "wasm/not-a-package-file.wasm",
    "package.json",
  ])
    expect((await request.get(`./assets/pdfjs/${reference}`)).status()).toBe(
      404,
    );
}

export async function verifyJpxRendering(page: Page) {
  const resources: string[] = [];
  const failures: string[] = [];
  page.on("response", (response) => {
    if (response.url().includes("/assets/pdfjs/")) {
      resources.push(response.url());
      if (response.status() !== 200) failures.push(response.url());
    }
  });
  // Replace only the resume selected by the live page, including a custom PDF
  // preview. The same helper works against development and a prefixed build.
  const replacedUrls: string[] = [];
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
        replacedUrls.push(route.request().url());
        await route.fulfill({ contentType: "application/pdf", body: jpxPdf });
      } else {
        await route.continue();
      }
    },
  );
  await page.goto("./");
  await expect(
    page.getByRole("button", { name: "Open resume", exact: true }),
  ).toBeVisible();
  const source = await page
    .locator(".resume-preview")
    .getAttribute("data-resume-source");
  expect(source).toBeTruthy();
  if (await page.locator(".resume-pdf-preview").count()) {
    await expect(page.locator(".resume-pdf-preview")).toHaveAttribute(
      "data-status",
      "ready",
    );
  } else {
    expect(resources).toEqual([]);
  }
  await page.getByRole("button", { name: "Open resume", exact: true }).click();
  const canvas = page.getByRole("dialog").locator(".pdf-page > canvas");
  await expect(canvas).toBeVisible();
  const samples = [
    [0.34, 0.3, 230, 50, 55],
    [0.66, 0.3, 35, 165, 85],
    [0.34, 0.7, 45, 100, 215],
    [0.66, 0.7, 245, 195, 40],
  ];
  await expect
    .poll(async () =>
      canvas.evaluate((element, colors) => {
        const canvasElement = element as HTMLCanvasElement;
        const context = canvasElement.getContext("2d")!;
        return colors.every(([x, y, r, g, b]) => {
          const pixel = context.getImageData(
            Math.floor(canvasElement.width * x),
            Math.floor(canvasElement.height * y),
            1,
            1,
          ).data;
          return [r, g, b].every(
            (value, index) => Math.abs(pixel[index] - value) <= 5,
          );
        });
      }, samples),
    )
    .toBe(true);
  expect(resources.some((url) => url.endsWith("/wasm/openjpeg.wasm"))).toBe(
    true,
  );
  expect(replacedUrls).toContain(new URL(source!, page.url()).href);
  expect(failures).toEqual([]);
}
