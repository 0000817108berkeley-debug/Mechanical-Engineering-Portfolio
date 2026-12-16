import { test, expect } from "@playwright/test";
import { readFile, readdir } from "node:fs/promises";
import AxeBuilder from "@axe-core/playwright";
import { verifyJpxRendering, verifyPdfAssetRoutes } from "./pdf-fixture";

test("PDF auxiliary resources and JPX decoding work beneath the repository prefix", async ({
  page,
  request,
}) => {
  await verifyPdfAssetRoutes(request);
  await verifyJpxRendering(page);
});

test("production runs beneath the repository prefix with working fonts, images, and PDF worker", async ({
  page,
}) => {
  const failures: string[] = [];
  const errors: string[] = [];
  const responses: string[] = [];
  page.on("response", (response) => {
    if (response.status() >= 400)
      failures.push(`${response.status()} ${response.url()}`);
    responses.push(response.url());
  });
  page.on("pageerror", (error) => errors.push(error.message));
  await page.goto("./");
  await expect(page.getByRole("heading", { name: /^Kevin Yi/ })).toBeVisible();
  if (await page.locator(".resume-pdf-preview").count()) {
    await expect(page.locator(".resume-pdf-preview")).toHaveAttribute(
      "data-status",
      "ready",
    );
    expect(responses.some((url) => /pdf\.worker/.test(url))).toBe(true);
  } else {
    expect(
      responses.some((url) => /pdf\.worker|\/pdf-[^/]+\.js/.test(url)),
    ).toBe(false);
  }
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
  await page.getByRole("button", { name: "Open resume" }).click();
  await expect(page.locator(".pdf-page > canvas").first()).toBeVisible();
  await expect
    .poll(() =>
      page
        .locator(".pdf-page > canvas")
        .first()
        .evaluate((canvas) => canvas.width),
    )
    .toBeGreaterThan(300);
  expect(responses.some((url) => /pdf\.worker/.test(url))).toBe(true);
  expect(responses.some((url) => /\.woff2?$/.test(url))).toBe(true);
  expect(responses.every((url) => new URL(url).hostname === "127.0.0.1")).toBe(
    true,
  );
  expect(
    responses
      .filter((url) => /\.(?:png|jpe?g|svg|mjs|css|js|woff2?)$/.test(url))
      .every((url) =>
        new URL(url).pathname.startsWith("/Mechanical-Engineering-Portfolio/"),
      ),
  ).toBe(true);
  expect(failures).toEqual([]);
  expect(errors).toEqual([]);
});

test("production administrator access is disabled and local editor code/endpoints are absent", async ({
  page,
  request,
}) => {
  await page.goto("./");
  await page.getByRole("button", { name: "Developer Mode" }).click();
  const dialog = page.getByRole("dialog");
  await expect(dialog).toHaveAccessibleName("Administrator access");
  await expect(
    dialog.getByText("Online editing is not configured.", { exact: true }),
  ).toBeVisible();
  await expect(dialog.getByLabel("Email", { exact: true })).toBeDisabled();
  await expect(dialog.getByLabel("Password", { exact: true })).toBeDisabled();
  await expect(
    dialog.getByRole("button", { name: "Sign in unavailable" }),
  ).toBeDisabled();
  for (const route of ["session", "save", "upload", "import", "export"]) {
    expect((await request.get(`/__portfolio/${route}`)).status()).toBe(404);
    expect((await request.get(`./__portfolio/${route}`)).status()).toBe(404);
  }
  const files = (await readdir("dist/assets")).filter((file) =>
    /\.m?js$/.test(file),
  );
  const source = (
    await Promise.all(
      files.map((file) => readFile(`dist/assets/${file}`, "utf8")),
    )
  ).join("\n");
  expect(source).not.toContain("/__portfolio/");
  expect(source).not.toContain("localhost-portfolio-editor");
  expect(source).not.toContain("Export portfolio data");
  const audit = await new AxeBuilder({ page })
    .withTags(["wcag2a", "wcag2aa", "wcag21aa", "wcag22aa"])
    .analyze();
  expect(
    audit.violations.map((issue) => ({
      id: issue.id,
      targets: issue.nodes.map((node) => node.target),
    })),
  ).toEqual([]);
});
