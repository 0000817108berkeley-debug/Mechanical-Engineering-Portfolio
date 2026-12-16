import assert from "node:assert/strict";
import { test } from "node:test";
import { promises as fs } from "node:fs";
import path from "node:path";
import { chromium, expect, type Page } from "@playwright/test";
import AxeBuilder from "@axe-core/playwright";
import react from "@vitejs/plugin-react";
import { createServer, type ViteDevServer } from "vite";
import { localEditorPlugin, within } from "./local-editor";

const harness = [
  'import { useEffect, useState } from "react";',
  'import Editor from "./editor/Editor";',
  'import { Modal } from "./components/Modal";',
  'import { usePortfolioData } from "./hooks/usePortfolioData";',
  'import type { PortfolioData } from "./types";',
  'import initialData from "./content/portfolio.json";',
  'import "./styles/theme.css"; import "./styles/main.css";',
  "export default function App() {",
  "  const { data, savedData, setData, acceptSaved } = usePortfolioData(initialData as PortfolioData);",
  "  const [open, setOpen] = useState(true);",
  "  useEffect(() => { Object.assign(window, { reorderData: data }); }, [data]);",
  '  return open ? <Modal title="Reorder fixture" onClose={() => setOpen(false)}><Editor data={data} savedData={savedData} onChange={setData} onSaved={acceptSaved} onExit={() => setOpen(false)} onPreview={() => setOpen(false)} /></Modal> : <p>Closed</p>;',
  "}",
].join("\n");

const arrayAt = (page: Page, field: string) =>
  page.evaluate((fieldPath) => {
    let value: unknown = (window as unknown as { reorderData: unknown })
      .reorderData;
    for (const key of fieldPath.split("."))
      value = (value as Record<string, unknown>)[key];
    return JSON.parse(JSON.stringify(value)) as {
      id?: string;
      title?: string;
    }[];
  }, field);

async function showArray(page: Page, field: string, category: string) {
  await page
    .getByRole("navigation", { name: "Editable sections" })
    .getByRole("button", { name: category, exact: true })
    .click();
  const list = page.locator('[data-sortable-path="' + field + '"]');
  await list.evaluate((element) => {
    let ancestor = element.parentElement;
    while (ancestor) {
      if (ancestor instanceof HTMLDetailsElement) ancestor.open = true;
      ancestor = ancestor.parentElement;
    }
  });
  await list
    .locator(":scope > .editor-sortable-row")
    .first()
    .locator(":scope > .editor-drag-handle")
    .scrollIntoViewIfNeeded();
  return list;
}

async function mouseMoveFirst(
  page: Page,
  field: string,
  category: string,
  cancel = false,
) {
  const list = await showArray(page, field, category);
  const before = await arrayAt(page, field);
  const rows = list.locator(":scope > .editor-sortable-row");
  const source = rows.nth(0).locator(":scope > .editor-drag-handle");
  const start = await source.boundingBox();
  const target = await rows.nth(1).boundingBox();
  assert.ok(start && target);
  await page.mouse.move(start.x + start.width / 2, start.y + start.height / 2);
  await page.mouse.down();
  await page.mouse.move(
    start.x + start.width / 2,
    target.y + target.height - 6,
    { steps: 8 },
  );
  await expect(list.locator(":scope > .is-drop-before")).toHaveCount(1);
  assert.deepEqual(
    await arrayAt(page, field),
    before,
    "Dragging must not mutate the draft before release.",
  );
  if (cancel) await page.keyboard.press("Escape");
  await page.mouse.up();
  if (cancel) {
    assert.deepEqual(await arrayAt(page, field), before);
    await expect(page.getByRole("dialog")).toBeVisible();
  } else {
    const expected = [...before];
    expected.splice(0, 2, before[1], before[0]);
    await expect.poll(() => arrayAt(page, field)).toEqual(expected);
    await expect(
      rows.nth(1).locator(":scope > .editor-drag-handle"),
    ).toBeFocused();
  }
  return list;
}

test(
  "pointer and touch sorting supports every generic array, nested lists, cancellation and saving",
  { timeout: 120_000 },
  async () => {
    const repository = process.cwd();
    const fixtureParent = path.join(repository, ".local");
    await fs.mkdir(fixtureParent, { recursive: true });
    const fixture = await fs.mkdtemp(
      path.join(fixtureParent, "editor-reorder-"),
    );
    const browser = await chromium.launch({
      channel: "chrome",
      headless: true,
    });
    let server: ViteDevServer | undefined;
    try {
      await Promise.all(
        ["src", "public"].map((directory) =>
          fs.cp(
            path.join(repository, directory),
            path.join(fixture, directory),
            { recursive: true },
          ),
        ),
      );
      await Promise.all(
        ["package.json", "tsconfig.json"].map((file) =>
          fs.copyFile(path.join(repository, file), path.join(fixture, file)),
        ),
      );
      await fs.writeFile(
        path.join(fixture, "index.html"),
        '<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"></head><body><div id="root"></div><script type="module" src="/src/reorder-entry.tsx"></script></body></html>',
      );
      await fs.writeFile(
        path.join(fixture, "src", "reorder-fixture.tsx"),
        harness,
      );
      await fs.writeFile(
        path.join(fixture, "src", "reorder-entry.tsx"),
        'import { createRoot } from "react-dom/client"; import App from "./reorder-fixture"; createRoot(document.getElementById("root")!).render(<App/>);',
      );
      server = await createServer({
        configFile: false,
        root: fixture,
        cacheDir: path.join(fixture, "node_modules", ".vite"),
        plugins: [react(), localEditorPlugin()],
        logLevel: "silent",
        server: {
          host: "127.0.0.1",
          port: 5194,
          strictPort: true,
          fs: { allow: [fixture, path.join(repository, "node_modules")] },
        },
      });
      await server.listen();
      const context = await browser.newContext({
        viewport: { width: 1440, height: 1500 },
        reducedMotion: "reduce",
        hasTouch: true,
      });
      const page = await context.newPage();
      const errors: string[] = [];
      page.on("pageerror", (error) => errors.push(error.message));
      await page.goto("http://127.0.0.1:5194/");
      await expect(page.locator("#editor-profile-name")).toBeEnabled();
      await mouseMoveFirst(page, "projects", "University Projects", true);
      await mouseMoveFirst(page, "projects", "University Projects");
      assert.deepEqual(
        (
          await new AxeBuilder({ page })
            .include(".portfolio-editor")
            .withRules(["nested-interactive"])
            .analyze()
        ).violations,
        [],
      );
      await page
        .getByRole("button", { name: "Save changes", exact: true })
        .click();
      await expect(page.getByRole("status")).toContainText(
        "Saved to src/content/portfolio.json",
      );
      const stored = JSON.parse(
        await fs.readFile(
          path.join(fixture, "src", "content", "portfolio.json"),
          "utf8",
        ),
      );
      assert.deepEqual(stored.projects, await arrayAt(page, "projects"));
      await mouseMoveFirst(page, "work", "Work History");
      const bullets = await showArray(page, "work.0.bullets", "Work History");
      const bulletSizes = bullets.getByRole("spinbutton", {
        name: "Accomplishment / responsibility text size (%)",
        exact: true,
      });
      await bulletSizes.first().fill("");
      await bulletSizes.first().pressSequentially("145");
      await expect(bulletSizes.first()).toHaveValue("145");
      await bulletSizes.first().fill("401");
      await bulletSizes.first().press("Tab");
      await expect(bulletSizes.first()).toHaveValue("145");
      await bulletSizes.first().fill("");
      await bulletSizes.first().press("Enter");
      await expect(bulletSizes.first()).toHaveValue("145");
      await mouseMoveFirst(page, "work.0.bullets", "Work History");
      await expect(bulletSizes.nth(1)).toHaveValue("145");
      await expect(bulletSizes.first()).toHaveValue("100");
      await bullets
        .locator(":scope > .editor-sortable-row")
        .first()
        .getByRole("button", { name: "Remove Entry 1", exact: true })
        .click();
      await expect(bulletSizes.first()).toHaveValue("145");
      await mouseMoveFirst(page, "semesters", "Coursework");
      const parentOrder = (await arrayAt(page, "semesters")).map(
        (item) => item.id,
      );
      await mouseMoveFirst(page, "semesters.0.courses", "Coursework");
      assert.deepEqual(
        (await arrayAt(page, "semesters")).map((item) => item.id),
        parentOrder,
        "A nested course drag must not move its semester.",
      );
      await mouseMoveFirst(
        page,
        "semesters.0.courses.0.resources",
        "Coursework",
      );
      await mouseMoveFirst(page, "nature.photos", "Nature & Photography");
      await mouseMoveFirst(page, "afrotc.photos", "Air Force ROTC");
      const projects = await arrayAt(page, "projects");
      const fullProject = projects.findIndex(
        (item) => item.title === "Spherical Wrist Robot",
      );
      await mouseMoveFirst(
        page,
        "projects." + fullProject + ".blocks",
        "University Projects",
      );
      const awards = await showArray(
        page,
        "certifications",
        "Certifications & Awards",
      );
      await awards
        .locator(":scope > .editor-sortable-row")
        .first()
        .locator(":scope > details > summary")
        .click();
      const openedId = (await arrayAt(page, "certifications"))[0].id;
      await mouseMoveFirst(page, "certifications", "Certifications & Awards");
      assert.equal(
        await awards
          .locator('[data-sortable-key="' + openedId + '"] > details')
          .evaluate((element) => (element as HTMLDetailsElement).open),
        true,
        "Expanded rows must stay expanded after a drag.",
      );
      await awards
        .locator(
          '[data-sortable-key="' + openedId + '"] [data-sortable-action="up"]',
        )
        .click();
      assert.equal(
        (await arrayAt(page, "certifications"))[0].id,
        openedId,
        "Keyboard alternative still moves the entry.",
      );
      await page
        .getByRole("navigation", { name: "Editable sections" })
        .getByRole("button", { name: "Piano Portfolio", exact: true })
        .click();
      await page
        .getByRole("button", { name: "Add performance", exact: true })
        .click();
      await page
        .locator(
          '[data-sortable-path="piano.performances"] > .editor-sortable-row > details',
        )
        .evaluateAll((entries) =>
          entries.forEach(
            (entry) => ((entry as HTMLDetailsElement).open = false),
          ),
        );
      await mouseMoveFirst(page, "piano.performances", "Piano Portfolio");
      await page
        .getByRole("button", { name: "Discard changes", exact: true })
        .click();
      await page
        .getByRole("button", { name: "Discard unsaved changes", exact: true })
        .click();
      assert.deepEqual(await arrayAt(page, "work"), stored.work);
      assert.deepEqual(await arrayAt(page, "projects"), stored.projects);
      await page.setViewportSize({ width: 390, height: 844 });
      const touchList = await showArray(page, "work", "Work History");
      const beforeTouch = await arrayAt(page, "work");
      const handle = touchList
        .locator(":scope > .editor-sortable-row")
        .first()
        .locator(":scope > .editor-drag-handle");
      const start = await handle.boundingBox();
      const target = await touchList
        .locator(":scope > .editor-sortable-row")
        .nth(1)
        .boundingBox();
      assert.ok(start && target);
      await page.evaluate(() =>
        document.addEventListener(
          "pointerdown",
          (event) =>
            Object.assign(window, { lastPointerType: event.pointerType }),
          { once: true, capture: true },
        ),
      );
      const client = await context.newCDPSession(page);
      const x = Math.round(start.x + start.width / 2),
        fromY = Math.round(start.y + start.height / 2),
        toY = Math.round(target.y + target.height - 6);
      await client.send("Input.dispatchTouchEvent", {
        type: "touchStart",
        touchPoints: [{ x, y: fromY, id: 1 }],
      });
      for (let step = 1; step <= 8; step++)
        await client.send("Input.dispatchTouchEvent", {
          type: "touchMove",
          touchPoints: [
            { x, y: Math.round(fromY + ((toY - fromY) * step) / 8), id: 1 },
          ],
        });
      assert.deepEqual(await arrayAt(page, "work"), beforeTouch);
      await client.send("Input.dispatchTouchEvent", {
        type: "touchEnd",
        touchPoints: [],
      });
      const touchExpected = [...beforeTouch];
      touchExpected.splice(0, 2, beforeTouch[1], beforeTouch[0]);
      await expect.poll(() => arrayAt(page, "work")).toEqual(touchExpected);
      assert.equal(
        await page.evaluate(
          () =>
            (window as unknown as { lastPointerType: string }).lastPointerType,
        ),
        "touch",
      );
      await page
        .getByRole("navigation", { name: "Editable sections" })
        .getByRole("button", { name: "Website text", exact: true })
        .click();
      const copyFields = page.locator(
        '.editor-form input[id^="editor-copy-"]:not([type="search"])',
      );
      const allCopyFields = await copyFields.count();
      assert.ok(allCopyFields > 20);
      await page.locator("#editor-copy-search").fill("projectsHint");
      await expect(copyFields).toHaveCount(1);
      await page
        .locator("#editor-copy-projectsHint")
        .fill("Personal search needle");
      await page.locator("#editor-copy-search").fill("Personal search needle");
      await expect(copyFields).toHaveCount(1);
      await page.locator("#editor-copy-projectsHint").fill("");
      await page
        .locator("#editor-copy-projectsHint")
        .pressSequentially("Revised custom hint");
      await expect(page.locator("#editor-copy-projectsHint")).toHaveValue(
        "Revised custom hint",
      );
      await expect(page.locator("#editor-copy-projectsHint")).toBeFocused();
      await page.locator("#editor-copy-search").focus();
      await expect(copyFields).toHaveCount(0);
      await page.locator("#editor-copy-search").fill("projectsHint");
      await page.locator("#editor-copy-projectsHint").fill("");
      await expect(page.locator("#editor-copy-projectsHint")).toHaveValue("");
      const hideHint = page.getByRole("checkbox", {
        name: "Hide SELECT A PROJECT TO EXPLORE text",
        exact: true,
      });
      const hintSize = page.getByRole("spinbutton", {
        name: "SELECT A PROJECT TO EXPLORE text size (%)",
        exact: true,
      });
      await hideHint.check();
      await hintSize.fill("");
      await hintSize.pressSequentially("175");
      await expect(hintSize).toHaveValue("175");
      await page
        .getByRole("button", {
          name: "Reset SELECT A PROJECT TO EXPLORE text style",
          exact: true,
        })
        .click();
      await expect(hideHint).not.toBeChecked();
      await expect(hintSize).toHaveValue("100");
      assert.equal(
        await page
          .locator(".modal__body")
          .evaluate((element) => element.scrollWidth <= element.clientWidth),
        true,
        "Text controls fit a narrow editor.",
      );
      await page
        .locator("#editor-copy-search")
        .fill("no matching interface phrase");
      await expect(copyFields).toHaveCount(0);
      await page.locator("#editor-copy-search").fill("");
      await expect(copyFields).toHaveCount(allCopyFields);
      await page
        .getByRole("button", { name: "Save changes", exact: true })
        .click();
      await expect(page.getByRole("status")).toContainText(
        "Saved to src/content/portfolio.json",
      );
      const textSaved = JSON.parse(
        await fs.readFile(
          path.join(fixture, "src", "content", "portfolio.json"),
          "utf8",
        ),
      );
      assert.equal(textSaved.copy.projectsHint, "");
      await page.locator("#editor-copy-projectsHint").fill("Unsaved hint");
      await page
        .getByRole("button", { name: "Discard changes", exact: true })
        .click();
      await page
        .getByRole("button", { name: "Discard unsaved changes", exact: true })
        .click();
      await expect(page.locator("#editor-copy-projectsHint")).toHaveValue("");
      assert.deepEqual(errors, []);
      await context.close();
    } finally {
      await browser.close();
      await server?.close();
      assert.ok(
        within(path.resolve(fixtureParent), path.resolve(fixture)) &&
          path.basename(fixture).startsWith("editor-reorder-"),
      );
      await fs.rm(fixture, { recursive: true, force: true });
    }
  },
);
