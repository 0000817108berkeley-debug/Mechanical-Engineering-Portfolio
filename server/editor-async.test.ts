import assert from "node:assert/strict";
import { test } from "node:test";
import { promises as fs } from "node:fs";
import path from "node:path";
import { chromium, expect } from "@playwright/test";
import react from "@vitejs/plugin-react";
import { createServer, type ViteDevServer } from "vite";
import { within } from "./local-editor";

const harness = [
  'import { useEffect, useState } from "react";',
  'import { createRoot } from "react-dom/client";',
  'import Editor from "./editor/Editor";',
  'import type { PortfolioStorage } from "./editor/storage";',
  'import type { PortfolioData } from "./types";',
  'import { usePortfolioData } from "./hooks/usePortfolioData";',
  'import initialData from "./content/portfolio.json";',
  'import "./styles/theme.css";',
  "let disk = structuredClone(initialData) as PortfolioData;",
  'const controller = { upload: undefined as undefined | (() => void), import: undefined as undefined | (() => void), save: undefined as undefined | (() => void), refresh: undefined as undefined | ((action: "name" | "reorder" | "remove") => void) };',
  "Object.assign(window, { delayedStorage: controller });",
  "const storage: PortfolioStorage = {",
  '  kind: "hosted",',
  "  open: async () => structuredClone(disk),",
  '  upload: () => new Promise(resolve => { controller.upload = () => resolve("assets/nature/forest.jpg"); }),',
  '  importData: () => new Promise(resolve => { controller.import = () => { const imported = structuredClone(disk); imported.profile.name = "Stale imported snapshot"; resolve(imported); }; }),',
  "  save: data => new Promise(resolve => { controller.save = () => { disk = structuredClone(data); resolve(); }; }),",
  '  exportData: async data => ({ format: "kevin-yi-portfolio", version: 1, data, assets: {} }),',
  "};",
  "function App() {",
  "  const [source, setSource] = useState(initialData as PortfolioData);",
  "  const { data, savedData, setData, acceptSaved } = usePortfolioData(source);",
  '  useEffect(() => { controller.refresh = action => { disk = structuredClone(disk); if (action === "name") disk.profile.name = "Saved source refreshed during upload"; if (action === "reorder") disk.projects.reverse(); if (action === "remove") disk.projects.splice(0, 1); setSource(structuredClone(disk)); }; }, []);',
  "  const [opened, setOpened] = useState(true);",
  '  return <><button data-testid="close" onClick={() => setOpened(false)}>Close editor fixture</button><output data-testid="saved-name">{savedData.profile.name}</output>',
  '    {opened ? <Editor data={data} savedData={savedData} onChange={setData} onSaved={acceptSaved} storage={storage} onExit={() => setOpened(false)} onPreview={() => setOpened(false)} /> : <button data-testid="reopen" onClick={() => setOpened(true)}>Reopen editor</button>}</>;',
  "}",
  'createRoot(document.getElementById("root")!).render(<App />);',
].join("\n");

test(
  "stale upload/import completions cannot replace a reopened draft; save still acknowledges disk state",
  { timeout: 60_000 },
  async () => {
    const repository = process.cwd();
    const fixtureParent = path.join(repository, ".local");
    await fs.mkdir(fixtureParent, { recursive: true });
    const fixture = await fs.mkdtemp(path.join(fixtureParent, "editor-async-"));
    let server: ViteDevServer | undefined;
    const browser = await chromium.launch({
      channel: "chrome",
      headless: true,
    });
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
        '<!doctype html><html lang="en"><head><meta charset="utf-8"></head><body><div id="root"></div><script type="module" src="/src/async-fixture.tsx"></script></body></html>',
      );
      await fs.writeFile(
        path.join(fixture, "src", "async-fixture.tsx"),
        harness,
      );
      server = await createServer({
        configFile: false,
        root: fixture,
        cacheDir: path.join(fixture, "node_modules", ".vite"),
        plugins: [react()],
        logLevel: "silent",
        server: {
          host: "127.0.0.1",
          port: 5195,
          strictPort: true,
          fs: { allow: [fixture, path.join(repository, "node_modules")] },
        },
      });
      await server.listen();
      const page = await browser.newPage({
        viewport: { width: 1440, height: 1000 },
        reducedMotion: "reduce",
      });
      const errors: string[] = [];
      page.on("pageerror", (error) => errors.push(error.message));
      await page.goto("http://127.0.0.1:5195/");
      await expect(page.locator("#editor-profile-name")).toBeEnabled();
      await expect(page.locator(".editor-intro")).toContainText(
        "Signed-in editing",
      );
      await expect(page.locator(".editor-intro")).not.toContainText(
        "Repository files",
      );
      const originalName = await page
        .locator("#editor-profile-name")
        .inputValue();
      const originalPhoto = await page
        .locator("#editor-profile-photo-src")
        .inputValue();
      const reopen = async (name: string) => {
        await page.getByTestId("close").click();
        await page.getByTestId("reopen").click();
        await expect(page.locator("#editor-profile-name")).toBeEnabled();
        await page.locator("#editor-profile-name").fill(name);
      };
      const release = async (operation: "upload" | "import" | "save") => {
        await page.evaluate((kind) => {
          const controller = (
            window as unknown as { delayedStorage: Record<string, () => void> }
          ).delayedStorage;
          controller[kind]();
        }, operation);
        // Allow both the promise completion and React's queued render to finish.
        await page.evaluate(
          () =>
            new Promise<void>((resolve) =>
              requestAnimationFrame(() =>
                requestAnimationFrame(() => resolve()),
              ),
            ),
        );
      };
      const discard = async () => {
        await page
          .getByRole("button", { name: "Discard changes", exact: true })
          .click();
        await page
          .getByRole("button", { name: "Discard unsaved changes", exact: true })
          .click();
        await expect(page.locator("#editor-profile-name")).toHaveValue(
          originalName,
        );
      };
      const photo = page
        .locator(".editor-object")
        .filter({ has: page.locator("#editor-profile-photo-src") });
      await photo.locator(":scope > summary").click();
      await photo.getByLabel("Upload image", { exact: true }).setInputFiles({
        name: "test.png",
        mimeType: "image/png",
        buffer: Buffer.from(
          "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+aD9sAAAAASUVORK5CYII=",
          "base64",
        ),
      });
      await expect(page.locator("#editor-profile-name")).toBeDisabled();
      await reopen("New draft after upload close");
      await release("upload");
      await expect(page.locator("#editor-profile-name")).toHaveValue(
        "New draft after upload close",
      );
      await expect(page.locator("#editor-profile-photo-src")).toHaveValue(
        originalPhoto,
      );
      await discard();
      await page
        .locator('.editor-toolbar input[type="file"]')
        .setInputFiles(path.join(fixture, "src", "content", "portfolio.json"));
      await page.waitForFunction(() =>
        Boolean(
          (window as unknown as { delayedStorage: { import?: () => void } })
            .delayedStorage.import,
        ),
      );
      await reopen("New draft after import close");
      await release("import");
      await expect(page.locator("#editor-profile-name")).toHaveValue(
        "New draft after import close",
      );
      await discard();
      await page
        .locator("#editor-profile-name")
        .fill("Save acknowledged after close");
      await page
        .getByRole("button", { name: "Save changes", exact: true })
        .click();
      await expect(page.locator("#editor-profile-name")).toBeDisabled();
      await reopen("New draft after save close");
      await release("save");
      await expect(page.getByTestId("saved-name")).toHaveText(
        "Save acknowledged after close",
      );
      await expect(page.locator("#editor-profile-name")).toHaveValue(
        "New draft after save close",
      );
      await page
        .getByRole("button", { name: "Discard changes", exact: true })
        .click();
      await page
        .getByRole("button", { name: "Discard unsaved changes", exact: true })
        .click();
      const uploadImage = {
        name: "new.png",
        mimeType: "image/png",
        buffer: Buffer.from(
          "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+aD9sAAAAASUVORK5CYII=",
          "base64",
        ),
      };
      // A changed source prop is the same reducer transition triggered by JSON HMR.
      const refresh = async (action: "name" | "reorder" | "remove") =>
        page.evaluate((action) => {
          (
            window as unknown as {
              delayedStorage: { refresh: (action: string) => void };
            }
          ).delayedStorage.refresh(action);
        }, action);
      await photo.locator(":scope > summary").click();
      await photo
        .getByLabel("Upload image", { exact: true })
        .setInputFiles(uploadImage);
      await expect(page.locator("#editor-profile-name")).toBeDisabled();
      await refresh("name");
      await expect(page.locator("#editor-profile-name")).toHaveValue(
        "Saved source refreshed during upload",
      );
      await release("upload");
      await expect(page.locator("#editor-profile-name")).toHaveValue(
        "Saved source refreshed during upload",
      );
      await expect(page.locator("#editor-profile-photo-src")).toHaveValue(
        "assets/nature/forest.jpg",
      );
      await page
        .getByRole("button", { name: "Discard changes", exact: true })
        .click();
      await page
        .getByRole("button", { name: "Discard unsaved changes", exact: true })
        .click();
      await page
        .getByRole("navigation", { name: "Editable sections" })
        .getByRole("button", { name: "University Projects", exact: true })
        .click();
      const projectEntries = page.locator(
        '[data-sortable-path="projects"] > .editor-sortable-row',
      );
      const projectId = await projectEntries
        .first()
        .getAttribute("data-sortable-key");
      const project = page.locator(
        '[data-sortable-path="projects"] > [data-sortable-key="' +
          projectId +
          '"]',
      );
      await project.locator(":scope > details > summary").click();
      await project
        .getByLabel("Upload cover image", { exact: true })
        .setInputFiles(uploadImage);
      await refresh("reorder");
      await expect(projectEntries.last()).toHaveAttribute(
        "data-sortable-key",
        projectId!,
      );
      await release("upload");
      await expect(project.locator('input[id$="-cover"]')).toHaveValue(
        "assets/nature/forest.jpg",
      );
      await page
        .getByRole("button", { name: "Discard changes", exact: true })
        .click();
      await page
        .getByRole("button", { name: "Discard unsaved changes", exact: true })
        .click();
      const remainingCover = await projectEntries
        .nth(1)
        .locator('input[id$="-cover"]')
        .inputValue();
      await projectEntries
        .first()
        .locator(":scope > details > summary")
        .click();
      await projectEntries
        .first()
        .getByLabel("Upload cover image", { exact: true })
        .setInputFiles(uploadImage);
      const removedId = await projectEntries
        .first()
        .getAttribute("data-sortable-key");
      await refresh("remove");
      await expect(
        page.locator(
          '[data-sortable-path="projects"] > [data-sortable-key="' +
            removedId +
            '"]',
        ),
      ).toHaveCount(0);
      await release("upload");
      await expect(page.getByRole("alert")).toContainText(
        "upload target changed or was removed",
      );
      await expect(
        projectEntries.first().locator('input[id$="-cover"]'),
      ).toHaveValue(remainingCover);
      await page
        .getByRole("button", { name: "Save changes", exact: true })
        .click();
      await release("save");
      await expect(page.locator(".editor-feedback")).toContainText(
        "Portfolio changes saved.",
      );
      await expect(page.locator(".editor-feedback")).not.toContainText(
        "src/content",
      );
      assert.deepEqual(errors, []);
      await page.close();
    } finally {
      await browser.close();
      await server?.close();
      assert.ok(
        within(path.resolve(fixtureParent), path.resolve(fixture)) &&
          path.basename(fixture).startsWith("editor-async-"),
      );
      await fs.rm(fixture, { recursive: true, force: true });
    }
  },
);
