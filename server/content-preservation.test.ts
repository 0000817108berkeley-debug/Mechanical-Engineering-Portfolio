import assert from "node:assert/strict";
import { test } from "node:test";
import { promises as fs } from "node:fs";
import os from "node:os";
import path from "node:path";
import { createHash } from "node:crypto";
import worker, { handleRequest } from "./hosted";
import { hostedFixture, TestDatabase } from "./hosted-test-fixture";
import { HostedPortfolioStorage } from "../src/editor/hosted-storage";
import { mapAssetReferences, validatePortfolio } from "../src/editor/schema";
import { normalizeTextStyleIds, textIdForPath } from "../src/text/textIds";
import { withDefaultCustomSections } from "../src/content/custom-sections";
import { sourceIndex } from "../src/content/sourceIndex";
import { copyDefaults } from "../src/text/copy";

const fixtureUrl = new URL(
  "../tests/fixtures/saved-portfolio-v1.json",
  import.meta.url,
);

function deepFreeze(value: unknown) {
  if (value && typeof value === "object") {
    for (const child of Object.values(value)) deepFreeze(child);
    Object.freeze(value);
  }
}

async function savedFixture() {
  const raw = await fs.readFile(fixtureUrl, "utf8");
  const data: unknown = JSON.parse(raw);
  deepFreeze(data);
  // This deliberately validates an old independent snapshot, not today's template.
  validatePortfolio(data);
  return { raw, data };
}

function fixtureMedia() {
  const pdfObjects = [
    "<< /Type /Catalog /Pages 2 0 R >>",
    "<< /Type /Pages /Kids [3 0 R] /Count 1 >>",
    "<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Resources << >> >>",
  ];
  let pdf = "%PDF-1.4\n";
  const offsets = [0];
  for (const [index, object] of pdfObjects.entries()) {
    offsets.push(Buffer.byteLength(pdf));
    pdf += `${index + 1} 0 obj\n${object}\nendobj\n`;
  }
  const xref = Buffer.byteLength(pdf);
  pdf += `xref\n0 4\n0000000000 65535 f \n${offsets
    .slice(1)
    .map((offset) => `${String(offset).padStart(10, "0")} 00000 n \n`)
    .join("")}trailer\n<< /Size 4 /Root 1 0 R >>\nstartxref\n${xref}\n%%EOF\n`;
  const wav = Buffer.alloc(46);
  wav.write("RIFF", 0);
  wav.writeUInt32LE(38, 4);
  wav.write("WAVEfmt ", 8);
  wav.writeUInt32LE(16, 16);
  wav.writeUInt16LE(1, 20);
  wav.writeUInt16LE(1, 22);
  wav.writeUInt32LE(8000, 24);
  wav.writeUInt32LE(16000, 28);
  wav.writeUInt16LE(2, 32);
  wav.writeUInt16LE(16, 34);
  wav.write("data", 36);
  wav.writeUInt32LE(2, 40);
  return new Map<string, { bytes: Uint8Array<ArrayBuffer>; mime: string }>([
    [
      "assets/preservation/pixel.png",
      {
        bytes: Uint8Array.from(
          Buffer.from(
            "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVQIHWP4z8DwHwAFgAI/ScLbtAAAAABJRU5ErkJggg==",
            "base64",
          ),
        ),
        mime: "image/png",
      },
    ],
    [
      "assets/preservation/document.pdf",
      { bytes: new TextEncoder().encode(pdf), mime: "application/pdf" },
    ],
    [
      "assets/preservation/tone.wav",
      { bytes: Uint8Array.from(wav), mime: "audio/wav" },
    ],
    [
      "assets/preservation/captions.vtt",
      {
        bytes: new TextEncoder().encode(
          "WEBVTT\n\n00:00.000 --> 00:01.000\nAnonymized fixture caption.\n",
        ),
        mime: "text/vtt",
      },
    ],
    [
      "assets/preservation/model.gltf",
      {
        bytes: new TextEncoder().encode(
          '{"asset":{"version":"2.0"},"scenes":[{"nodes":[]}],"scene":0}',
        ),
        mime: "model/gltf+json",
      },
    ],
  ]);
}

test("historical saved settings remain valid and immutable with stable ordering, text targets and copy keys", async () => {
  const { raw, data } = await savedFixture();
  const before = JSON.stringify(data);
  assert.equal(normalizeTextStyleIds(data), data);
  assert.equal(withDefaultCustomSections(data), data);
  assert.deepEqual(
    mapAssetReferences(data, (reference) => reference),
    data,
  );
  assert.equal(data.settings.showPlaceholders, false);
  assert.equal(data.appearance?.introIconScale, 2.3);
  assert.equal(data.copy?.projectsNote, "");
  assert.equal(data.profile.location, "");
  assert.equal(data.profile.photo.hidden, false);
  assert.equal(data.projects[0].doNotExpand, false);
  assert.equal(data.semesters[0].courses[0].hideGrade, false);
  assert.deepEqual(
    data.projects.map((item) => item.id),
    ["project-b", "project-a"],
  );
  assert.deepEqual(
    data.work.map((item) => item.id),
    ["work-z", "work-a"],
  );
  assert.deepEqual(
    data.customSections?.map((item) => item.id),
    ["methods", "skills"],
  );
  assert.deepEqual(
    data.nature.photos.map((item) => item.id),
    ["photo-z", "photo-a"],
  );
  assert.deepEqual(data.afrotc.photos, []);
  assert.equal(data.textStyles![0].text, "");
  assert.equal(
    data.textStyles![2].id,
    "projects--project-b--blocks--figure-z--title",
  );
  assert.equal(
    textIdForPath(data, ["projects", 0, "blocks", 0, "title"]),
    data.textStyles![2].id,
  );
  assert.equal(
    textIdForPath(data, ["customSections", 0, "entries", 0, "title"]),
    data.textStyles![3].id,
  );
  assert.equal(
    data.textStyles![4].unresolvedTarget,
    "projects--split--id--title",
  );
  assert.equal(
    sourceIndex(data).objects.get(data.projects[0].blocks[0]),
    "projects--project-b--blocks--figure-z",
  );
  for (const key of Object.keys(data.copy!))
    assert(
      Object.hasOwn(copyDefaults, key),
      `Saved Website text key was removed: ${key}`,
    );
  assert.equal(JSON.stringify(data), before);
  assert.equal(await fs.readFile(fixtureUrl, "utf8"), raw);
});

test("complete saved portfolio survives real SQLite reopen, changed app template and portable media archive round-trip", async (t) => {
  const { raw, data } = await savedFixture();
  const temporaryRoot = await fs.realpath(os.tmpdir());
  const directory = await fs.mkdtemp(
    path.join(temporaryRoot, "portfolio-preservation-"),
  );
  const databasePath = path.join(directory, "saved.sqlite");
  const fixture = await hostedFixture();
  let originalOpen = true;
  let database: TestDatabase | undefined;
  try {
    // Transfer only the empty fixture schema, then perform every save on disk.
    fixture.db.sqlite.prepare("VACUUM INTO ?").run(databasePath);
    fixture.close();
    originalOpen = false;
    database = new TestDatabase(databasePath);
    const env = fixture.env;
    env.DB = database;
    const media = fixtureMedia();
    env.ASSETS.fetch = async (request) => {
      const reference = decodeURIComponent(
        new URL(request.url).pathname.slice(1),
      );
      const file = media.get(reference);
      return file
        ? new Response(request.method === "HEAD" ? null : file.bytes, {
            headers: {
              "Content-Type": file.mime,
              "Content-Length": String(file.bytes.byteLength),
            },
          })
        : new Response("Missing fixture asset", { status: 404 });
    };
    const login = await fixture.login();
    assert.equal(login.response.status, 200);
    let writes = 0;
    t.mock.method(
      globalThis,
      "fetch",
      async (input: RequestInfo | URL, init?: RequestInit) => {
        const request =
          input instanceof Request
            ? new Request(input, init)
            : new Request(new URL(String(input), env.SITE_ORIGIN), init);
        assert.equal(
          new URL(request.url).origin,
          env.SITE_ORIGIN,
          "No public/third-party network calls are permitted.",
        );
        const headers = new Headers(request.headers);
        headers.set("Cookie", login.cookie);
        if (!["GET", "HEAD"].includes(request.method))
          headers.set("Origin", env.SITE_ORIGIN);
        if (request.method === "PUT") writes++;
        return worker.fetch(new Request(request, { headers }), env);
      },
    );
    const firstStore = new HostedPortfolioStorage();
    await firstStore.open();
    await firstStore.save(data);
    const read = async () =>
      (await (
        await worker.fetch(new Request(`${env.SITE_ORIGIN}/api/portfolio`), env)
      ).json()) as { data: unknown; revision: number };
    assert.deepEqual(await read(), { data, revision: 1 });
    assert.deepEqual(
      JSON.parse(
        database.sqlite
          .prepare("SELECT json FROM portfolio_data WHERE id=1")
          .get()!.json as string,
      ),
      data,
    );

    database.sqlite.close();
    database = undefined;
    database = new TestDatabase(databasePath);
    env.DB = database;
    const restartedStore = new HostedPortfolioStorage();
    assert.deepEqual(await restartedStore.open(), data);
    assert.deepEqual(await read(), { data, revision: 1 });
    const changedTemplate =
      '<!doctype html><html><head><title>New release template</title><script src="/assets/new-release.js"></script></head><body><div id="root"></div></body></html>';
    const document = await handleRequest(
      new Request(env.SITE_ORIGIN),
      env,
      changedTemplate,
    );
    const html = await document.text();
    assert(html.includes('src="/assets/new-release.js"'));
    assert(html.includes(data.profile.name));
    const bootstrap = /id="portfolio-bootstrap">([^<]+)<\/script>/.exec(html);
    assert(bootstrap);
    assert.deepEqual(JSON.parse(bootstrap[1]), { data, revision: 1 });

    const archive = await restartedStore.exportData(data);
    assert.deepEqual(archive.data, data);
    assert.equal(archive.format, "kevin-yi-portfolio");
    assert.equal(archive.version, 1);
    assert.deepEqual(
      Object.keys(archive.assets).sort(),
      [...media.keys()].sort(),
    );
    const replacements = new Map<string, string>();
    for (const [reference, file] of media) {
      assert.deepEqual(
        Buffer.from(archive.assets[reference], "base64"),
        Buffer.from(file.bytes),
      );
      const hash = createHash("sha256")
        .update(file.bytes)
        .digest("hex")
        .slice(0, 24);
      replacements.set(
        reference,
        `assets/uploads/${hash}${path.extname(reference)}`,
      );
    }
    const archiveBefore = JSON.stringify(archive);
    const imported = await restartedStore.importData(archive);
    const expected = mapAssetReferences(
      data,
      (reference) => replacements.get(reference) ?? reference,
    );
    assert.deepEqual(
      imported,
      expected,
      "Only byte-identical media path remapping is allowed during import.",
    );
    assert.equal(JSON.stringify(archive), archiveBefore);
    assert.equal(
      writes,
      1,
      "Export/import must not replace the saved portfolio.",
    );
    assert.deepEqual(await read(), { data, revision: 1 });
    for (const [reference, file] of media) {
      const uploaded = await worker.fetch(
        new Request(`${env.SITE_ORIGIN}/${replacements.get(reference)}`),
        env,
      );
      assert.equal(uploaded.status, 200);
      assert.deepEqual(
        new Uint8Array(await uploaded.arrayBuffer()),
        file.bytes,
      );
    }
    await restartedStore.save(imported);
    assert.equal(writes, 2);
    assert.deepEqual(await read(), { data: expected, revision: 2 });
    const exportedAgain = await restartedStore.exportData(imported);
    assert.deepEqual(exportedAgain.data, expected);
    for (const [reference, file] of media)
      assert.deepEqual(
        Buffer.from(
          exportedAgain.assets[replacements.get(reference)!],
          "base64",
        ),
        Buffer.from(file.bytes),
      );
    assert.equal(await fs.readFile(fixtureUrl, "utf8"), raw);
  } finally {
    database?.sqlite.close();
    if (originalOpen) fixture.close();
    // Only remove the exact fresh test directory, never a computed parent.
    assert.equal(path.dirname(path.resolve(directory)), temporaryRoot);
    assert(path.basename(directory).startsWith("portfolio-preservation-"));
    await fs.rm(directory, { recursive: true, force: true });
  }
});
