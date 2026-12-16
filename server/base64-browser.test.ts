import assert from "node:assert/strict";
import { test } from "node:test";
import path from "node:path";
import { chromium } from "@playwright/test";
import { createServer } from "vite";

test(
  "native browser base64 helpers round-trip a full 20 MB file without changing bytes",
  { timeout: 30_000 },
  async (t) => {
    const repository = process.cwd();
    const server = await createServer({
      configFile: false,
      root: repository,
      cacheDir: path.join(repository, ".local/base64-test-cache"),
      logLevel: "silent",
      server: { host: "127.0.0.1", port: 0 },
    });
    const browser = await chromium.launch({
      channel: "chrome",
      headless: true,
    });
    try {
      await server.listen();
      const address = server.httpServer!.address();
      assert.ok(address && typeof address !== "string");
      const page = await browser.newPage();
      await page.route("**/base64-fixture", (route) =>
        route.fulfill({
          contentType: "text/html",
          body: "<!doctype html><html><title>Base64 fixture</title><body></body></html>",
        }),
      );
      await page.goto(`http://127.0.0.1:${address.port}/base64-fixture`);
      const result = await page.evaluate(async () => {
        const modulePath = "/src/editor/base64.ts";
        const { blobAsBase64, decodeBase64 } = (await import(
          modulePath
        )) as typeof import("../src/editor/base64");
        const bytes = new Uint8Array(20 * 1024 * 1024);
        for (let index = 0; index < bytes.length; index++)
          bytes[index] = index % 256;
        const started = performance.now();
        const encoded = await blobAsBase64(new Blob([bytes]));
        const encodedAt = performance.now();
        const decoded = decodeBase64(encoded);
        const decodedAt = performance.now();
        return {
          hasFileReader: typeof FileReader !== "undefined",
          size: decoded.length,
          same: decoded.every((byte, index) => byte === bytes[index]),
          encodedLength: encoded.length,
          encodeMs: encodedAt - started,
          decodeMs: decodedAt - encodedAt,
        };
      });
      assert.equal(result.hasFileReader, true);
      assert.equal(result.size, 20 * 1024 * 1024);
      assert.equal(result.encodedLength, Math.ceil(result.size / 3) * 4);
      assert.equal(result.same, true);
      t.diagnostic(
        `20 MB native encode ${result.encodeMs.toFixed(1)} ms; indexed decode ${result.decodeMs.toFixed(1)} ms. Timing is observational, not a pass threshold.`,
      );
    } finally {
      await browser.close();
      await server.close();
    }
  },
);
