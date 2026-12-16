import assert from "node:assert/strict";
import { test } from "node:test";
import { promises as fs } from "node:fs";
import path from "node:path";
import { chromium, expect } from "@playwright/test";
import react from "@vitejs/plugin-react";
import { createServer, type ViteDevServer } from "vite";
import { within } from "./local-editor";

test(
  "late save and session responses cannot replace a newer observed baseline or its discard target",
  { timeout: 60_000 },
  async () => {
    const repository = process.cwd();
    const parent = path.join(repository, ".local");
    await fs.mkdir(parent, { recursive: true });
    const directory = await fs.mkdtemp(path.join(parent, "editor-baseline-"));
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
        '<!doctype html><html><head><title>Editor baseline fixture</title></head><body><div id="root"></div><script type="module" src="/src/baseline-fixture.tsx"></script></body></html>',
      );
      await fs.writeFile(
        path.join(directory, "src/baseline-fixture.tsx"),
        `
import { useState } from "react";
import { createRoot } from "react-dom/client";
import Editor from "./editor/Editor";
import { usePortfolioData } from "./hooks/usePortfolioData";
import source from "./content/portfolio.json";
import type { PortfolioData } from "./types";
import type { PortfolioStorage } from "./editor/storage";
import "./styles/theme.css";
let disk = structuredClone(source) as PortfolioData;
const control = { commit: undefined as undefined | (() => void), acknowledge: undefined as undefined | (() => void), session: undefined as undefined | (() => void), refresh: undefined as undefined | ((name: string) => void), delaySession: false };
Object.assign(window, { baselineAudit: control });
const store: PortfolioStorage = {
  kind: "hosted",
  open: () => {
    const snapshot = structuredClone(disk);
    if (!control.delaySession) return Promise.resolve(snapshot);
    control.delaySession = false;
    return new Promise(resolve => { control.session = () => resolve(snapshot); });
  },
  save: value => new Promise(resolve => { control.commit = () => { disk = structuredClone(value); control.refresh!(disk.profile.name); }; control.acknowledge = resolve; }),
  upload: async () => { throw new Error("Unused"); },
  importData: async () => { throw new Error("Unused"); },
  exportData: async data => ({ format: "kevin-yi-portfolio", version: 1, data, assets: {} }),
};
function Fixture() {
  const [observed, setObserved] = useState(source as PortfolioData);
  const { data, savedData, setData, acceptSaved, dirty, conflict } = usePortfolioData(observed);
  const [open, setOpen] = useState(true);
  control.refresh = name => { disk = { ...disk, profile: { ...disk.profile, name } }; setObserved(structuredClone(disk)); };
  return <><output data-testid="saved">{savedData.profile.name}</output><output data-testid="dirty">{String(dirty)}</output><output data-testid="conflict">{String(conflict)}</output><button onClick={() => setOpen(value => !value)}>Toggle editor</button>{open && <Editor data={data} savedData={savedData} onChange={setData} onSaved={acceptSaved} storage={store} onExit={() => setOpen(false)} onPreview={() => setOpen(false)} />}</>;
}
createRoot(document.getElementById("root")!).render(<Fixture />);
`,
      );
      server = await createServer({
        configFile: false,
        root: directory,
        cacheDir: path.join(directory, "node_modules/.vite"),
        publicDir: path.join(repository, "public"),
        plugins: [react()],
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
      const command = (action: string, value?: string) =>
        page.evaluate(
          ({ action, value }) => {
            const control = (
              window as unknown as { baselineAudit: Record<string, unknown> }
            ).baselineAudit;
            if (action === "delaySession") control.delaySession = true;
            else (control[action] as (value?: string) => void)(value);
          },
          { action, value },
        );
      await page.goto(`http://127.0.0.1:${address.port}`);
      const name = page.locator("#editor-profile-name");
      await expect(name).toBeEnabled();
      await name.fill("B: save committed but response delayed");
      await page
        .getByRole("button", { name: "Save changes", exact: true })
        .click();
      await expect(name).toBeDisabled();
      await command("commit");
      await expect(page.getByTestId("saved")).toHaveText(
        "B: save committed but response delayed",
      );
      await command("refresh", "C: newer external change");
      await expect(name).toHaveValue("C: newer external change");
      await command("acknowledge");
      await expect(name).toBeEnabled();
      await expect(name).toHaveValue("C: newer external change");
      await expect(page.getByTestId("dirty")).toHaveText("false");
      await expect(page.getByTestId("conflict")).toHaveText("false");
      await name.fill("Unsaved text after the delayed response");
      await page
        .getByRole("button", { name: "Discard changes", exact: true })
        .click();
      await page
        .getByRole("button", { name: "Discard unsaved changes", exact: true })
        .click();
      await expect(name).toHaveValue("C: newer external change");
      // Reopening also makes an asynchronous storage read. A stale snapshot must
      // not displace newer content observed while that request was in flight.
      await page
        .getByRole("button", { name: "Toggle editor", exact: true })
        .click();
      await command("delaySession");
      await page
        .getByRole("button", { name: "Toggle editor", exact: true })
        .click();
      await expect(name).toBeDisabled();
      await command("refresh", "D: newest content during session read");
      await expect(name).toHaveValue("D: newest content during session read");
      await command("session");
      await expect(name).toBeEnabled();
      await expect(name).toHaveValue("D: newest content during session read");
      await name.fill("Temporary draft");
      await page
        .getByRole("button", { name: "Discard changes", exact: true })
        .click();
      await page
        .getByRole("button", { name: "Discard unsaved changes", exact: true })
        .click();
      await expect(name).toHaveValue("D: newest content during session read");
      assert.deepEqual(errors, []);
    } finally {
      await browser.close();
      await server?.close();
      assert(
        within(parent, directory) &&
          path.basename(directory).startsWith("editor-baseline-"),
      );
      await fs.rm(directory, { recursive: true, force: true });
    }
  },
);
