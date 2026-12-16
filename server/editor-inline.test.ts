import assert from "node:assert/strict";
import { test } from "node:test";
import { promises as fs } from "node:fs";
import path from "node:path";
import { chromium, expect } from "@playwright/test";
import AxeBuilder from "@axe-core/playwright";
import react from "@vitejs/plugin-react";
import { createServer, type ViteDevServer } from "vite";
import { localEditorPlugin, within } from "./local-editor";

const harness = `
import { useState, useEffect } from 'react';
import { TypographyProvider, FieldText, UiText } from './text/Typography';
import { Modal } from './components/Modal';
import Editor from './editor/Editor';
import { usePortfolioData } from './hooks/usePortfolioData';
import { withDefaultCustomSections } from './content/custom-sections';
import type { PortfolioData } from './types';
import initialData from './content/portfolio.json';
import './styles/theme.css'; import './styles/main.css';
export default function App() {
 const {data,savedData,setData,acceptSaved} = usePortfolioData(withDefaultCustomSections(initialData as PortfolioData));
 const [editing,setEditing]=useState(false); const [modal,setModal]=useState(false); const [form,setForm]=useState(false); const [clicks,setClicks]=useState(0);
 useEffect(()=>{Object.assign(window,{inlineData:data});},[data]);
 return <TypographyProvider data={data} editing={editing} onChange={setData}><main style={{padding:50}}>
 <button onClick={()=>setEditing(!editing)}>Toggle editing</button><button onClick={()=>setForm(true)}>Open full editor</button><button onClick={()=>setModal(true)}>Open detail</button><span data-testid="clicks">{clicks}</span>
 <h1><FieldText object={data.profile} field="name"/></h1>
 <button data-testid="project-card" style={{marginTop:60}} onClick={()=>setClicks(clicks+1)}><FieldText object={data.projects[0]} field="title"/></button>
 <p><UiText name="projectsNote"/></p><p><FieldText object={data.profile.resume} field="kind">PDF</FieldText></p>
 {modal&&<Modal title={<FieldText object={data.projects[0]} field="title"/>} onClose={()=>setModal(false)}><p><FieldText object={data.projects[0]} field="overview"/></p></Modal>}
 {form&&<Modal title="Full editor" onClose={()=>setForm(false)}><Editor data={data} savedData={savedData} onChange={setData} onSaved={acceptSaved} onExit={()=>setForm(false)} onPreview={()=>setForm(false)}/></Modal>}
 </main></TypographyProvider>
}`;

test(
  "inline pencils edit card and modal text without activating parents; overrides recover and save",
  { timeout: 90_000 },
  async () => {
    const repository = process.cwd(),
      parent = path.join(repository, ".local");
    await fs.mkdir(parent, { recursive: true });
    const fixture = await fs.mkdtemp(path.join(parent, "editor-inline-"));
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
      await fs.writeFile(
        path.join(fixture, "index.html"),
        '<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"></head><body><div id="root"></div><script type="module" src="/src/inline-main.tsx"></script></body></html>',
      );
      await fs.writeFile(path.join(fixture, "src", "inline-app.tsx"), harness);
      await fs.writeFile(
        path.join(fixture, "src", "inline-main.tsx"),
        'import {createRoot} from "react-dom/client";import App from "./inline-app";createRoot(document.getElementById("root")!).render(<App/>);',
      );
      server = await createServer({
        configFile: false,
        root: fixture,
        cacheDir: path.join(fixture, "node_modules/.vite"),
        plugins: [react(), localEditorPlugin()],
        logLevel: "silent",
        server: {
          host: "127.0.0.1",
          port: 5193,
          strictPort: true,
          fs: { allow: [fixture, path.join(repository, "node_modules")] },
        },
      });
      await server.listen();
      const context = await browser.newContext({
        viewport: { width: 1280, height: 1000 },
        reducedMotion: "reduce",
      });
      const page = await context.newPage();
      const errors: string[] = [];
      page.on("pageerror", (error) => errors.push(error.message));
      await page.goto("http://127.0.0.1:5193/");
      await expect(page.locator(".inline-text-pencil")).toHaveCount(0);
      const projectId = await page
        .getByTestId("project-card")
        .locator("[data-text-id]")
        .getAttribute("data-text-id");
      await page
        .getByRole("button", { name: "Toggle editing", exact: true })
        .click();
      const pencil = (id: string) =>
        page.locator('[data-inline-text-id="' + id + '"]');
      await pencil(projectId!).click();
      await expect(page.getByTestId("clicks")).toHaveText("0");
      const panel = page.getByRole("dialog", {
        name: "Edit displayed text",
        exact: true,
      });
      await expect(panel, errors.join("\n")).toBeVisible();
      await panel
        .getByLabel("Text", { exact: true })
        .fill("Inline edited project");
      await panel.getByRole("button", { name: "Apply to draft" }).click();
      await expect(page.getByTestId("project-card")).toHaveText(
        "Inline edited project",
      );
      assert.deepEqual(
        (
          await new AxeBuilder({ page })
            .withRules(["nested-interactive"])
            .analyze()
        ).violations,
        [],
      );
      await pencil("profile--resume--kind").click();
      await panel.getByLabel("Text", { exact: true }).fill("Document");
      await panel.getByLabel("Text size (%)", { exact: true }).fill("175");
      await panel.getByRole("button", { name: "Apply to draft" }).click();
      const format = page.locator('[data-text-id="profile--resume--kind"]');
      await expect(format).toHaveText("Document");
      assert.equal(
        await page.evaluate(
          () =>
            (
              window as unknown as {
                inlineData: { profile: { resume: { kind: string } } };
              }
            ).inlineData.profile.resume.kind,
        ),
        "pdf",
      );
      await expect(format).toHaveAttribute("style", /1\.75em/);
      await pencil("profile--resume--kind").click();
      await panel
        .getByRole("button", { name: "Delete text", exact: true })
        .click();
      await expect(format).toHaveCount(0);
      await page.getByRole("button", { name: "Open full editor" }).click();
      await page
        .getByRole("navigation", { name: "Editable sections" })
        .getByRole("button", { name: "Text recovery", exact: true })
        .click();
      await page
        .locator(".editor-text-recovery summary")
        .filter({ hasText: "Deleted display text" })
        .click();
      await page
        .getByRole("button", {
          name: "Restore original text and style",
          exact: true,
        })
        .click();
      await page
        .getByRole("button", { name: "Save changes", exact: true })
        .click();
      await expect(page.getByRole("status")).toContainText(
        "Saved to src/content/portfolio.json",
      );
      await page
        .getByRole("button", { name: "Exit Developer Mode", exact: true })
        .click();
      await expect(format).toHaveText("PDF");
      await page
        .getByRole("button", { name: "Open detail", exact: true })
        .click();
      const detail = page.locator("dialog.modal[open]");
      const overview = detail.locator("p [data-text-id]");
      const overviewId = await overview.getAttribute("data-text-id");
      await detail
        .locator('[data-inline-text-id="' + overviewId + '"]')
        .click();
      await expect(page.locator("dialog[open]")).toHaveCount(2);
      await panel
        .getByLabel("Text", { exact: true })
        .fill("Edited inside the project modal.");
      await panel.getByRole("button", { name: "Apply to draft" }).click();
      await expect(page.locator("dialog[open]")).toHaveCount(1);
      await expect(overview).toHaveText("Edited inside the project modal.");
      await page.keyboard.press("Escape");
      await page.setViewportSize({ width: 390, height: 844 });
      await pencil("profile--name").click();
      await panel.getByLabel("Hide text", { exact: true }).check();
      await panel.getByRole("button", { name: "Apply to draft" }).click();
      await expect(page.locator('[data-text-id="profile--name"]')).toHaveCount(
        0,
      );
      await page
        .getByRole("button", { name: "Toggle editing", exact: true })
        .click();
      await expect(page.locator(".inline-text-pencil")).toHaveCount(0);
      const saved = JSON.parse(
        await fs.readFile(
          path.join(fixture, "src/content/portfolio.json"),
          "utf8",
        ),
      );
      assert.equal(saved.projects[0].title, "Inline edited project");
      assert.deepEqual(errors, []);
    } finally {
      await browser.close();
      await server?.close();
      assert.ok(
        within(path.resolve(parent), path.resolve(fixture)) &&
          path.basename(fixture).startsWith("editor-inline-"),
      );
      await fs.rm(fixture, { recursive: true, force: true });
    }
  },
);
