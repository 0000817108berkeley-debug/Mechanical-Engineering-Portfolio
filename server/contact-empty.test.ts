import assert from "node:assert/strict";
import { test } from "node:test";
import { promises as fs } from "node:fs";
import path from "node:path";
import { chromium, expect } from "@playwright/test";
import react from "@vitejs/plugin-react";
import { createServer, type ViteDevServer } from "vite";
import { localEditorPlugin } from "./local-editor";
import type { PortfolioData } from "../src/types";

test(
  "actual inline deletion removes empty contact actions and keeps custom navigation accessible",
  { timeout: 90_000 },
  async () => {
    const repo = process.cwd(),
      parent = path.join(repo, ".local");
    await fs.mkdir(parent, { recursive: true });
    const directory = await fs.mkdtemp(path.join(parent, "contact-empty-"));
    const browser = await chromium.launch({
      channel: "chrome",
      headless: true,
    });
    let server: ViteDevServer | undefined;
    try {
      await fs.cp(path.join(repo, "src"), path.join(directory, "src"), {
        recursive: true,
      });
      await fs.copyFile(
        path.join(repo, "index.html"),
        path.join(directory, "index.html"),
      );
      const content = path.join(directory, "src/content/portfolio.json");
      const data = JSON.parse(
        await fs.readFile(content, "utf8"),
      ) as PortfolioData;
      data.textStyleVersion = 2;
      data.textStyles = [];
      data.copy = {};
      data.profile.name = "Contact fixture";
      data.profile.resumePreview = "assets/resume/sample-resume.png";
      data.contact = {
        ...data.contact,
        email: "fixture@example.com",
        phone: "+1 (415) 555-0100",
        linkedin: "",
        youtube: "",
        sample: false,
      };
      data.customSections = [
        {
          id: "fixture",
          title: "Fixture section",
          description: "",
          entries: [],
        },
      ];
      await fs.writeFile(content, JSON.stringify(data));
      const before = await fs.readFile(content, "utf8");
      server = await createServer({
        configFile: false,
        root: directory,
        cacheDir: path.join(directory, ".vite"),
        publicDir: path.join(repo, "public"),
        plugins: [react(), localEditorPlugin()],
        logLevel: "silent",
        server: { host: "127.0.0.1", port: 0, fs: { allow: [repo] } },
      });
      await server.listen();
      const address = server.httpServer!.address();
      assert(address && typeof address !== "string");
      const page = await browser.newPage({
        viewport: { width: 1440, height: 1000 },
        reducedMotion: "reduce",
      });
      // A page-local clipboard stub keeps this test away from the user's clipboard.
      await page.addInitScript({
        content:
          'window.clipboardWrites=[]; Object.defineProperty(navigator,"clipboard",{configurable:true,value:{writeText:async function(value){window.clipboardWrites.push(value);}}});',
      });
      await page.goto(`http://127.0.0.1:${address.port}`);
      const contact = page.locator("#contact");
      await expect(
        contact.locator('a[href="mailto:fixture@example.com"]'),
      ).toHaveAccessibleName("fixture@example.com");
      await expect(
        contact.locator('a[href="tel:+14155550100"]'),
      ).toHaveAccessibleName("+1 (415) 555-0100");
      await contact
        .getByRole("button", { name: "Copy email", exact: true })
        .click();
      await contact
        .getByRole("button", { name: "Copy phone number", exact: true })
        .click();
      await expect
        .poll(() =>
          page.evaluate(
            () =>
              (window as unknown as { clipboardWrites: string[] })
                .clipboardWrites,
          ),
        )
        .toEqual(["fixture@example.com", "+1 (415) 555-0100"]);
      const initialRow = await contact
        .locator("li")
        .first()
        .evaluate((element) => ({
          height: element.getBoundingClientRect().height,
          padding: getComputedStyle(element).paddingLeft,
          margin: getComputedStyle(element).marginTop,
        }));
      await page
        .getByRole("button", { name: "Developer Mode", exact: true })
        .click();
      const editor = page.locator("dialog");
      await expect(
        editor.getByRole("button", { name: "Save changes", exact: true }),
      ).toBeEnabled();
      await editor
        .getByRole("button", { name: "Edit text on page", exact: true })
        .click();
      const remove = async (id: string) => {
        await page
          .locator(`[data-text-id="${id}"]`)
          .first()
          .scrollIntoViewIfNeeded();
        await page.locator(`[data-inline-text-id="${id}"]`).first().click();
        await page
          .getByRole("dialog", { name: "Edit displayed text", exact: true })
          .getByRole("button", { name: "Delete text", exact: true })
          .click();
      };
      await remove("contact--email");
      await expect(contact.locator('a[href^="mailto:"]')).toHaveCount(0);
      await expect(
        contact.getByRole("button", { name: "Copy email", exact: true }),
      ).toHaveCount(0);
      await expect(contact.locator("li")).toHaveCount(1);
      const remainingRow = await contact
        .locator("li")
        .first()
        .evaluate((element) => ({
          height: element.getBoundingClientRect().height,
          padding: getComputedStyle(element).paddingLeft,
          margin: getComputedStyle(element).marginTop,
        }));
      assert.deepEqual(remainingRow, initialRow);
      await remove("contact--phone");
      await expect(contact.locator('a[href^="tel:"]')).toHaveCount(0);
      await expect(
        contact.getByRole("button", { name: "Copy phone number", exact: true }),
      ).toHaveCount(0);
      await expect(contact.locator(".contact-list")).toHaveCount(0);
      await expect(contact).toContainText("Contact details coming soon");
      await remove("customSections--fixture--title");
      const navigation = page.locator(
        '#primary-navigation a[href="#custom-section-fixture"]',
      );
      await expect(navigation).toHaveAccessibleName("Custom section 1");
      await expect(navigation.locator(".portfolio-text")).toHaveCount(0);
      await expect(navigation.locator(".sr-only")).toHaveText(
        "Custom section 1",
      );
      await expect
        .poll(() =>
          page.evaluate(
            () =>
              (window as unknown as { clipboardWrites: string[] })
                .clipboardWrites,
          ),
        )
        .toEqual(["fixture@example.com", "+1 (415) 555-0100"]);
      assert.equal(
        await fs.readFile(content, "utf8"),
        before,
        "unsaved inline deletion must not alter stored content",
      );
      // Restore the fixture using a clean page, then exercise whitespace-only fields.
      await page.close();
      data.contact.email = "   ";
      data.contact.phone = "Available on request";
      data.contact.linkedin = " ";
      data.contact.youtube = "\t";
      await fs.writeFile(content, JSON.stringify(data));
      const clean = await browser.newPage();
      await clean.addInitScript({
        content:
          'window.clipboardWrites=[]; Object.defineProperty(navigator,"clipboard",{configurable:true,value:{writeText:async function(value){window.clipboardWrites.push(value);}}});',
      });
      await clean.goto(`http://127.0.0.1:${address.port}`);
      await expect(clean.locator("#contact .contact-value")).toHaveText(
        "Available on request",
      );
      await expect(clean.locator('#contact a[href^="tel:"]')).toHaveCount(0);
      await clean
        .getByRole("button", { name: "Copy phone number", exact: true })
        .click();
      await expect
        .poll(() =>
          clean.evaluate(
            () =>
              (window as unknown as { clipboardWrites: string[] })
                .clipboardWrites,
          ),
        )
        .toEqual(["Available on request"]);
      data.contact.phone = " \t ";
      await fs.writeFile(content, JSON.stringify(data));
      await clean.reload();
      await expect(clean.locator("#contact .contact-list")).toHaveCount(0);
      await expect(clean.locator("#contact")).toContainText(
        "Contact details coming soon",
      );
    } finally {
      await browser.close();
      await server?.close();
      assert.equal(path.dirname(directory), parent);
      assert(path.basename(directory).startsWith("contact-empty-"));
      await fs.rm(directory, { recursive: true, force: true });
    }
  },
);
