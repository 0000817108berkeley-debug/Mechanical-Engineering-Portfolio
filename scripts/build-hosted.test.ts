import assert from "node:assert/strict";
import { test } from "node:test";
import { promises as fs } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { spawn } from "node:child_process";
import { DatabaseSync } from "node:sqlite";

test(
  "hosted build contains portable Worker, static assets and unchanged usable migrations",
  { timeout: 120_000 },
  async () => {
    const repository = path.resolve(
      path.dirname(fileURLToPath(import.meta.url)),
      "..",
    );
    const parent = path.join(repository, ".local");
    await fs.mkdir(parent, { recursive: true });
    const fixture = await fs.mkdtemp(
      path.join(parent, "hosted-artifact-test-"),
    );
    try {
      await Promise.all(
        ["src", "server", "public", "build", "drizzle", ".openai"].map(
          (directory) =>
            fs.cp(
              path.join(repository, directory),
              path.join(fixture, directory),
              { recursive: true },
            ),
        ),
      );
      await fs.mkdir(path.join(fixture, "scripts"));
      await fs.copyFile(
        path.join(repository, "scripts/build-hosted.mjs"),
        path.join(fixture, "scripts/build-hosted.mjs"),
      );
      await Promise.all(
        ["index.html", "package.json", "vite.config.ts", "tsconfig.json"].map(
          (file) =>
            fs.copyFile(path.join(repository, file), path.join(fixture, file)),
        ),
      );
      const output = await new Promise<{ code: number | null; log: string }>(
        (resolve, reject) => {
          const child = spawn(process.execPath, ["scripts/build-hosted.mjs"], {
            cwd: fixture,
            windowsHide: true,
            stdio: ["ignore", "pipe", "pipe"],
          });
          let log = "";
          child.stdout.on("data", (chunk) => {
            log += String(chunk);
          });
          child.stderr.on("data", (chunk) => {
            log += String(chunk);
          });
          child.once("error", reject);
          child.once("exit", (code) => resolve({ code, log }));
        },
      );
      assert.equal(output.code, 0, output.log);
      const artifact = path.join(fixture, "dist");
      const configurationFile = path.join(artifact, "server/wrangler.json");
      const configuration = JSON.parse(
        await fs.readFile(configurationFile, "utf8"),
      );
      const fromConfiguration = (relative: string) => {
        const resolved = path.resolve(
          path.dirname(configurationFile),
          relative,
        );
        const inside = path.relative(artifact, resolved);
        assert.ok(
          inside &&
            !inside.startsWith(`..${path.sep}`) &&
            inside !== ".." &&
            !path.isAbsolute(inside),
          `${relative} must stay inside the artifact`,
        );
        return resolved;
      };
      assert.ok(
        (await fs.stat(fromConfiguration(configuration.main))).isFile(),
      );
      const assets = fromConfiguration(configuration.assets.directory);
      assert.ok((await fs.stat(path.join(assets, "assets"))).isDirectory());
      await assert.rejects(fs.access(path.join(assets, "index.html")), {
        code: "ENOENT",
      });
      assert.equal(configuration.assets.run_worker_first, true);
      assert.equal(configuration.assets.not_found_handling, "none");
      const migrations = fromConfiguration(
        configuration.d1_databases[0].migrations_dir,
      );
      const names = (await fs.readdir(migrations))
        .filter((name) => name.endsWith(".sql"))
        .sort();
      assert.deepEqual(
        names,
        (await fs.readdir(path.join(repository, "drizzle")))
          .filter((name) => name.endsWith(".sql"))
          .sort(),
      );
      const db = new DatabaseSync(":memory:");
      try {
        for (const name of names) {
          const bytes = await fs.readFile(path.join(migrations, name));
          assert.deepEqual(
            bytes,
            await fs.readFile(path.join(repository, "drizzle", name)),
          );
          db.exec(bytes.toString("utf8"));
        }
        assert.ok(
          db
            .prepare(
              "SELECT name FROM sqlite_master WHERE type='table' AND name='portfolio_data'",
            )
            .get(),
        );
        assert.ok(
          db
            .prepare(
              "SELECT name FROM sqlite_master WHERE type='trigger' AND name='queue_replaced_portfolio_blob'",
            )
            .get(),
        );
      } finally {
        db.close();
      }
      assert.deepEqual(
        await fs.readFile(path.join(artifact, ".openai/hosting.json")),
        await fs.readFile(path.join(repository, ".openai/hosting.json")),
      );
    } finally {
      assert.equal(path.dirname(fixture), parent);
      assert.ok(path.basename(fixture).startsWith("hosted-artifact-test-"));
      await fs.rm(fixture, { recursive: true, force: true });
    }
  },
);
