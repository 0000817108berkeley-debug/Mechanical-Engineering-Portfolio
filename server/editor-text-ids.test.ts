import assert from "node:assert/strict";
import { test } from "node:test";
import { promises as fs } from "node:fs";
import path from "node:path";
import { chromium, expect } from "@playwright/test";
import react from "@vitejs/plugin-react";
import { createServer, type ViteDevServer } from "vite";
import { within } from "./local-editor";

test(
  "legacy text recovery, independent keys, and large collections preserve edits and focus",
  { timeout: 60_000 },
  async () => {
    const repository = process.cwd(),
      parent = path.join(repository, ".local");
    await fs.mkdir(parent, { recursive: true });
    const directory = await fs.mkdtemp(path.join(parent, "editor-text-ids-"));
    const browser = await chromium.launch({
      channel: "chrome",
      headless: true,
    });
    let server: ViteDevServer | undefined;
    try {
      await fs.cp(path.join(repository, "src"), path.join(directory, "src"), {
        recursive: true,
      });
      await fs.writeFile(
        path.join(directory, "index.html"),
        '<!doctype html><html><head><title>Text IDs fixture</title></head><body><div id="root"></div><script type="module" src="/src/ids-fixture.tsx"></script></body></html>',
      );
      await fs.writeFile(
        path.join(directory, "src/ids-fixture.tsx"),
        `
import { createRoot } from "react-dom/client";
import { FieldText, TypographyProvider } from "./text/Typography";
import { EditorTextProvider, TextStyleControls, TextRecovery } from "./editor/TextStyleControls";
import { usePortfolioData } from "./hooks/usePortfolioData";
import { validatePortfolio } from "./editor/schema";
import source from "./content/portfolio.json";
import type { PortfolioData } from "./types";
import "./styles/theme.css";
import "./editor/editor.css";
const initial = structuredClone(source) as PortfolioData;
delete initial.textStyleVersion;
initial.projects = [{ ...initial.projects[0], id: "a", blocks: [{ id: "b", type: "text", title: "Nested block title", text: "Content" }] }, { ...initial.projects[0], id: "a--blocks--b", title: "Separate project title", blocks: [] }];
initial.textStyles = [{ id: "projects--a--blocks--b--title", text: "Preserved ambiguous wording", scale: 200, hidden: true }];
const stored = sessionStorage.getItem("fixture-content");
const sourceData = stored ? JSON.parse(stored) as PortfolioData : initial;
function Fixture() {
  const { data, setData } = usePortfolioData(sourceData);
  return <TypographyProvider data={data}><EditorTextProvider data={data} onChange={setData}>
    <div data-testid="nested"><FieldText object={data.projects[0].blocks[0]} field="title" /></div>
    <div data-testid="other"><FieldText object={data.projects[1]} field="title" /></div>
    <TextStyleControls path={["projects", 0, "blocks", 0, "title"]} field={{kind:"string"}} label="Nested title" />
    <TextStyleControls path={["projects", 1, "title"]} field={{kind:"string"}} label="Other title" />
    <button onClick={() => { validatePortfolio(data); sessionStorage.setItem("fixture-content", JSON.stringify(data)); }}>Persist fixture</button>
    <TextRecovery />
  </EditorTextProvider></TypographyProvider>;
}
createRoot(document.getElementById("root")!).render(<Fixture />);
`,
      );
      server = await createServer({
        configFile: false,
        root: directory,
        cacheDir: path.join(directory, "node_modules/.vite"),
        plugins: [react()],
        logLevel: "silent",
        server: { host: "127.0.0.1", port: 0, fs: { allow: [repository] } },
      });
      await server.listen();
      const address = server.httpServer!.address();
      assert(address && typeof address !== "string");
      const page = await browser.newPage({
        viewport: { width: 1200, height: 1000 },
      });
      const errors: string[] = [];
      page.on("pageerror", (error) => errors.push(error.message));
      await page.goto(`http://127.0.0.1:${address.port}`);
      await expect(page.getByTestId("nested")).toHaveText("Nested block title");
      await expect(page.getByTestId("other")).toHaveText(
        "Separate project title",
      );
      const recovery = page
        .locator("details")
        .filter({ hasText: "Ambiguous legacy text target" });
      await recovery.locator("summary").click();
      await expect(recovery).toContainText("matched more than one field");
      await expect(recovery.getByRole("textbox")).toHaveValue(
        "Preserved ambiguous wording",
      );
      await page
        .getByRole("spinbutton", {
          name: "Nested title text size (%)",
          exact: true,
        })
        .fill("150");
      await expect(page.getByTestId("nested").locator("span")).toHaveCSS(
        "font-size",
        "24px",
      );
      await expect(page.getByTestId("other").locator("span")).toHaveCSS(
        "font-size",
        "16px",
      );
      await page
        .getByRole("checkbox", { name: "Hide Other title text", exact: true })
        .check();
      await expect(page.getByTestId("other")).toBeEmpty();
      await expect(page.getByTestId("nested")).toHaveText("Nested block title");
      await page
        .getByRole("button", { name: "Persist fixture", exact: true })
        .click();
      await page.reload();
      await expect(page.getByTestId("nested").locator("span")).toHaveCSS(
        "font-size",
        "24px",
      );
      await expect(page.getByTestId("other")).toBeEmpty();
      await expect(
        page.getByRole("spinbutton", {
          name: "Nested title text size (%)",
          exact: true,
        }),
      ).toHaveValue("150");
      await recovery.locator("summary").click();
      await expect(recovery.getByRole("textbox")).toHaveValue(
        "Preserved ambiguous wording",
      );
      const storedData = await page.evaluate(() =>
        JSON.parse(sessionStorage.getItem("fixture-content")!),
      );
      assert.equal(storedData.textStyleVersion, 2);
      assert.equal(
        storedData.textStyles.filter(
          (entry: { unresolvedTarget?: string }) => entry.unresolvedTarget,
        ).length,
        1,
      );
      await page.evaluate((data) => {
        data.textStyles = Array.from({ length: 5000 }, (_, index) => ({
          id: `recovery-test-${index}`,
          text: `Stored wording ${index}`,
          scale: 110,
        }));
        sessionStorage.setItem("fixture-content", JSON.stringify(data));
      }, storedData);
      await page.reload();
      await expect(page.locator("details")).toHaveCount(5000);
      await expect(page.locator(".editor-text-recovery textarea")).toHaveCount(
        0,
      );
      assert(
        (await page.locator("*").count()) < 12000,
        "Closed recovery rows must not mount thousands of hidden forms",
      );
      const first = page.locator("details").nth(0);
      const second = page.locator("details").nth(1);
      await first.locator("summary").click();
      await second.locator("summary").click();
      const firstText = first.getByRole("textbox");
      await firstText.evaluate((element) =>
        element.setAttribute("data-identity", "same-recovery-input"),
      );
      await firstText.fill("First typed value");
      await expect(firstText).toBeFocused();
      await firstText.evaluate((element) =>
        (element as HTMLTextAreaElement).setSelectionRange(6, 11),
      );
      await firstText.pressSequentially("new");
      await expect(firstText).toHaveValue("First new value");
      await expect(firstText).toBeFocused();
      await expect(firstText).toHaveAttribute(
        "data-identity",
        "same-recovery-input",
      );
      assert.equal(
        await firstText.evaluate(
          (element) => (element as HTMLTextAreaElement).selectionStart,
        ),
        9,
      );
      assert.equal(
        await first.evaluate((element) => (element as HTMLDetailsElement).open),
        true,
      );
      assert.equal(
        await second.evaluate(
          (element) => (element as HTMLDetailsElement).open,
        ),
        true,
      );
      await second.getByRole("checkbox").check();
      await expect(firstText).toHaveValue("First new value");
      await first.locator("summary").click();
      await expect(first.getByRole("textbox")).toHaveCount(0);
      await first.locator("summary").click();
      await expect(first.getByRole("textbox")).toHaveValue("First new value");
      await expect(second.getByRole("checkbox")).toBeChecked();
      assert.deepEqual(errors, []);
    } finally {
      await browser.close();
      await server?.close();
      assert(
        within(parent, directory) &&
          path.basename(directory).startsWith("editor-text-ids-"),
      );
      await fs.rm(directory, { recursive: true, force: true });
    }
  },
);
