import assert from "node:assert/strict";
import { test } from "node:test";
import initialData from "../src/content/portfolio.json";
import type { PortfolioData } from "../src/types";
import { HostedPortfolioStorage } from "../src/editor/hosted-storage";
import { mapAssetReferences } from "../src/editor/schema";
import type { PortfolioArchive } from "../src/editor/storage";
import { blobAsBase64, decodeBase64 } from "../src/editor/base64";

const png = Buffer.from(
  "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVQIHWP4z8DwHwAFgAI/ScLbtAAAAABJRU5ErkJggg==",
  "base64",
);
const pdf = Buffer.from("%PDF-1.7\nfixture");
const svg = Buffer.from(
  '<svg xmlns="http://www.w3.org/2000/svg"><path d="M0 0"/></svg>',
);
const json = (value: unknown, status = 200) =>
  new Response(JSON.stringify(value), {
    status,
    headers: { "Content-Type": "application/json" },
  });

test("base64 helpers preserve padding and every byte through the 20 MB file boundary", async () => {
  for (const size of [0, 1, 2, 3, 256, 32769, 20 * 1024 * 1024]) {
    const bytes = new Uint8Array(size);
    for (let index = 0; index < size; index++) bytes[index] = index % 256;
    const encoded = await blobAsBase64(new Blob([bytes]));
    assert.equal(encoded, Buffer.from(bytes).toString("base64"));
    assert.deepEqual(decodeBase64(encoded), bytes);
  }
  assert.throws(() => decodeBase64("not base64!"));
});

test("hosted archives reject traversal and executable references before network access", async (t) => {
  let requests = 0;
  t.mock.method(globalThis, "fetch", async () => {
    requests++;
    throw new Error("Unexpected network access");
  });
  const store = new HostedPortfolioStorage();
  for (const reference of [
    "assets/../escape.png",
    "assets/%2e%2e/escape.png",
    "assets/%252e%252e/escape.png",
    "assets/%5cescape.png",
    "assets/..\\escape.png",
    "assets//photo.png",
    "assets/./photo.png",
    "/assets/photo.png",
    "//outside.example/photo.png",
    "C:\\photo.png",
    "assets/photo.png?download=1",
    "assets/photo.png#fragment",
    "javascript:alert(1)",
    "data:image/png;base64,AAAA",
    "file:///photo.png",
    "http://outside.example/photo.png",
    "https://user:password@outside.example/photo.png",
  ]) {
    const data = portfolio();
    data.profile.photo.src = reference;
    await assert.rejects(
      store.importData(archive(data, { [reference]: png })),
      /Portfolio\.profile\.photo\.src/,
    );
    await assert.rejects(
      store.exportData(data),
      /Portfolio\.profile\.photo\.src/,
    );
  }
  assert.equal(requests, 0);
});

test("hosted archive paths with spaces retain remote references and snapshot data across awaits", async (t) => {
  const data = portfolio(),
    reference = "assets/Project 2026/Cover Image.PNG";
  data.profile.photo.src = reference;
  data.profile.resume.src =
    "https://remote.example/assets/resume.pdf?version=2";
  data.profile.resume.kind = "pdf";
  const originalName = data.profile.name;
  let release: (() => void) | undefined;
  const requests: string[] = [];
  t.mock.method(
    globalThis,
    "fetch",
    async (input: string, init?: RequestInit) => {
      requests.push(input);
      if (input === "/api/upload") {
        assert.equal(
          new Headers(init?.headers).get("X-File-Name"),
          "Cover Image.PNG",
        );
        return json({ src: "assets/uploads/000000000000000000000001.png" });
      }
      assert.equal(input, `/${reference}`);
      await new Promise<void>((resolve) => {
        release = resolve;
      });
      return new Response(png, { headers: { "Content-Type": "image/png" } });
    },
  );
  const store = new HostedPortfolioStorage();
  const pending = store.exportData(data);
  data.profile.name = "Changed after export began";
  assert.ok(release);
  release();
  const exported = await pending;
  assert.equal(exported.data.profile.name, originalName);
  exported.assets["assets/../unused.png"] = png.toString("base64");
  const imported = await store.importData(exported);
  assert.equal(
    imported.profile.photo.src,
    "assets/uploads/000000000000000000000001.png",
  );
  assert.equal(
    imported.profile.resume.src,
    "https://remote.example/assets/resume.pdf?version=2",
  );
  assert.deepEqual(requests, [`/${reference}`, "/api/upload"]);
});
function portfolio() {
  return mapAssetReferences(
    initialData as unknown as PortfolioData,
    (reference) => `https://files.example/${reference}`,
  );
}
function archive(
  data: PortfolioData,
  assets: Record<string, Uint8Array>,
): PortfolioArchive {
  return {
    format: "kevin-yi-portfolio",
    version: 1,
    data,
    assets: Object.fromEntries(
      Object.entries(assets).map(([name, bytes]) => [
        name,
        Buffer.from(bytes).toString("base64"),
      ]),
    ),
  };
}
function mediaPortfolio(extension: string, reference: string) {
  const data = portfolio();
  if (extension === "vtt") data.profile.resume.captions = reference;
  else if (extension === "pptx") data.profile.resume.original = reference;
  else if (["glb", "gltf"].includes(extension))
    data.projects[0].blocks = [
      { id: "model-fixture", type: "model", title: "Model", src: reference },
    ];
  else {
    data.profile.resume.kind = ["mp3", "wav", "ogg", "m4a"].includes(extension)
      ? "audio"
      : ["mp4", "webm"].includes(extension)
        ? "video"
        : extension === "pdf"
          ? "pdf"
          : "image";
    data.profile.resume.src = reference;
  }
  return data;
}

test("hosted archives round-trip referenced files, deduplicate assets, and do not save until requested", async (t) => {
  const data = portfolio();
  data.profile.photo.src = "assets/photo.png";
  data.profile.universityLogo = "assets/photo.png";
  data.profile.resume.src = "assets/resume.pdf";
  data.profile.resume.kind = "pdf";
  data.profile.introduction =
    "A mention of assets/unrelated.png is prose, not a file reference.";
  const files = new Map([
    ["/assets/photo.png", [png, "image/png"]],
    ["/assets/resume.pdf", [pdf, "application/pdf"]],
  ]);
  const uploads: string[] = [],
    saves: unknown[] = [];
  t.mock.method(
    globalThis,
    "fetch",
    async (input: string, init?: RequestInit) => {
      if (input === "/api/auth/session")
        return json({
          authenticated: true,
          csrfToken: "test-token",
          hasPasskeys: false,
        });
      if (input === "/api/portfolio") {
        if (init?.method === "PUT") {
          saves.push(JSON.parse(String(init.body)));
          return json({ revision: 5 });
        }
        return json({ data, revision: 4 });
      }
      if (input === "/api/upload") {
        assert.equal(
          new Headers(init?.headers).get("X-CSRF-Token"),
          "test-token",
        );
        const name = new Headers(init?.headers).get("X-File-Name")!;
        uploads.push(name);
        return json({
          src: `assets/uploads/${uploads.length.toString().padStart(24, "0")}.${name.split(".").pop()}`,
        });
      }
      const file = files.get(input);
      assert.ok(file, input);
      return new Response(file[0], {
        headers: { "Content-Type": String(file[1]) },
      });
    },
  );
  const store = new HostedPortfolioStorage();
  await store.open();
  const exported = await store.exportData(data);
  assert.deepEqual(Object.keys(exported.assets), [
    "assets/photo.png",
    "assets/resume.pdf",
  ]);
  assert.deepEqual(
    Buffer.from(exported.assets["assets/photo.png"], "base64"),
    png,
  );
  assert.notEqual(exported.data, data);
  exported.assets["assets/unused.exe"] = "malformed unused file is ignored";
  const imported = await store.importData(exported);
  assert.equal(uploads.length, 2);
  assert.equal(imported.profile.photo.src, imported.profile.universityLogo);
  assert.equal(
    imported.profile.photo.src,
    "assets/uploads/000000000000000000000001.png",
  );
  assert.equal(
    imported.profile.resume.src,
    "assets/uploads/000000000000000000000002.pdf",
  );
  assert.equal(imported.profile.introduction, data.profile.introduction);
  assert.equal(data.profile.photo.src, "assets/photo.png");
  assert.equal(
    saves.length,
    0,
    "Import stages a draft; it must not publish it.",
  );
  await store.save(imported);
  assert.equal((saves[0] as { revision: number }).revision, 4);
});

test("hosted export rejects missing, HTML fallback, wrong MIME, empty, partial and oversized assets", async (t) => {
  const data = portfolio();
  data.profile.photo.src = "assets/photo.png";
  const cases: Array<() => Response> = [
    () => new Response("missing", { status: 404 }),
    () =>
      new Response("<!doctype html><html>SPA</html>", {
        headers: { "Content-Type": "text/html" },
      }),
    () =>
      new Response("<!doctype html><html>SPA</html>", {
        headers: { "Content-Type": "image/png" },
      }),
    () => new Response(png, { headers: { "Content-Type": "application/pdf" } }),
    () =>
      new Response(new Uint8Array(), {
        headers: { "Content-Type": "image/png" },
      }),
    () =>
      new Response(png, {
        status: 206,
        headers: { "Content-Type": "image/png" },
      }),
    () =>
      new Response(png, {
        headers: {
          "Content-Type": "image/png",
          "Content-Length": String(20 * 1024 * 1024 + 1),
        },
      }),
  ];
  let current = cases[0];
  t.mock.method(globalThis, "fetch", async () => current());
  for (const item of cases) {
    current = item;
    await assert.rejects(new HostedPortfolioStorage().exportData(data));
  }
  let cancelled = false,
    chunks = 0;
  current = () =>
    new Response(
      new ReadableStream({
        pull(controller) {
          controller.enqueue(
            chunks++ === 0
              ? new Uint8Array(20 * 1024 * 1024)
              : new Uint8Array(1),
          );
        },
        cancel() {
          cancelled = true;
        },
      }),
      { headers: { "Content-Type": "image/png" } },
    );
  await assert.rejects(new HostedPortfolioStorage().exportData(data), /60 MB/);
  assert.equal(
    cancelled,
    true,
    "A response without Content-Length must still stop reading at the file limit.",
  );
  current = () =>
    new Response(png, {
      headers: { "Content-Type": "application/octet-stream" },
    });
  assert.ok(
    (await new HostedPortfolioStorage().exportData(data)).assets[
      "assets/photo.png"
    ],
  );
});

test("hosted import preflights all bytes and trusted SVGs before any upload", async (t) => {
  let requests = 0;
  t.mock.method(globalThis, "fetch", async (input: string) => {
    requests++;
    assert.notEqual(
      input,
      "/api/upload",
      "No file may upload before the complete archive passes validation.",
    );
    return new Response(svg, { headers: { "Content-Type": "image/svg+xml" } });
  });
  const store = new HostedPortfolioStorage();
  const data = portfolio();
  data.profile.photo.src = "assets/photo.png";
  data.profile.resume.src = "assets/resume.pdf";
  data.profile.resume.kind = "pdf";
  await assert.rejects(
    store.importData(
      archive(data, {
        "assets/photo.png": png,
        "assets/resume.pdf": Buffer.from("<html>wrong bytes</html>"),
      }),
    ),
    /contents/,
  );
  const missing = archive(data, { "assets/photo.png": png });
  await assert.rejects(store.importData(missing), /Missing or invalid/);
  data.profile.resume.src = `assets/${"a".repeat(181)}.pdf`;
  await assert.rejects(
    store.importData(
      archive(data, {
        "assets/photo.png": png,
        [data.profile.resume.src]: pdf,
      }),
    ),
    /filename/,
  );
  data.profile.resume.src = "https://files.example/resume.pdf";
  data.profile.universityLogo = "assets/logo.svg";
  await assert.rejects(
    store.importData(
      archive(data, {
        "assets/photo.png": png,
        "assets/logo.svg": Buffer.from("<html>SPA</html>"),
      }),
    ),
    /contents/,
  );
  assert.equal(
    requests,
    0,
    "Invalid local content should fail before even fetching trusted SVGs.",
  );
  await assert.rejects(
    store.importData(
      archive(data, {
        "assets/photo.png": png,
        "assets/logo.svg": Buffer.from(
          '<svg xmlns="http://www.w3.org/2000/svg"/>',
        ),
      }),
    ),
    /original bundled SVG/,
  );
  assert.equal(requests, 1);
});

test("uploaded SVG logos can be restored without an existing hosted file", async (t) => {
  const data = portfolio();
  const path = "assets/uploads/000000000000000000000001.svg";
  data.profile.githubLogo = path;
  let writes = 0;
  t.mock.method(globalThis, "fetch", async (input: string) => {
    assert.equal(input, "/api/upload");
    writes++;
    return json({ src: path });
  });
  const store = new HostedPortfolioStorage();
  await assert.rejects(
    store.importData(
      archive(data, {
        [path]: Buffer.from(
          '<svg xmlns="http://www.w3.org/2000/svg"><script/></svg>',
        ),
      }),
    ),
    /Unsupported/,
  );
  assert.equal(writes, 0);
  assert.deepEqual(
    await store.importData(archive(data, { [path]: svg })),
    data,
  );
  assert.equal(writes, 1);
});

test("SVG restoration rejects SPA fallback and preserves only byte-identical trusted originals", async (t) => {
  const data = portfolio();
  data.profile.universityLogo = "assets/logo.svg";
  const bundle = archive(data, { "assets/logo.svg": svg });
  let response = () =>
    new Response("<html>SPA</html>", {
      headers: { "Content-Type": "text/html" },
    });
  t.mock.method(globalThis, "fetch", async (input: string) => {
    assert.equal(input, "/assets/logo.svg");
    return response();
  });
  const store = new HostedPortfolioStorage();
  await assert.rejects(store.importData(bundle), /missing or.*content type/);
  response = () =>
    new Response("<html>SPA</html>", {
      headers: { "Content-Type": "image/svg+xml" },
    });
  await assert.rejects(store.importData(bundle), /contents/);
  response = () =>
    new Response(svg, {
      headers: { "Content-Type": "image/svg+xml; charset=utf-8" },
    });
  const imported = await store.importData(bundle);
  assert.equal(imported.profile.universityLogo, "assets/logo.svg");
  assert.equal(
    (await store.exportData(data)).assets["assets/logo.svg"],
    svg.toString("base64"),
  );
});

test("failed uploads and revision conflicts preserve the saved baseline and never retry an overwrite", async (t) => {
  const saved = portfolio(),
    draft = structuredClone(saved);
  draft.profile.name = "Unsaved fixture edit";
  draft.profile.photo.src = "assets/photo.png";
  draft.profile.resume.src = "assets/resume.pdf";
  draft.profile.resume.kind = "pdf";
  const saves: number[] = [];
  let uploaded = 0,
    revision = 8,
    conflict = true;
  t.mock.method(
    globalThis,
    "fetch",
    async (input: string, init?: RequestInit) => {
      if (input === "/api/auth/session")
        return json({
          authenticated: true,
          csrfToken: "test-token",
          hasPasskeys: false,
        });
      if (input === "/api/upload") {
        if (++uploaded === 2) throw new TypeError("Network unavailable");
        return json({ src: "assets/uploads/000000000000000000000001.png" });
      }
      assert.equal(input, "/api/portfolio");
      if (init?.method === "PUT") {
        saves.push(JSON.parse(String(init.body)).revision);
        return conflict
          ? json({ error: "The portfolio was saved from another tab." }, 409)
          : json({ revision: revision + 1 });
      }
      return json({ data: saved, revision });
    },
  );
  const store = new HostedPortfolioStorage();
  await store.open();
  await assert.rejects(
    store.importData(
      archive(draft, { "assets/photo.png": png, "assets/resume.pdf": pdf }),
    ),
    /Network unavailable/,
  );
  assert.equal(uploaded, 2);
  assert.equal(saves.length, 0);
  assert.notEqual(saved.profile.name, draft.profile.name);
  await assert.rejects(store.save(draft), /another tab/);
  await assert.rejects(store.save(draft), /another tab/);
  assert.deepEqual(saves, [8, 8]);
  assert.equal(draft.profile.name, "Unsaved fixture edit");
  revision = 9;
  conflict = false;
  assert.deepEqual(await store.open(), saved);
  await store.save(draft);
  assert.deepEqual(
    saves,
    [8, 8, 9],
    "A newer revision is adopted only after explicitly reopening saved content.",
  );
});

test("hosted storage rejects invalid API responses without adopting unsafe references or revisions", async (t) => {
  const data = portfolio();
  let response = () => json({ data, revision: 2 });
  t.mock.method(globalThis, "fetch", async (input: string) =>
    input === "/api/auth/session"
      ? json({
          authenticated: true,
          csrfToken: "test-token",
          hasPasskeys: false,
        })
      : response(),
  );
  const store = new HostedPortfolioStorage();
  await store.open();
  response = () =>
    new Response("<html>SPA</html>", {
      headers: { "Content-Type": "text/html" },
    });
  await assert.rejects(store.save(data), /Unable to connect/);
  response = () => json({ revision: 2 });
  await assert.rejects(store.save(data), /save could not be confirmed/);
  response = () => json({ src: "https://outside.example/file.png" });
  await assert.rejects(
    store.upload(new File([png], "photo.png")),
    /valid uploaded file reference/,
  );
  response = () => json({ data, revision: "3" });
  await assert.rejects(store.open(), /revision could not be read/);
});

test("hosted archives accept all supported upload formats and reject invalid text media before writing", async (t) => {
  const examples: Array<[string, Buffer, string]> = [
    ["png", png, "image/png"],
    ["jpg", Buffer.from([255, 216, 255, 0]), "image/jpeg"],
    ["jpeg", Buffer.from([255, 216, 255, 0]), "image/jpeg"],
    ["webp", Buffer.from("RIFFxxxxWEBP"), "image/webp"],
    ["gif", Buffer.from("GIF89a"), "image/gif"],
    ["pdf", pdf, "application/pdf"],
    ["mp3", Buffer.from("ID3fixture"), "audio/mpeg"],
    ["wav", Buffer.from("RIFFxxxxWAVE"), "audio/wav"],
    ["ogg", Buffer.from("OggSfixture"), "audio/ogg"],
    ["m4a", Buffer.from("xxxxftyp"), "audio/mp4"],
    ["mp4", Buffer.from("xxxxftyp"), "video/mp4"],
    ["webm", Buffer.from([26, 69, 223, 163, 0]), "video/webm"],
    [
      "pptx",
      Buffer.from("PK\x03\x04fixture"),
      "application/vnd.openxmlformats-officedocument.presentationml.presentation",
    ],
    ["glb", Buffer.from("glTFfixture"), "model/gltf-binary"],
    ["gltf", Buffer.from('{"asset":{"version":"2.0"}}'), "model/gltf+json"],
    [
      "vtt",
      Buffer.from("\ufeffWEBVTT\n\n00:00.000 --> 00:01.000\nCaption\n"),
      "text/vtt; charset=utf-8",
    ],
  ];
  let current = examples[0],
    uploads = 0;
  t.mock.method(globalThis, "fetch", async (input: string) => {
    if (input === "/api/upload") {
      uploads++;
      return json({
        src: `assets/uploads/000000000000000000000001.${current[0]}`,
      });
    }
    return new Response(new Uint8Array(current[1]), {
      headers: { "Content-Type": current[2] },
    });
  });
  const store = new HostedPortfolioStorage();
  for (const example of examples) {
    current = example;
    const reference = `assets/file.${example[0]}`,
      data = mediaPortfolio(example[0], reference);
    const exported = await store.exportData(data);
    assert.equal(exported.assets[reference], example[1].toString("base64"));
    const imported = await store.importData(exported);
    const references: string[] = [];
    mapAssetReferences(imported, (value) => {
      references.push(value);
      return value;
    });
    assert.ok(
      references.includes(
        `assets/uploads/000000000000000000000001.${example[0]}`,
      ),
    );
  }
  assert.equal(uploads, examples.length);
  for (const [extension, invalid] of [
    ["vtt", Buffer.from([255, 254])],
    ["vtt", Buffer.from("WEBVTTinvalid")],
    ["gltf", Buffer.from("{}")],
  ] as const) {
    const reference = `assets/file.${extension}`,
      data = mediaPortfolio(extension, reference);
    await assert.rejects(
      store.importData(archive(data, { [reference]: invalid })),
      /Invalid WebVTT|Invalid GLTF/,
    );
  }
  assert.equal(uploads, examples.length);
});
