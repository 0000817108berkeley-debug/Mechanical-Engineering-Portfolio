import assert from "node:assert/strict";
import { test } from "node:test";
import { promises as fs } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import type { AddressInfo } from "node:net";
import { createServer, type ViteDevServer } from "vite";
import react from "@vitejs/plugin-react";
import { chromium, expect, type Browser } from "@playwright/test";
import { localEditorPlugin } from "../server/local-editor";

test(
  "Vite JSON HMR refreshes clean views and preserves drafts through public preview",
  { timeout: 60_000 },
  async () => {
    const root = fileURLToPath(new URL("../", import.meta.url));
    const fixtureParent = path.join(root, ".local");
    await fs.mkdir(fixtureParent, { recursive: true });
    const fixture = await fs.mkdtemp(
      path.join(fixtureParent, "portfolio-hmr-test-"),
    );
    let server: ViteDevServer | undefined;
    let browser: Browser | undefined;
    try {
      await fs.mkdir(path.join(fixture, "hooks"));
      for (const filename of ["usePortfolioData.ts", "portfolioState.ts"])
        await fs.copyFile(
          path.join(root, "src/hooks", filename),
          path.join(fixture, "hooks", filename),
        );
      await fs.copyFile(
        path.join(root, "src/types.ts"),
        path.join(fixture, "types.ts"),
      );
      await fs.mkdir(path.join(fixture, "text"));
      await fs.copyFile(
        path.join(root, "src/text/textIds.ts"),
        path.join(fixture, "text/textIds.ts"),
      );
      const original = JSON.parse(
        await fs.readFile(
          path.join(root, "src/content/portfolio.json"),
          "utf8",
        ),
      );
      const sourcePath = path.join(fixture, "portfolio.json");
      const writeSnapshot = (name: string) =>
        fs.writeFile(
          sourcePath,
          JSON.stringify({
            ...original,
            profile: { ...original.profile, name },
          }),
        );
      await writeSnapshot("Initial fixture");
      await fs.writeFile(
        path.join(fixture, "index.html"),
        '<!doctype html><html><body><div id="root"></div><script type="module" src="/main.tsx"></script></body></html>',
      );
      await fs.writeFile(
        path.join(fixture, "main.tsx"),
        `import { createRoot } from 'react-dom/client'; import App from './App'; createRoot(document.getElementById('root')!).render(<App />);`,
      );
      await fs.writeFile(
        path.join(fixture, "App.tsx"),
        `
      import { useState } from 'react';
      import source from './portfolio.json';
      import type { PortfolioData } from './types';
      import { usePortfolioData } from './hooks/usePortfolioData';
      export default function App() {
        const { data, savedData, setData, acceptSaved, dirty, conflict } = usePortfolioData(source as PortfolioData);
        const [preview, setPreview] = useState(false);
        return <main><p data-testid="name">{data.profile.name}</p><p data-testid="saved">{savedData.profile.name}</p>
          <p data-testid="dirty">{String(dirty)}</p><p data-testid="conflict">{String(conflict)}</p>
          {preview ? <p>Public preview</p> : <input aria-label="Draft name" value={data.profile.name} onChange={event => setData({ ...data, profile: { ...data.profile, name: event.target.value } })} />}
          <button onClick={() => setPreview(!preview)}>Toggle preview</button>
          <button onClick={() => acceptSaved(source as PortfolioData)}>Load editor session</button>
          <button onClick={() => setData(savedData)}>Discard draft</button>
        </main>;
      }
    `,
      );
      server = await createServer({
        configFile: false,
        root: fixture,
        cacheDir: path.join(fixture, ".vite"),
        plugins: [react()],
        logLevel: "error",
        server: { host: "127.0.0.1", port: 0, fs: { allow: [root] } },
      });

      await server.listen();
      const port = (server.httpServer!.address() as AddressInfo).port;
      browser = await chromium.launch({ channel: "chrome", headless: true });
      const page = await browser.newPage();
      await page.goto(`http://127.0.0.1:${port}`);
      await expect(page.getByTestId("name")).toHaveText("Initial fixture");
      await writeSnapshot("Disk revision one");
      await expect(page.getByTestId("name")).toHaveText("Disk revision one");
      await expect(page.getByTestId("dirty")).toHaveText("false");
      await page
        .getByRole("textbox", { name: "Draft name" })
        .fill("Unsaved browser draft");
      await expect(page.getByTestId("dirty")).toHaveText("true");
      await writeSnapshot("Disk revision two");
      await expect(page.getByTestId("saved")).toHaveText("Disk revision two");
      await expect(page.getByTestId("name")).toHaveText(
        "Unsaved browser draft",
      );
      await expect(page.getByTestId("conflict")).toHaveText("true");
      await page.getByRole("button", { name: "Toggle preview" }).click();
      await expect(page.getByText("Public preview")).toBeVisible();
      assert.equal(
        await page.evaluate(() =>
          window.dispatchEvent(new Event("beforeunload", { cancelable: true })),
        ),
        false,
      );
      await page.getByRole("button", { name: "Load editor session" }).click();
      await expect(page.getByTestId("name")).toHaveText(
        "Unsaved browser draft",
      );
      await page.getByRole("button", { name: "Discard draft" }).click();
      await expect(page.getByTestId("name")).toHaveText("Disk revision two");
      await expect(page.getByTestId("dirty")).toHaveText("false");
      await expect(page.getByTestId("conflict")).toHaveText("false");
      assert.equal(
        await page.evaluate(() =>
          window.dispatchEvent(new Event("beforeunload", { cancelable: true })),
        ),
        true,
      );
    } finally {
      await browser?.close();
      await server?.close();
      // Only this test's explicitly created directory is eligible for recursive removal.
      assert.equal(
        path.dirname(path.resolve(fixture)),
        path.resolve(fixtureParent),
      );
      assert(path.basename(fixture).startsWith("portfolio-hmr-test-"));
      await fs.rm(fixture, { recursive: true, force: true });
    }
  },
);

test(
  "open content viewers follow full-app JSON HMR and respect hidden/sample metadata",
  { timeout: 60_000 },
  async () => {
    const root = fileURLToPath(new URL("../", import.meta.url));
    const fixtureParent = path.join(root, ".local");
    await fs.mkdir(fixtureParent, { recursive: true });
    const fixture = await fs.mkdtemp(
      path.join(fixtureParent, "portfolio-hmr-app-test-"),
    );
    let server: ViteDevServer | undefined;
    let browser: Browser | undefined;
    try {
      // Exercise the real application/controller, not a second implementation of
      // its selection logic. Only the copied fixture JSON is changed below.
      await fs.cp(path.join(root, "src"), path.join(fixture, "src"), {
        recursive: true,
      });
      await fs.copyFile(
        path.join(root, "index.html"),
        path.join(fixture, "index.html"),
      );
      const sourcePath = path.join(fixture, "src/content/portfolio.json");
      const data = JSON.parse(await fs.readFile(sourcePath, "utf8"));
      const writeSnapshot = () =>
        fs.writeFile(sourcePath, JSON.stringify(data));
      data.textStyles = [];
      data.copy = {};
      await writeSnapshot();
      server = await createServer({
        configFile: false,
        root: fixture,
        publicDir: path.join(root, "public"),
        cacheDir: path.join(fixture, ".vite"),
        plugins: [react(), localEditorPlugin()],
        logLevel: "error",
        server: { host: "127.0.0.1", port: 0, fs: { allow: [root] } },
      });
      await server.listen();
      const port = (server.httpServer!.address() as AddressInfo).port;
      browser = await chromium.launch({ channel: "chrome", headless: true });
      const page = await browser.newPage({
        viewport: { width: 1440, height: 1000 },
        reducedMotion: "reduce",
      });
      const pageErrors: string[] = [];
      page.on("pageerror", (error) => pageErrors.push(error.message));
      await page.goto(`http://127.0.0.1:${port}`);
      await expect(page.locator(".intro-title h1")).toContainText(
        data.profile.name,
      );
      data.profile.name = "Clean source profile";
      await writeSnapshot();
      await expect(
        page.getByRole("heading", { name: "Clean source profile." }),
      ).toBeVisible();
      await page
        .getByRole("button", { name: "Developer Mode", exact: true })
        .click();
      const editor = page.getByRole("dialog");
      await expect(
        editor.getByRole("button", { name: "Save changes", exact: true }),
      ).toBeEnabled();
      await editor
        .getByLabel("Name", { exact: true })
        .fill("Unsaved local draft");
      await editor
        .getByRole("button", { name: "Preview public view", exact: true })
        .click();
      await expect(
        page.getByRole("heading", { name: "Unsaved local draft." }),
      ).toBeVisible();
      data.profile.name = "Updated saved profile";
      await writeSnapshot();
      await expect(page.locator(".content-sync-notice")).toBeVisible();
      await expect(
        page.getByRole("heading", { name: "Unsaved local draft." }),
      ).toBeVisible();
      await page
        .getByRole("button", { name: "Return to editing", exact: true })
        .click();
      await expect(editor.getByLabel("Name", { exact: true })).toHaveValue(
        "Unsaved local draft",
      );
      await editor
        .getByRole("button", { name: "Discard changes", exact: true })
        .click();
      await editor
        .getByRole("button", { name: "Discard unsaved changes", exact: true })
        .click();
      await expect(editor.getByLabel("Name", { exact: true })).toHaveValue(
        "Updated saved profile",
      );
      await editor
        .getByRole("button", { name: "Exit Developer Mode", exact: true })
        .click();
      await expect(
        page.getByRole("heading", { name: "Updated saved profile." }),
      ).toBeVisible();
      await page.locator(".course-block").filter({ hasText: "ME 132" }).click();
      await expect(page.locator("dialog h2")).toContainText("ME 132");
      const semester = data.semesters.find(
        (entry: { courses: { code: string }[] }) =>
          entry.courses.some((course) => course.code === "ME 132"),
      );
      const course = semester.courses.find(
        (entry: { code: string }) => entry.code === "ME 132",
      );
      course.title = "Updated course title";
      course.description = "Updated while this course viewer remains open.";
      await writeSnapshot();
      await expect(page.locator("dialog h2")).toContainText(
        "Updated course title",
      );
      await expect(
        page.getByText("Updated while this course viewer remains open."),
      ).toBeVisible();
      course.hidden = true;
      await writeSnapshot();
      await expect(page.locator("dialog")).toHaveCount(0);
      await expect(
        page.locator(".course-block").filter({ hasText: "ME 132" }),
      ).toHaveCount(0);
      course.hidden = false;
      await writeSnapshot();
      await expect(
        page.locator(".course-block").filter({ hasText: "ME 132" }),
      ).toBeVisible();
      await expect(page.locator("dialog")).toHaveCount(0);

      await page
        .locator(".work-row")
        .first()
        .getByRole("button", { name: "Supporting materials" })
        .click();
      await expect(page.locator("dialog h2")).toHaveText(
        data.work[0].organization,
      );
      data.work[0].organization = "Updated organization";
      data.work[0].role = "Updated role in an open work viewer";
      await writeSnapshot();
      await expect(page.locator("dialog h2")).toHaveText(
        "Updated organization",
      );
      await expect(
        page.locator("dialog").getByText("Updated role in an open work viewer"),
      ).toBeVisible();
      data.work[0].hidden = true;
      await writeSnapshot();
      await expect(page.locator("dialog")).toHaveCount(0);
      await expect(
        page.locator(".work-row").filter({ hasText: "Updated organization" }),
      ).toHaveCount(0);
      data.work[0].hidden = false;
      await writeSnapshot();
      await expect(
        page.locator(".work-row").filter({ hasText: "Updated organization" }),
      ).toBeVisible();
      await expect(page.locator("dialog")).toHaveCount(0);

      await page
        .locator(".project-tile")
        .filter({ hasText: data.projects[0].title })
        .click();
      await expect(page.locator("dialog h2")).toHaveText(
        data.projects[0].title,
      );
      data.projects[0].hidden = true;
      await writeSnapshot();
      await expect(page.locator("dialog")).toHaveCount(0);
      data.projects[0].hidden = false;
      await writeSnapshot();
      await expect(
        page
          .locator(".project-tile")
          .filter({ hasText: data.projects[0].title }),
      ).toBeVisible();
      await expect(page.locator("dialog")).toHaveCount(0);

      await page
        .locator(".feature-tile")
        .filter({ hasText: data.veterans.title })
        .click();
      await expect(page.locator("dialog h2")).toHaveText(data.veterans.title);
      data.veterans.title = "Updated service project";
      data.veterans.category = "Updated project category";
      await writeSnapshot();
      await expect(page.locator("dialog h2")).toHaveText(
        "Updated service project",
      );
      await expect(
        page
          .locator(".feature-tile")
          .filter({ hasText: "Updated service project" }),
      ).toContainText("Updated project category");
      data.veterans.hidden = true;
      await writeSnapshot();
      await expect(page.locator("dialog")).toHaveCount(0);
      await expect(
        page
          .locator(".feature-tile")
          .filter({ hasText: "Updated service project" }),
      ).toHaveCount(0);
      data.veterans.hidden = false;
      data.veterans.sample = true;
      data.profile.photo.hidden = true;
      data.profile.photo.location = "Hidden fixture photograph location";
      await writeSnapshot();
      await expect(
        page
          .locator(".feature-tile")
          .filter({ hasText: "Updated service project" }),
      ).toBeVisible();
      await expect(page.locator("dialog")).toHaveCount(0); // Restoring visibility must not reopen a dismissed viewer.
      await expect(page.locator("#summary")).not.toContainText(
        "Hidden fixture photograph location",
      );
      await page
        .locator(".feature-tile")
        .filter({ hasText: "Updated service project" })
        .click();
      await expect(page.locator("dialog h2")).toHaveText(
        "Updated service project",
      );
      data.settings.showPlaceholders = false;
      data.profile.photo.hidden = false;
      data.profile.photo.sample = true;
      await writeSnapshot();
      await expect(page.locator("dialog")).toHaveCount(0);
      await expect(
        page
          .locator(".feature-tile")
          .filter({ hasText: "Updated service project" }),
      ).toHaveCount(0);
      await expect(page.locator("#summary")).not.toContainText(
        "Hidden fixture photograph location",
      );
      assert.deepEqual(pageErrors, []);
    } finally {
      await browser?.close();
      await server?.close();
      assert.equal(
        path.dirname(path.resolve(fixture)),
        path.resolve(fixtureParent),
      );
      assert(path.basename(fixture).startsWith("portfolio-hmr-app-test-"));
      await fs.rm(fixture, { recursive: true, force: true });
    }
  },
);
