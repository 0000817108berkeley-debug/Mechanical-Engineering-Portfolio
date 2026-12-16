import assert from "node:assert/strict";
import { test } from "node:test";
import { promises as fs } from "node:fs";
import path from "node:path";
import { chromium, expect } from "@playwright/test";
import react from "@vitejs/plugin-react";
import { createServer, type ViteDevServer } from "vite";
import { localEditorPlugin, within } from "./local-editor";

test(
  "editor and inline panels recover from network and render failures without losing their parent-owned draft",
  { timeout: 60_000 },
  async () => {
    const repository = process.cwd();
    const parent = path.join(repository, ".local");
    await fs.mkdir(parent, { recursive: true });
    const directory = await fs.mkdtemp(path.join(parent, "panel-recovery-"));
    let server: ViteDevServer | undefined;
    const browser = await chromium.launch({
      channel: "chrome",
      headless: true,
    });
    try {
      await fs.cp(path.join(repository, "src"), path.join(directory, "src"), {
        recursive: true,
      });
      const original = await fs.readFile(
        path.join(directory, "src/content/portfolio.json"),
        "utf8",
      );
      await fs.writeFile(
        path.join(directory, "index.html"),
        '<!doctype html><html><head><title>Panel recovery fixture</title></head><body><div id="root"></div><script type="module" src="/src/fixture.tsx"></script></body></html>',
      );
      await fs.writeFile(
        path.join(directory, "src/fixture.tsx"),
        `
import { useState, type ComponentProps } from "react";
import { createRoot } from "react-dom/client";
import source from "./content/portfolio.json";
import type { PortfolioData } from "./types";
import { FieldText, TypographyProvider } from "./text/Typography";
import { Modal } from "./components/Modal";
import { AsyncPanel } from "./components/AsyncPanel";
import "./styles/theme.css";
import "./styles/main.css";
type EditorProps = ComponentProps<(typeof import("./editor/Editor"))["default"]>;
async function loadEditor() {
  const { default: Editor } = await import("./editor/Editor");
  function ControlledEditor({ fail, ...props }: EditorProps & { fail: boolean }) {
    if (fail) throw new Error("Controlled panel rendering failure");
    return <Editor {...props} />;
  }
  return { default: ControlledEditor };
}
function Fixture() {
  const [data, setData] = useState<PortfolioData>(() => ({ ...source, profile: { ...source.profile, name: "Draft existing before panel load" } } as PortfolioData));
  const [open, setOpen] = useState(true);
  const [fail, setFail] = useState(false);
  const [inline, setInline] = useState(false);
  return <TypographyProvider data={data} editing={inline} onChange={setData}>
    <h1>Surviving portfolio</h1><output data-testid="draft-name">{data.profile.name}</output>
    <p><FieldText object={data.profile} field="name" /></p>
    <button onClick={() => setInline(true)}>Enable inline editing</button><button onClick={() => setOpen(true)}>Open full editor</button>
    {open && <Modal title="Editable panel" onClose={() => setOpen(false)} tools={<><button onClick={() => setFail(true)}>Trigger render failure</button><button onClick={() => setFail(false)}>Clear render failure</button></>}>
      <AsyncPanel load={loadEditor} resetKey="editor" componentProps={{ data, savedData: source as PortfolioData, onChange: setData, onExit: () => setOpen(false), onPreview: () => setOpen(false), fail }} />
    </Modal>}
  </TypographyProvider>;
}
createRoot(document.getElementById("root")!).render(<Fixture />);
`,
      );
      server = await createServer({
        configFile: false,
        root: directory,
        cacheDir: path.join(directory, "node_modules/.vite"),
        publicDir: path.join(repository, "public"),
        plugins: [react(), localEditorPlugin()],
        logLevel: "silent",
        server: { host: "127.0.0.1", port: 0, fs: { allow: [repository] } },
      });
      await server.listen();
      const address = server.httpServer!.address();
      assert(address && typeof address !== "string");
      const page = await browser.newPage({
        viewport: { width: 1440, height: 1000 },
        reducedMotion: "reduce",
      });
      const errors: string[] = [];
      page.on("pageerror", (error) => errors.push(error.message));
      let failOnce = true;
      let inlineFailOnce = true;
      await page.route("**/src/editor/Editor.tsx*", (route) => {
        if (failOnce) {
          failOnce = false;
          return route.abort("failed");
        }
        return route.continue();
      });
      await page.route("**/src/editor/InlineTextEditor.tsx*", (route) => {
        if (inlineFailOnce) {
          inlineFailOnce = false;
          return route.abort("failed");
        }
        return route.continue();
      });
      await page.goto(`http://127.0.0.1:${address.port}`);
      await expect(page.getByRole("alert")).toBeVisible();
      await expect(page.getByTestId("draft-name")).toHaveText(
        "Draft existing before panel load",
      );
      await page
        .getByRole("button", { name: "Retry panel", exact: true })
        .click();
      await expect(page.locator("#editor-profile-name")).toBeEnabled();
      await expect(page.locator("#editor-profile-name")).toHaveValue(
        "Draft existing before panel load",
      );
      await page
        .locator("#editor-profile-name")
        .fill("Draft preserved after render failure");
      await page
        .getByRole("button", { name: "Trigger render failure", exact: true })
        .click();
      await expect(page.getByRole("alert")).toBeVisible();
      await expect(page.getByTestId("draft-name")).toHaveText(
        "Draft preserved after render failure",
      );
      await expect(
        page.getByRole("heading", { name: "Surviving portfolio" }),
      ).toBeVisible();
      await page
        .getByRole("button", { name: "Clear render failure", exact: true })
        .click();
      await page
        .getByRole("button", { name: "Retry panel", exact: true })
        .click();
      await expect(page.locator("#editor-profile-name")).toBeEnabled();
      await expect(page.locator("#editor-profile-name")).toHaveValue(
        "Draft preserved after render failure",
      );
      await page.keyboard.press("Escape");
      await expect(page.getByRole("dialog")).toHaveCount(0);
      await expect(page.getByTestId("draft-name")).toHaveText(
        "Draft preserved after render failure",
      );
      await page
        .getByRole("button", { name: "Enable inline editing", exact: true })
        .click();
      await expect(page.getByRole("alert")).toBeVisible();
      await expect(
        page.getByRole("heading", { name: "Surviving portfolio" }),
      ).toBeVisible();
      await page
        .getByRole("button", { name: "Open full editor", exact: true })
        .click();
      await expect(page.locator("#editor-profile-name")).toHaveValue(
        "Draft preserved after render failure",
      );
      await page
        .locator("#editor-profile-name")
        .fill("Full editor works during inline failure");
      await page.keyboard.press("Escape");
      await page
        .getByRole("button", { name: "Retry panel", exact: true })
        .click();
      await expect(page.getByRole("alert")).toHaveCount(0);
      await expect(
        page.locator('[data-inline-text-id="profile--name"]'),
      ).toBeVisible();
      await page.locator('[data-inline-text-id="profile--name"]').click();
      await expect(
        page.getByRole("dialog", { name: "Edit displayed text", exact: true }),
      ).toBeVisible();
      await expect(page.getByTestId("draft-name")).toHaveText(
        "Full editor works during inline failure",
      );
      await page
        .getByRole("button", {
          name: "Cancel inline text editing",
          exact: true,
        })
        .click();
      assert.deepEqual(errors, []);
      assert.equal(
        await fs.readFile(
          path.join(directory, "src/content/portfolio.json"),
          "utf8",
        ),
        original,
      );
    } finally {
      await browser.close();
      await server?.close();
      assert(
        within(parent, directory) &&
          path.basename(directory).startsWith("panel-recovery-"),
      );
      await fs.rm(directory, { recursive: true, force: true });
    }
  },
);
