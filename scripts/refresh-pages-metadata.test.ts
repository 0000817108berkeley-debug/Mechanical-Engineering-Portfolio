import assert from "node:assert/strict";
import { mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import test from "node:test";
import source from "../src/content/portfolio.json";
import type { PortfolioData } from "../src/types";
import { refreshPagesMetadata } from "./refresh-pages-metadata";

const document =
  '<!doctype html><html><head><title>Old title</title><meta name="description" content="Old"><link rel="stylesheet" href="./assets/site.css"><link rel="preload" as="font" href="./assets/inter.woff2" crossorigin><script type="module" src="./assets/site.js"></script></head><body><div id="root"></div></body></html>';

test("Pages metadata uses validated saved content, escaped text, and public media without altering other head assets", async () => {
  const folder = await mkdtemp(
    path.join(tmpdir(), "portfolio-pages-metadata-"),
  );
  try {
    const indexFile = path.join(folder, "index.html");
    const summaryFile = path.join(folder, "summary.md");
    await writeFile(indexFile, document);
    const data = structuredClone(source) as PortfolioData;
    data.profile.name = 'Name & <test> "quoted"';
    data.profile.photo.src = "assets/uploads/portrait.jpg";
    data.profile.photo.sample = false;
    data.profile.photo.hidden = false;
    const result = await refreshPagesMetadata({
      origin: "https://portfolio.example",
      indexFile,
      summaryFile,
      fetchImpl: async (input, init) => {
        assert.equal(input, "https://portfolio.example/api/portfolio");
        assert.equal(init?.credentials, "omit");
        return Response.json({ data, revision: 17 });
      },
    });
    const output = await readFile(indexFile, "utf8");
    assert.deepEqual(result, { revision: 17 });
    assert.match(output, /Name &amp; &lt;test&gt; &quot;quoted&quot;/);
    assert.match(
      output,
      /https:\/\/portfolio\.example\/api\/public-assets\/assets\/uploads\/portrait\.jpg/,
    );
    assert.match(
      output,
      /rel="preconnect" href="https:\/\/portfolio\.example" crossorigin/,
    );
    assert.match(
      output,
      /<link rel="stylesheet" href="\.\/assets\/site\.css">/,
    );
    assert.match(
      output,
      /<link rel="preload" as="font" href="\.\/assets\/inter\.woff2" crossorigin>/,
    );
    assert.match(
      output,
      /<script type="module" src="\.\/assets\/site\.js"><\/script>/,
    );
    assert.equal((output.match(/<title\b/g) ?? []).length, 1);
    assert.equal(
      await readFile(summaryFile, "utf8"),
      "Public metadata generated from saved portfolio revision 17.\n",
    );
  } finally {
    await rm(folder, { recursive: true, force: true });
  }
});

test("invalid data, revision, and failed requests leave the built document untouched", async () => {
  const folder = await mkdtemp(path.join(tmpdir(), "portfolio-pages-invalid-"));
  try {
    const indexFile = path.join(folder, "index.html");
    await writeFile(indexFile, document);
    for (const response of [
      Response.json({ data: { profile: {} }, revision: 1 }),
      Response.json({ data: source, revision: -1 }),
      Response.json(null),
      new Response("Unavailable", { status: 503 }),
    ]) {
      await assert.rejects(
        refreshPagesMetadata({
          origin: "https://portfolio.example",
          indexFile,
          fetchImpl: async () => response,
        }),
      );
      assert.equal(await readFile(indexFile, "utf8"), document);
    }
  } finally {
    await rm(folder, { recursive: true, force: true });
  }
});
