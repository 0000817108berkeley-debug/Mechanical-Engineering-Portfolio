import assert from "node:assert/strict";
import { test } from "node:test";
import { promises as fs } from "node:fs";
import path from "node:path";
import { chromium, firefox, webkit, expect, type Page } from "@playwright/test";
import react from "@vitejs/plugin-react";
import AxeBuilder from "@axe-core/playwright";
import { createServer } from "vite";
import { within, localEditorPlugin } from "./local-editor";
import { textIdForPath } from "../src/text/textIds";

const harness = `
import {useState} from 'react';import {createRoot} from 'react-dom/client';
import {TypographyProvider,FieldText} from './text/Typography';import {Modal} from './components/Modal';
import initial from './content/portfolio.json';import type {PortfolioData} from './types';
import './styles/theme.css';import './styles/main.css';
function App(){const[data,setData]=useState(initial as PortfolioData);const[open,setOpen]=useState(false);
return <TypographyProvider data={data} editing onChange={setData}><main style={{padding:40}}>
<button style={{position:'fixed',right:10,top:10,zIndex:101}} onClick={()=>setOpen(true)}>Open fixture</button>
<h1><FieldText object={data.profile} field="name"/></h1>
<p style={{fontSize:24,maxWidth:620}}><FieldText object={data.profile} field="introduction"/></p>
{open&&<Modal title={<FieldText object={data.projects[0]} field="title"/>} onClose={()=>setOpen(false)}>
<div style={{padding:16}}>
<div data-testid="inner-scroll" style={{height:160,overflow:'auto',fontSize:24}}><FieldText object={data.profile} field="introduction"/></div>
<p><FieldText object={data.projects[0]} field="overview"/></p>
<div style={{height:600}}/>
<p><FieldText object={data.projects[0]} field="category"/></p>
</div></Modal>}</main></TypographyProvider>};createRoot(document.getElementById('root')!).render(<App/>);`;

async function checkAnchor(page: Page, id: string, regions: string[]) {
  const pencil = page.locator(`[data-inline-text-id="${id}"]`);
  await expect(pencil).toBeVisible();
  await expect
    .poll(async () =>
      page.evaluate(
        ({ id, regions }) => {
          const button = document.querySelector(
            `[data-inline-text-id="${id}"]`,
          );
          const scope =
            document.querySelector("dialog.modal[open]") ?? document;
          const target = scope.querySelector(`[data-text-id="${id}"]`);
          if (!button || !target) return false;
          const clip = {
            left: 0,
            top: 0,
            right: innerWidth,
            bottom: innerHeight,
          };
          for (const selector of regions) {
            const region = document.querySelector(selector)!;
            const bounds = region.getBoundingClientRect();
            clip.left = Math.max(clip.left, bounds.left + region.clientLeft);
            clip.top = Math.max(clip.top, bounds.top + region.clientTop);
            clip.right = Math.min(
              clip.right,
              bounds.left + region.clientLeft + region.clientWidth,
            );
            clip.bottom = Math.min(
              clip.bottom,
              bounds.top + region.clientTop + region.clientHeight,
            );
          }
          const bounds = button.getBoundingClientRect();
          const range = document.createRange();
          range.selectNodeContents(target);
          const lastVisible = Array.from(range.getClientRects())
            .filter(
              (rect) =>
                rect.width &&
                rect.height &&
                rect.right > clip.left &&
                rect.left < clip.right &&
                rect.bottom > clip.top &&
                rect.top < clip.bottom,
            )
            .at(-1);
          return (
            !!lastVisible &&
            bounds.left >= clip.left - 1 &&
            bounds.right <= clip.right + 1 &&
            bounds.top >= clip.top - 1 &&
            bounds.bottom <= clip.bottom + 1 &&
            Math.abs(
              bounds.top -
                Math.min(
                  Math.max(lastVisible.top - 2, clip.top + 2),
                  clip.bottom - 27,
                ),
            ) <= 26
          );
        },
        { id, regions },
      ),
    )
    .toBe(true);
}

for (const engine of [chromium, firefox, webkit])
  test(
    `${engine.name()}: inline pencils follow visible text through page, title and nested body clipping`,
    { timeout: 90_000 },
    async () => {
      const repository = process.cwd(),
        parent = path.join(repository, ".local");
      await fs.mkdir(parent, { recursive: true });
      const fixture = await fs.mkdtemp(
        path.join(parent, "inline-clipping-test-"),
      );
      await fs.cp(path.join(repository, "src"), path.join(fixture, "src"), {
        recursive: true,
      });
      const file = path.join(fixture, "src/content/portfolio.json");
      const data = JSON.parse(await fs.readFile(file, "utf8"));
      data.profile.introduction = Array(25)
        .fill(
          "Visible page and nested text should keep its editing pencil near the words currently in view.",
        )
        .join(" ");
      data.projects[0].title =
        "Design and Experimental Validation of a Compact Three-Axis Spherical Wrist for Robotic Manipulation";
      data.projects[0].overview = Array(15)
        .fill(
          "This paragraph describes engineering design choices, iterative testing, and a detailed evaluation of the results.",
        )
        .join(" ");
      data.projects[0].category = "End of scrollable body";
      data.textStyleVersion = 2;
      const nameId = textIdForPath(data, ["profile", "name"]);
      const introId = textIdForPath(data, ["profile", "introduction"]);
      const titleId = textIdForPath(data, ["projects", 0, "title"]);
      const overviewId = textIdForPath(data, ["projects", 0, "overview"]);
      const categoryId = textIdForPath(data, ["projects", 0, "category"]);
      data.textStyles = [
        { id: titleId, scale: 400 },
        { id: overviewId, scale: 200 },
      ];
      await fs.writeFile(file, JSON.stringify(data));
      await fs.writeFile(
        path.join(fixture, "index.html"),
        '<!doctype html><html><head><meta name="viewport" content="width=device-width,initial-scale=1"></head><body><div id="root"></div><script type="module" src="/src/clipping-fixture.tsx"></script></body></html>',
      );
      await fs.writeFile(
        path.join(fixture, "src/clipping-fixture.tsx"),
        harness,
      );
      const server = await createServer({
        configFile: false,
        root: fixture,
        cacheDir: path.join(fixture, "node_modules/.vite"),
        plugins: [react()],
        logLevel: "silent",
        server: { host: "127.0.0.1", port: 0, fs: { allow: [repository] } },
      });
      const browser = await engine.launch({
        ...(engine === chromium ? { channel: "chrome" } : {}),
        headless: true,
      });
      try {
        await server.listen();
        const address = server.httpServer!.address();
        assert.ok(address && typeof address !== "string");
        for (const width of [1440, 390]) {
          const page = await browser.newPage({
            viewport: { width, height: 844 },
            reducedMotion: "reduce",
          });
          const errors: string[] = [];
          page.on("pageerror", (error) => errors.push(error.message));
          await page.goto(`http://127.0.0.1:${address.port}`);
          await page.evaluate(() => document.fonts.ready);
          const pencil = (id: string) =>
            page.locator(`[data-inline-text-id="${id}"]`);
          await checkAnchor(page, nameId, []);
          // Unclipped single-line labels retain their existing end-of-text placement.
          const ordinary = await page.evaluate((id) => {
            const range = document.createRange();
            range.selectNodeContents(
              document.querySelector(`[data-text-id="${id}"]`)!,
            );
            const last = Array.from(range.getClientRects()).at(-1)!;
            const button = document
              .querySelector(`[data-inline-text-id="${id}"]`)!
              .getBoundingClientRect();
            return {
              x: button.left - (last.right + 3),
              y: button.top - (last.top - 2),
            };
          }, nameId);
          assert.ok(Math.abs(ordinary.x) <= 1 && Math.abs(ordinary.y) <= 1);
          await page.evaluate(() => scrollTo(0, 500));
          await checkAnchor(page, introId, []);
          await expect(pencil(nameId)).toHaveCount(0);
          await pencil(introId).click();
          const panel = page.getByRole("dialog", {
            name: "Edit displayed text",
          });
          await expect(panel.getByLabel("Text", { exact: true })).toHaveValue(
            data.profile.introduction,
          );
          await panel
            .getByRole("button", { name: "Cancel", exact: true })
            .click();
          await page
            .getByRole("button", { name: "Open fixture", exact: true })
            .click();
          const modal = page.locator("dialog.modal[open]");
          const titleRegion = modal.locator(".modal__title-region");
          await checkAnchor(page, titleId, [".modal__title-region"]);
          await checkAnchor(page, introId, [
            ".modal__body",
            '[data-testid="inner-scroll"]',
          ]);
          await modal
            .locator('[data-testid="inner-scroll"]')
            .evaluate((element) => (element.style.height = "25px"));
          await page.waitForTimeout(100);
          await page.evaluate(() => window.dispatchEvent(new Event("resize")));
          await checkAnchor(page, introId, [
            ".modal__body",
            '[data-testid="inner-scroll"]',
          ]);
          await modal
            .locator('[data-testid="inner-scroll"]')
            .evaluate((element) => (element.style.height = "160px"));
          await expect(pencil(categoryId)).toHaveCount(0);
          for (const fraction of [0.5, 1]) {
            await titleRegion.evaluate(
              (element, amount) =>
                (element.scrollTop = element.scrollHeight * amount),
              fraction,
            );
            await checkAnchor(page, titleId, [".modal__title-region"]);
          }
          await expect(pencil("copy--modalEyebrow")).toHaveCount(0);
          await pencil(titleId).click();
          await expect(panel.getByLabel("Text", { exact: true })).toHaveValue(
            data.projects[0].title,
          );
          await panel
            .getByLabel("Text", { exact: true })
            .fill(data.projects[0].title + " — edited");
          await panel.getByRole("button", { name: "Apply to draft" }).click();
          await expect(modal.locator("h2")).toContainText("— edited");
          await modal
            .locator('[data-testid="inner-scroll"]')
            .evaluate((element) => (element.scrollTop = 300));
          await modal
            .locator(".modal__body")
            .evaluate((element) => (element.scrollTop = 70));
          await checkAnchor(page, introId, [
            ".modal__body",
            '[data-testid="inner-scroll"]',
          ]);
          await checkAnchor(page, overviewId, [".modal__body"]);
          await modal
            .locator(".modal__body")
            .evaluate(
              (element) => (element.scrollTop = element.scrollHeight / 2),
            );
          await checkAnchor(page, overviewId, [".modal__body"]);
          await expect(pencil(introId)).toHaveCount(0);
          await pencil(overviewId).click();
          await expect(panel.getByLabel("Text", { exact: true })).toHaveValue(
            data.projects[0].overview,
          );
          await panel
            .getByRole("button", { name: "Cancel", exact: true })
            .click();
          await modal
            .locator(".modal__body")
            .evaluate((element) => (element.scrollTop = element.scrollHeight));
          await expect(pencil(overviewId)).toHaveCount(0);
          await checkAnchor(page, categoryId, [".modal__body"]);
          await page.keyboard.press("Escape");
          await expect(modal).toHaveCount(0);
          assert.deepEqual(errors, []);
          await page.close();
        }
      } finally {
        await browser.close();
        await server.close();
        assert.ok(
          within(parent, fixture) &&
            path.basename(fixture).startsWith("inline-clipping-test-"),
        );
        await fs.rm(fixture, { recursive: true, force: true });
      }
    },
  );

test(
  "ordinary full-editor header pencils retain accessible target sizes at desktop and mobile widths",
  { timeout: 90_000 },
  async () => {
    const repository = process.cwd(),
      parent = path.join(repository, ".local");
    const fixture = await fs.mkdtemp(
      path.join(parent, "inline-clipping-editor-"),
    );
    await fs.cp(path.join(repository, "src"), path.join(fixture, "src"), {
      recursive: true,
    });
    await fs.copyFile(
      path.join(repository, "index.html"),
      path.join(fixture, "index.html"),
    );
    const file = path.join(fixture, "src/content/portfolio.json");
    const data = JSON.parse(await fs.readFile(file, "utf8"));
    data.profile.resume.hidden = true;
    await fs.writeFile(file, JSON.stringify(data));
    const server = await createServer({
      configFile: false,
      root: fixture,
      publicDir: path.join(repository, "public"),
      cacheDir: path.join(fixture, "node_modules/.vite"),
      plugins: [react(), localEditorPlugin()],
      logLevel: "silent",
      server: { host: "127.0.0.1", port: 0, fs: { allow: [repository] } },
    });
    const browser = await chromium.launch({
      channel: "chrome",
      headless: true,
    });
    try {
      await server.listen();
      const address = server.httpServer!.address();
      assert.ok(address && typeof address !== "string");
      for (const width of [1440, 390]) {
        const context = await browser.newContext({
          viewport: { width, height: 1000 },
          reducedMotion: "reduce",
        });
        const page = await context.newPage();
        await page.goto(`http://127.0.0.1:${address.port}`);
        await page
          .getByRole("button", { name: "Developer Mode", exact: true })
          .click();
        const editor = page.locator("dialog.modal[open]");
        await expect(
          editor.getByRole("button", { name: "Save changes", exact: true }),
        ).toBeEnabled();
        await expect(
          editor.locator('[data-inline-text-id="copy--modalEyebrow"]'),
        ).toBeVisible();
        const audit = await new AxeBuilder({ page })
          .include("dialog.modal[open]")
          .withRules(["target-size"])
          .analyze();
        assert.deepEqual(
          audit.violations.map((violation) => ({
            id: violation.id,
            nodes: violation.nodes.map((node) => node.target),
          })),
          [],
        );
        await editor
          .locator('[data-inline-text-id="copy--modalEyebrow"]')
          .click();
        await expect(
          page
            .getByRole("dialog", { name: "Edit displayed text" })
            .getByLabel("Text", { exact: true }),
        ).toHaveValue(/PORTFOLIO/);
        await page.keyboard.press("Escape");
        await expect(
          editor.getByRole("button", { name: "Save changes", exact: true }),
        ).toBeVisible();
        await context.close();
      }
    } finally {
      await browser.close();
      await server.close();
      assert.ok(
        within(parent, fixture) &&
          path.basename(fixture).startsWith("inline-clipping-editor-"),
      );
      await fs.rm(fixture, { recursive: true, force: true });
    }
  },
);
