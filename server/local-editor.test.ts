import assert from "node:assert/strict";
import { test } from "node:test";
import { promises as fs } from "node:fs";
import os from "node:os";
import path from "node:path";
import { request as httpRequest } from "node:http";
import { createServer, type ViteDevServer } from "vite";
import { checkAsset, localEditorPlugin, within } from "./local-editor";
import {
  createValue,
  isSafeReference,
  mapAssetReferences,
  projectSchema,
  validatePortfolio,
} from "../src/editor/schema";
import type { PortfolioData } from "../src/types";

const png = Buffer.from(
  "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+aD9sAAAAASUVORK5CYII=",
  "base64",
);
// Format signatures cover every supported upload family. Browser decoding is tested separately.
const uploadSamples: Record<string, Buffer> = {
  ".png": png,
  ".jpg": Buffer.from([255, 216, 255, 224]),
  ".jpeg": Buffer.from([255, 216, 255, 224]),
  ".webp": Buffer.from("RIFF0000WEBP"),
  ".gif": Buffer.from("GIF89a"),
  ".pdf": Buffer.from("%PDF-1.7\nfixture"),
  ".mp3": Buffer.from("ID3fixture"),
  ".wav": Buffer.from("RIFF0000WAVE"),
  ".ogg": Buffer.from("OggSfixture"),
  ".m4a": Buffer.from("0000ftypM4A "),
  ".mp4": Buffer.from("0000ftypisom"),
  ".webm": Buffer.from([26, 69, 223, 163]),
  ".pptx": Buffer.from("PK\x03\x04fixture"),
  ".glb": Buffer.from("glTFfixture"),
  ".gltf": Buffer.from('{"asset":{"version":"2.0"}}'),
  ".vtt": Buffer.from("WEBVTT\n\n00:00.000 --> 00:01.000\nTest caption.\n"),
};

test("upload signatures and filenames enforce every supported format and size limit", () => {
  for (const [extension, bytes] of Object.entries(uploadSamples)) {
    assert.equal(checkAsset(`sample${extension}`, bytes), extension);
    assert.throws(
      () =>
        checkAsset(`wrong${extension}`, Buffer.from("<html>invalid</html>")),
      /contents|Invalid GLTF|Invalid WebVTT/,
    );
  }
  for (const filename of [
    "../x.png",
    "..\\x.png",
    "C:\\temp\\x.png",
    "\\\\server\\x.png",
    "%2e%2e.png",
    "file.png:stream",
    "x.png\0",
    "x..png",
  ])
    assert.throws(() => checkAsset(filename, png), /filename/);
  assert.throws(() => checkAsset("empty.png", Buffer.alloc(0)), /20 MB/);
  assert.throws(
    () => checkAsset("large.png", Buffer.alloc(20 * 1024 * 1024 + 1)),
    /20 MB/,
  );
  assert.throws(
    () => checkAsset("script.svg", Buffer.from("<svg/>")),
    /Unsupported/,
  );
  assert.throws(
    () => checkAsset("page.html", Buffer.from("<html/>")),
    /Unsupported/,
  );
  assert.equal(
    checkAsset("captions.vtt", Buffer.from("\uFEFFWEBVTT\r\n\r\n")),
    ".vtt",
  );
  assert.equal(
    checkAsset("captions.vtt", Buffer.from("WEBVTT Captions\n\n")),
    ".vtt",
  );
  assert.throws(
    () => checkAsset("captions.vtt", Buffer.from("WEBVTTinvalid")),
    /Invalid WebVTT/,
  );
  assert.throws(
    () =>
      checkAsset(
        "captions.vtt",
        Buffer.concat([Buffer.from("WEBVTT\n"), Buffer.from([255])]),
      ),
    /Invalid WebVTT/,
  );
});

test("reference validation rejects executable URLs, traversal, and unexpected schema fields", async () => {
  assert.equal(isSafeReference("javascript:alert(1)"), false);
  assert.equal(isSafeReference("assets/../private.pdf"), false);
  assert.equal(isSafeReference("assets/%2e%2e/private.pdf"), false);
  for (const reference of [
    "assets/..\\private.png",
    "assets/a/%5c..%5cprivate.png",
    "file:///C:/private.png",
    "assets/C:/private.png",
    "https://user:password@example.com",
  ])
    assert.equal(isSafeReference(reference), false);
  assert.equal(isSafeReference("//example.com/file.pdf"), false);
  assert.equal(isSafeReference("https://example.com/file.pdf"), true);
  assert.equal(isSafeReference("assets/projects/2026/cover.png"), true);
  assert.equal(
    within(
      path.resolve("public/assets"),
      path.resolve("public/assets-escape/file"),
    ),
    false,
  );
  assert.throws(
    () => checkAsset("../evil.png", Buffer.from("not image")),
    /filename/,
  );
  assert.throws(
    () => checkAsset("evil.png", Buffer.from("<script>alert(1)</script>")),
    /contents/,
  );
  assert.throws(
    () => checkAsset("evil.svg", Buffer.from("<svg/>")),
    /Unsupported/,
  );
  const source = JSON.parse(
    await fs.readFile("src/content/portfolio.json", "utf8"),
  );
  validatePortfolio(source);
  assert.throws(
    () => validatePortfolio({ ...source, unknown: true }),
    /unrecognized/,
  );
  assert.throws(
    () =>
      validatePortfolio({
        ...source,
        projects: [{ ...source.projects[0], cover: "javascript:alert(1)" }],
      }),
    /assets/,
  );
  assert.throws(
    () =>
      validatePortfolio({
        ...source,
        projects: [source.projects[0], source.projects[0]],
      }),
    /unique ID/,
  );
  assert.throws(
    () =>
      validatePortfolio({
        ...source,
        projects: [
          {
            ...source.projects[0],
            blocks: [
              source.projects[0].blocks[0],
              source.projects[0].blocks[0],
            ],
          },
        ],
      }),
    /unique ID/,
  );
  assert.throws(
    () =>
      validatePortfolio({
        ...source,
        semesters: [
          {
            ...source.semesters[0],
            courses: [
              source.semesters[0].courses[0],
              source.semesters[0].courses[0],
            ],
          },
        ],
      }),
    /unique ID/,
  );
  assert.throws(
    () =>
      validatePortfolio({
        ...source,
        profile: {
          ...source.profile,
          photo: { ...source.profile.photo, src: "assets/wrong.pdf" },
        },
      }),
    /image file/,
  );
  const newProjects = [createValue(projectSchema), createValue(projectSchema)];
  validatePortfolio({ ...source, projects: newProjects });
  assert.notEqual(
    (newProjects[0] as { id: string }).id,
    (newProjects[1] as { id: string }).id,
  );
});

test("local API enforces origin/token, validates files, exports/imports assets, and persists across restarts", async () => {
  const fixture = await fs.mkdtemp(
    path.join(os.tmpdir(), "portfolio-editor-test-"),
  );
  const content = path.join(fixture, "src", "content");
  const assetDir = path.join(fixture, "public", "assets");
  await fs.mkdir(content, { recursive: true });
  await fs.mkdir(assetDir, { recursive: true });
  const source = JSON.parse(
    await fs.readFile("src/content/portfolio.json", "utf8"),
  ) as PortfolioData;
  await fs.writeFile(path.join(assetDir, "test.png"), png);
  await fs.writeFile(path.join(assetDir, "test.pdf"), uploadSamples[".pdf"]);
  await fs.writeFile(path.join(assetDir, "test.vtt"), uploadSamples[".vtt"]);
  await fs.writeFile(
    path.join(assetDir, "trusted.svg"),
    '<svg xmlns="http://www.w3.org/2000/svg"/>',
  );
  const data = mapAssetReferences(
    source,
    () => "https://example.com/placeholder",
  );
  data.profile.photo.src = "assets/test.png";
  data.profile.resume.src = "assets/test.pdf";
  data.profile.universityLogo = "assets/trusted.svg";
  data.projects[0].cover = "assets/test.png";
  data.profile.introduction = "assets/this-is-prose-not-a-file";
  data.piano.performances[0].captions = "assets/test.vtt";
  data.piano.performances[0].transcript = "assets/this-is-transcript-prose";
  const file = path.join(content, "portfolio.json");
  await fs.writeFile(file, JSON.stringify(data));
  let server: ViteDevServer | undefined;
  const origin = "http://127.0.0.1:5198";
  const start = async () => {
    server = await createServer({
      configFile: false,
      root: fixture,
      plugins: [localEditorPlugin()],
      server: { host: "127.0.0.1", port: 5198, strictPort: true },
      logLevel: "silent",
    });
    await server.listen();
  };
  try {
    await start();
    const session = await (await fetch(`${origin}/__portfolio/session`)).json();
    assert.ok(session.token);
    const send = (
      route: string,
      body: unknown,
      headers: Record<string, string> = {},
      method = "POST",
    ) =>
      fetch(`${origin}/__portfolio/${route}`, {
        method,
        headers: {
          "Content-Type": "application/json",
          Origin: origin,
          "X-Portfolio-Token": session.token,
          ...headers,
        },
        body: JSON.stringify(body),
      });
    assert.equal(
      (
        await send(
          "save",
          { data },
          { Origin: "https://attacker.example" },
          "PUT",
        )
      ).status,
      403,
    );
    assert.equal(
      (await send("save", { data }, { "X-Portfolio-Token": "wrong" }, "PUT"))
        .status,
      403,
    );
    assert.equal(
      (await send("save", { data }, { "Sec-Fetch-Site": "cross-site" }, "PUT"))
        .status,
      403,
    );
    const spoofedHostStatus = await new Promise<number | undefined>(
      (resolve, reject) => {
        const request = httpRequest(
          `${origin}/__portfolio/session`,
          { headers: { Host: "attacker.example:5198" } },
          (response) => {
            response.resume();
            resolve(response.statusCode);
          },
        );
        request.on("error", reject);
        request.end();
      },
    );
    assert.equal(spoofedHostStatus, 403);
    const oversized = await send(
      "save",
      { padding: "x".repeat(4 * 1024 * 1024) },
      {},
      "PUT",
    );
    assert.equal(oversized.status, 400);
    assert.match((await oversized.json()).error, /4 MB limit/);
    assert.equal(
      (await send("save", { data: { ...data, schemaVersion: 9 } }, {}, "PUT"))
        .status,
      400,
    );
    assert.equal(
      (
        await send("upload", {
          name: "script.svg",
          data: Buffer.from('<svg onload="alert(1)"/>').toString("base64"),
        })
      ).status,
      400,
    );
    assert.equal(
      (
        await send("upload", {
          name: "../../escape.png",
          data: png.toString("base64"),
        })
      ).status,
      400,
    );
    for (const [extension, bytes] of Object.entries(uploadSamples)) {
      const response = await send("upload", {
        name: `sample${extension}`,
        data: bytes.toString("base64"),
      });
      const result = await response.json();
      assert.equal(response.status, 200, result.error);
      assert.deepEqual(
        await fs.readFile(path.join(fixture, "public", result.src)),
        bytes,
      );
    }
    assert.equal(
      (await send("upload", { name: "test.png", data: "%invalidbase64%" }))
        .status,
      400,
    );
    const upload = await (
      await send("upload", { name: "test.png", data: png.toString("base64") })
    ).json();
    assert.match(upload.src, /^assets\/uploads\/[a-f0-9]{24}\.png$/);
    assert.deepEqual(
      await fs.readFile(path.join(fixture, "public", upload.src)),
      png,
    );
    data.profile.name = "Persistence verification";
    data.profile.photo.src = upload.src;
    assert.equal((await send("save", { data }, {}, "PUT")).status, 200);
    const archive = await (await send("export", { data })).json();
    assert.equal(archive.format, "kevin-yi-portfolio");
    assert.equal(Object.keys(archive.assets).length, 5);
    assert.equal(archive.assets["assets/this-is-prose-not-a-file"], undefined);
    const imported = await (await send("import", archive)).json();
    validatePortfolio(imported.data);
    assert.equal(imported.data.profile.name, "Persistence verification");
    assert.match(
      imported.data.piano.performances[0].captions,
      /^assets\/uploads\/[a-f0-9]+\.vtt$/,
    );
    assert.equal(
      imported.data.piano.performances[0].transcript,
      "assets/this-is-transcript-prose",
    );
    assert.equal(
      imported.data.profile.introduction,
      "assets/this-is-prose-not-a-file",
    );
    const malicious = {
      ...archive,
      assets: { "../escape.png": png.toString("base64") },
    };
    assert.equal((await send("import", malicious)).status, 400);
    const uploadedBefore = (
      await fs.readdir(path.join(assetDir, "uploads"))
    ).sort();
    const incomplete = structuredClone(archive);
    incomplete.assets["assets/test.png"] = Buffer.concat([
      png,
      Buffer.from("a different valid image payload"),
    ]).toString("base64");
    delete incomplete.assets["assets/test.pdf"];
    const rejected = await send("import", incomplete);
    assert.equal(rejected.status, 400);
    assert.match((await rejected.json()).error, /missing assets\/test.pdf/);
    assert.deepEqual(
      (await fs.readdir(path.join(assetDir, "uploads"))).sort(),
      uploadedBefore,
      "Archive validation must finish before writing any assets.",
    );
    const extra = structuredClone(archive);
    extra.assets["assets/unused.png"] = png.toString("base64");
    assert.equal((await send("import", extra)).status, 400);
    assert.deepEqual(
      (await fs.readdir(path.join(assetDir, "uploads"))).sort(),
      uploadedBefore,
    );
    await server!.close();
    await start();
    const reopened = await (
      await fetch(`${origin}/__portfolio/session`)
    ).json();
    assert.equal(reopened.data.profile.name, "Persistence verification");
    assert.notEqual(reopened.token, session.token);
    assert.equal(
      JSON.parse(await fs.readFile(file, "utf8")).profile.photo.src,
      upload.src,
    );
  } finally {
    await server?.close();
    // This is the exact directory created by mkdtemp above; no user workspace is removed.
    assert.ok(
      path.resolve(fixture).startsWith(path.resolve(os.tmpdir()) + path.sep),
    );
    await fs.rm(fixture, { recursive: true, force: true });
  }
});

test("directory symlinks and Windows junctions cannot redirect asset writes or exports", async () => {
  const fixture = await fs.mkdtemp(
    path.join(os.tmpdir(), "portfolio-path-test-"),
  );
  const outside = await fs.mkdtemp(
    path.join(os.tmpdir(), "portfolio-path-outside-"),
  );
  const contentDir = path.join(fixture, "src", "content");
  const publicDir = path.join(fixture, "public");
  await fs.mkdir(contentDir, { recursive: true });
  await fs.mkdir(publicDir);
  const data = JSON.parse(
    await fs.readFile("src/content/portfolio.json", "utf8"),
  );
  await fs.writeFile(
    path.join(contentDir, "portfolio.json"),
    JSON.stringify(data),
  );
  const linkedAssets = path.join(publicDir, "assets");
  let server: ViteDevServer | undefined;
  try {
    await fs.symlink(
      outside,
      linkedAssets,
      process.platform === "win32" ? "junction" : "dir",
    );
    server = await createServer({
      configFile: false,
      root: fixture,
      plugins: [localEditorPlugin()],
      server: { host: "127.0.0.1", port: 5198, strictPort: true },
      logLevel: "silent",
    });
    await server.listen();
    const origin = "http://127.0.0.1:5198";
    const session = await (await fetch(`${origin}/__portfolio/session`)).json();
    const response = await fetch(`${origin}/__portfolio/upload`, {
      method: "POST",
      headers: {
        Origin: origin,
        "Content-Type": "application/json",
        "X-Portfolio-Token": session.token,
      },
      body: JSON.stringify({ name: "test.png", data: png.toString("base64") }),
    });
    assert.equal(response.status, 400);
    assert.match((await response.json()).error, /symlinks or junctions/);
    assert.deepEqual(
      await fs.readdir(outside),
      [],
      "Validation must not create even an uploads folder outside the repository.",
    );
    await fs.writeFile(path.join(outside, "test.png"), png);
    const exported = mapAssetReferences(data, () => "assets/test.png");
    // Preserve resource type validation while testing just the profile image reference.
    const safeExport = mapAssetReferences(
      data,
      () => "https://example.com/asset",
    );
    safeExport.profile.photo.src = exported.profile.photo.src;
    const exportResponse = await fetch(`${origin}/__portfolio/export`, {
      method: "POST",
      headers: {
        Origin: origin,
        "Content-Type": "application/json",
        "X-Portfolio-Token": session.token,
      },
      body: JSON.stringify({ data: safeExport }),
    });
    assert.equal(exportResponse.status, 400);
    assert.match((await exportResponse.json()).error, /outside the repository/);
  } finally {
    await server?.close();
    await fs.unlink(linkedAssets).catch(() => undefined);
    for (const directory of [fixture, outside]) {
      assert.ok(
        path
          .resolve(directory)
          .startsWith(path.resolve(os.tmpdir()) + path.sep),
      );
      await fs.rm(directory, { recursive: true, force: true });
    }
  }
});
