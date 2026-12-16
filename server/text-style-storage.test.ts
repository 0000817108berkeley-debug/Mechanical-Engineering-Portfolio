import assert from "node:assert/strict";
import { test } from "node:test";
import { promises as fs } from "node:fs";
import path from "node:path";
import { createServer, type ViteDevServer } from "vite";
import { localEditorPlugin, within } from "./local-editor";
import { hostedFixture } from "./hosted-test-fixture";
import { mapAssetReferences, validatePortfolio } from "../src/editor/schema";
import { normalizeTextStyleIds, textIdForPath } from "../src/text/textIds";
import type { PortfolioData } from "../src/types";

test(
  "legacy archives and normalized typography round-trip through both stores within their data limits",
  { timeout: 60_000 },
  async () => {
    const repository = process.cwd(),
      parent = path.join(repository, ".local");
    await fs.mkdir(parent, { recursive: true });
    const directory = await fs.mkdtemp(
      path.join(parent, "text-style-storage-"),
    );
    const hosted = await hostedFixture();
    let server: ViteDevServer | undefined;
    try {
      const original = JSON.parse(
        await fs.readFile(
          path.join(repository, "src/content/portfolio.json"),
          "utf8",
        ),
      ) as PortfolioData;
      const legacy = mapAssetReferences(
        original,
        () => "https://example.com/fixture-asset",
      );
      delete legacy.textStyleVersion;
      legacy.projects = [
        { ...legacy.projects[0], id: "legacy--project", blocks: [] },
      ];
      legacy.textStyles = [
        {
          id: "projects--legacy--project--title",
          text: "Archived title",
          scale: 175,
        },
        { id: "profile--name", scale: 125 },
      ];
      const file = path.join(directory, "src/content/portfolio.json");
      await fs.mkdir(path.dirname(file), { recursive: true });
      await fs.mkdir(path.join(directory, "public/assets"), {
        recursive: true,
      });
      await fs.writeFile(file, JSON.stringify(legacy));
      server = await createServer({
        configFile: false,
        root: directory,
        cacheDir: path.join(directory, ".vite"),
        plugins: [localEditorPlugin()],
        logLevel: "silent",
        server: { host: "127.0.0.1", port: 0 },
      });
      await server.listen();
      const address = server.httpServer!.address();
      assert(address && typeof address !== "string");
      const origin = `http://127.0.0.1:${address.port}`;
      const session = (await (
        await fetch(`${origin}/__portfolio/session`)
      ).json()) as { token: string };
      const local = (endpoint: string, body: unknown, method = "POST") =>
        fetch(`${origin}/__portfolio/${endpoint}`, {
          method,
          headers: {
            Origin: origin,
            "Content-Type": "application/json",
            "X-Portfolio-Token": session.token,
          },
          body: JSON.stringify(body),
        });
      const archived = {
        format: "kevin-yi-portfolio",
        version: 1,
        data: legacy,
        assets: {},
      };
      const importedResponse = await local("import", archived);
      assert.equal(importedResponse.status, 200);
      const imported = (await importedResponse.json()).data as PortfolioData;
      assert.deepEqual(imported, legacy);
      const normalized = normalizeTextStyleIds(imported);
      validatePortfolio(normalized);
      assert.equal(
        normalized.textStyles![0].id,
        textIdForPath(normalized, ["projects", 0, "title"]),
      );
      assert.equal(
        (await local("save", { data: normalized }, "PUT")).status,
        200,
      );
      assert.deepEqual(JSON.parse(await fs.readFile(file, "utf8")), normalized);
      const exportedResponse = await local("export", { data: normalized });
      assert.equal(exportedResponse.status, 200);
      const exported = await exportedResponse.json();
      assert.equal(
        exported.version,
        1,
        "The portable archive format remains backward compatible",
      );
      assert.equal(exported.data.textStyleVersion, 2);
      assert.deepEqual(
        (await (await local("import", exported)).json()).data,
        normalized,
      );
      const login = await hosted.login();
      const headers = {
        Cookie: login.cookie,
        "X-CSRF-Token": login.data.csrfToken,
      };
      assert.equal(
        (
          await hosted.send(
            "/api/portfolio",
            { data: normalized, revision: 0 },
            headers,
            "PUT",
          )
        ).status,
        200,
      );
      assert.deepEqual(
        (await (await hosted.request("/api/portfolio")).json()).data,
        normalized,
      );
      const large: PortfolioData = {
        ...normalized,
        textStyles: Array.from({ length: 5000 }, (_, index) => ({
          id: `stored-style-${index}`,
          text: "x".repeat(500),
          scale: 125,
        })),
      };
      validatePortfolio(large);
      assert(
        Buffer.byteLength(JSON.stringify(large, null, 2)) < 4 * 1024 * 1024,
      );
      assert.equal((await local("save", { data: large }, "PUT")).status, 200);
      assert.equal(
        (
          await hosted.send(
            "/api/portfolio",
            { data: large, revision: 1 },
            headers,
            "PUT",
          )
        ).status,
        200,
      );
      assert.deepEqual(
        (await (await hosted.request("/api/portfolio")).json()).data,
        large,
      );
      const oversized = {
        ...large,
        textStyles: large.textStyles!.map((entry) => ({
          ...entry,
          text: "x".repeat(900),
        })),
      };
      validatePortfolio(oversized);
      assert(Buffer.byteLength(JSON.stringify(oversized)) > 4 * 1024 * 1024);
      const localRejected = await local("save", { data: oversized }, "PUT");
      assert.equal(localRejected.status, 400);
      assert.match((await localRejected.json()).error, /4 MB/);
      assert.equal(
        (
          await hosted.send(
            "/api/portfolio",
            { data: oversized, revision: 2 },
            headers,
            "PUT",
          )
        ).status,
        413,
      );
      assert.deepEqual(JSON.parse(await fs.readFile(file, "utf8")), large);
      const kept = await (await hosted.request("/api/portfolio")).json();
      assert.equal(kept.revision, 2);
      assert.deepEqual(kept.data, large);
    } finally {
      hosted.close();
      await server?.close();
      assert(
        within(parent, directory) &&
          path.basename(directory).startsWith("text-style-storage-"),
      );
      await fs.rm(directory, { recursive: true, force: true });
    }
  },
);
