import assert from "node:assert/strict";
import { test } from "node:test";
import { promises as fs } from "node:fs";
import path from "node:path";
import { chromium, expect } from "@playwright/test";
import react from "@vitejs/plugin-react";
import { createServer, type ViteDevServer } from "vite";
import { pdfAssets } from "../build/pdf-assets";
import { within } from "./local-editor";

function threePagesPdf() {
  const objects = [
    "<< /Type /Catalog /Pages 2 0 R >>",
    "<< /Type /Pages /Count 3 /Kids [4 0 R 6 0 R 8 0 R] >>",
    "<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>",
  ];
  for (let index = 0; index < 3; index++) {
    const stream = `BT /F1 24 Tf 40 700 Td (Inline page fixture ${index + 1}) Tj ET`;
    objects.push(
      `<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Resources << /Font << /F1 3 0 R >> >> /Contents ${5 + index * 2} 0 R >>`,
      `<< /Length ${stream.length} >>\nstream\n${stream}\nendstream`,
    );
  }
  let source = "%PDF-1.4\n";
  const offsets: number[] = [];
  objects.forEach((object, index) => {
    offsets.push(source.length);
    source += `${index + 1} 0 obj\n${object}\nendobj\n`;
  });
  const start = source.length;
  source += `xref\n0 ${objects.length + 1}\n0000000000 65535 f \n${offsets.map((offset) => `${String(offset).padStart(10, "0")} 00000 n \n`).join("")}trailer\n<< /Size ${objects.length + 1} /Root 1 0 R >>\nstartxref\n${start}\n%%EOF`;
  return Buffer.from(source);
}

test(
  "native PDF page text supports inline editing, resizing, deletion and form recovery without losing navigation",
  { timeout: 90_000 },
  async () => {
    const repository = process.cwd(),
      parent = path.join(repository, ".local");
    await fs.mkdir(parent, { recursive: true });
    const fixture = await fs.mkdtemp(path.join(parent, "document-inline-"));
    const browser = await chromium.launch({
      channel: "chrome",
      headless: true,
    });
    let server: ViteDevServer | undefined;
    try {
      await fs.cp(path.join(repository, "src"), path.join(fixture, "src"), {
        recursive: true,
      });
      await fs.writeFile(
        path.join(fixture, "index.html"),
        '<!doctype html><html lang="en"><head><meta charset="utf-8"></head><body><div id="root"></div><script type="module" src="/src/document-inline.tsx"></script></body></html>',
      );
      await fs.writeFile(
        path.join(fixture, "src/document-inline.tsx"),
        `
import{useState}from'react';import{createRoot}from'react-dom/client';
import{TypographyProvider}from'./text/Typography';import{normalizeTextStyleIds}from'./text/textIds';
import DocumentViewer from'./components/DocumentViewer';import{Modal}from'./components/Modal';import Editor from'./editor/Editor';
import type{PortfolioData}from'./types';import type{PortfolioStorage}from'./editor/storage';import initialData from'./content/portfolio.json';
import'./styles/theme.css';import'./styles/main.css';
const baseline=normalizeTextStyleIds(initialData as PortfolioData);baseline.copy={...baseline.copy,documentPage:'Page {page}'};baseline.textStyles=baseline.textStyles?.filter(item=>item.id!=='copy--documentPage');
const storage:PortfolioStorage={kind:'local',open:async()=>baseline,save:async()=>{},upload:async()=>'',exportData:async()=>{throw Error('unused')},importData:async()=>{throw Error('unused')}};
function App(){const[data,setData]=useState(baseline),[form,setForm]=useState(false),[editing,setEditing]=useState(false);return <TypographyProvider data={data} editing={editing} onChange={setData}><button onClick={()=>setEditing(!editing)}>Toggle editing</button><button onClick={()=>setForm(true)}>Open full editor</button><DocumentViewer resource={{id:'fixture-document',title:'PDF fixture',category:'Test document',kind:'pdf',src:'assets/fixture-pages.pdf'}}/>{form&&<Modal title="Full editor" onClose={()=>setForm(false)}><Editor data={data} savedData={baseline} storage={storage} onChange={setData} onExit={()=>setForm(false)} onPreview={()=>setForm(false)}/></Modal>}</TypographyProvider>};createRoot(document.getElementById('root')!).render(<App/>);`,
      );
      server = await createServer({
        configFile: false,
        root: fixture,
        publicDir: path.join(repository, "public"),
        cacheDir: path.join(fixture, "node_modules/.vite"),
        plugins: [react(), pdfAssets()],
        logLevel: "silent",
        server: { host: "127.0.0.1", port: 0, fs: { allow: [repository] } },
      });
      await server.listen();
      const address = server.httpServer!.address();
      assert.ok(address && typeof address !== "string");
      const page = await browser.newPage({
        viewport: { width: 1280, height: 1000 },
        reducedMotion: "reduce",
      });
      const errors: string[] = [];
      page.on("pageerror", (error) => errors.push(error.message));
      await page.route("**/assets/fixture-pages.pdf", (route) =>
        route.fulfill({
          contentType: "application/pdf",
          body: threePagesPdf(),
        }),
      );
      await page.goto(`http://127.0.0.1:${address.port}/`);
      const select = page.locator("#document-page-select"),
        pencil = page.locator('[data-inline-text-id="copy--documentPage"]');
      await expect(select.locator("option")).toHaveCount(3);
      await expect(select).toHaveAccessibleName("Document page");
      await expect(pencil).toHaveCount(0);
      await page
        .getByRole("button", { name: "Toggle editing", exact: true })
        .click();
      await expect(pencil).toHaveAccessibleName("Edit text: Page 1");
      await select.selectOption("2");
      await expect(pencil).toHaveAccessibleName("Edit text: Page 2");
      await pencil.click();
      const panel = page.getByRole("dialog", {
        name: "Edit displayed text",
        exact: true,
      });
      await expect(panel.getByLabel("Text", { exact: true })).toHaveValue(
        "Page {page}",
      );
      await panel.getByLabel("Text", { exact: true }).fill("Sheet {page}");
      await panel.getByLabel("Text size (%)", { exact: true }).fill("175");
      await panel
        .getByRole("button", { name: "Apply to draft", exact: true })
        .click();
      await expect(select).toHaveValue("2");
      await expect(select).toHaveAttribute("style", /1\.75em/);
      await expect(pencil).toHaveAccessibleName("Edit text: Sheet 2");
      await expect(select).toHaveAccessibleName("Document page");
      await pencil.click();
      await panel
        .getByRole("button", { name: "Delete text", exact: true })
        .click();
      await expect(select).toBeHidden();
      await expect(pencil).toHaveCount(0);
      await expect(
        page.locator('label[for="document-page-select"]'),
      ).toHaveText("Document page");
      await page
        .getByRole("button", { name: "Next document page", exact: true })
        .click();
      await expect(select).toHaveValue("3");
      await expect(
        page.getByRole("button", { name: "Next document page", exact: true }),
      ).toBeDisabled();
      await page
        .getByRole("button", { name: "Previous document page", exact: true })
        .click();
      await expect(select).toHaveValue("2");
      await page
        .getByRole("button", { name: "Open full editor", exact: true })
        .click();
      await page
        .getByRole("navigation", { name: "Editable sections" })
        .getByRole("button", { name: "Website text", exact: true })
        .click();
      const copyField = page.locator("#editor-copy-documentPage");
      await expect(copyField).toHaveValue("");
      await copyField.fill("Page {page}");
      await page.keyboard.press("Escape");
      await expect(select).toBeVisible();
      await expect(select).toHaveAccessibleName("Document page");
      await expect(pencil).toHaveAccessibleName("Edit text: Page 2");
      await page
        .getByRole("button", { name: "Toggle editing", exact: true })
        .click();
      await expect(pencil).toHaveCount(0);
      assert.deepEqual(errors, []);
    } finally {
      await browser.close();
      await server?.close();
      assert.ok(
        within(path.resolve(parent), path.resolve(fixture)) &&
          path.basename(fixture).startsWith("document-inline-"),
      );
      await fs.rm(fixture, { recursive: true, force: true });
    }
  },
);
