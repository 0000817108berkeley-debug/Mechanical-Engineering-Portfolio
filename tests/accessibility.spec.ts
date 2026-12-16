import { test, expect, type Page } from "@playwright/test";
import AxeBuilder from "@axe-core/playwright";

async function audit(page: Page) {
  await page.evaluate(() => document.fonts.ready);
  const report = await new AxeBuilder({ page })
    .withTags(["wcag2a", "wcag2aa", "wcag21aa", "wcag22aa"])
    .analyze();
  expect(
    report.violations.map((issue) => ({
      id: issue.id,
      impact: issue.impact,
      help: issue.help,
      nodes: issue.nodes.map((node) => ({
        target: node.target,
        summary: node.failureSummary,
      })),
    })),
  ).toEqual([]);
}

const scenarios: { name: string; open: (page: Page) => Promise<void> }[] = [
  { name: "homepage", open: async () => {} },
  {
    name: "project",
    open: async (page) => {
      await page.getByRole("button", { name: /Spherical Wrist Robot/ }).click();
    },
  },
  {
    name: "resume",
    open: async (page) => {
      await page.getByRole("button", { name: "Open resume" }).click();
      await expect(page.locator(".pdf-page > canvas")).toBeVisible();
    },
  },
  {
    name: "course",
    open: async (page) => {
      await page.getByRole("button", { name: /^ME 132 / }).click();
    },
  },
  {
    name: "nested document",
    open: async (page) => {
      await page.getByRole("button", { name: /^ME 132 / }).click();
      await page.getByRole("dialog").locator(".resource-row").first().click();
      await expect(page.locator(".pdf-page > canvas")).toBeVisible();
    },
  },
  {
    name: "lightbox",
    open: async (page) => {
      await page.locator(".gallery-photo").first().click();
    },
  },
  {
    name: "external link",
    open: async (page) => {
      await page.getByRole("button", { name: "View LinkedIn link" }).click();
    },
  },
  {
    name: "work resources",
    open: async (page) => {
      await page
        .getByRole("button", { name: "Supporting materials", exact: true })
        .first()
        .click();
    },
  },
  {
    name: "piano",
    open: async (page) => {
      await page
        .getByRole("button", { name: /Selected Performances Piano Portfolio/ })
        .click();
    },
  },
  {
    name: "veterans",
    open: async (page) => {
      await page
        .getByRole("button", {
          name: /Eagle Scout Service Project Veterans History Project/,
        })
        .click();
    },
  },
  {
    name: "local editor",
    open: async (page) => {
      await page.getByRole("button", { name: "Developer Mode" }).click();
      await expect(
        page.getByRole("button", { name: "Save changes", exact: true }),
      ).toBeEnabled();
    },
  },
];

for (const width of [1440, 390]) {
  for (const scenario of scenarios) {
    test(`WCAG automated audit: ${scenario.name} at ${width}px`, async ({
      page,
    }) => {
      await page.setViewportSize({ width, height: 1000 });
      await page.goto("/");
      await scenario.open(page);
      await audit(page);
    });
  }
}
