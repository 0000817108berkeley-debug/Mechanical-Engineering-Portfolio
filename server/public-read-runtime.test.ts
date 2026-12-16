import assert from "node:assert/strict";
import { test } from "node:test";
import { build } from "esbuild";
import { Miniflare } from "miniflare";

async function createRuntime(
  options: { manifest?: Record<string, number>; explicitLength?: boolean } = {},
) {
  const result = await build({
    stdin: {
      contents: `import worker from './server/hosted.ts';
        export default { fetch(request) {
          return worker.fetch(request, {
            SITE_ORIGIN:'https://portfolio.test', PUBLIC_SITE_ORIGIN:'https://pages.test',
            ASSETS: { fetch(request) {
              const bytes = new Uint8Array(2 * 1024 * 1024);
              for(let i=0;i<bytes.length;i++) bytes[i]=i%251;
              const pathname = new URL(request.url).pathname;
              const headers = {'Content-Type':'application/pdf', ETag:'"runtime"'};
              if (${!!options.explicitLength} || pathname.endsWith('/explicit.pdf')) headers['Content-Length']=String(bytes.length);
              if (pathname.endsWith('/invalid-length.pdf')) headers['Content-Length']='invalid';
              if (pathname.endsWith('/encoded.pdf')) headers['Content-Encoding']='gzip';
              return new Response(request.method==='HEAD'?null:bytes, {headers});
            }},
            BUCKET: {
              head: async () => ({size:64,httpEtag:'"r2"'}),
              get: async (key, options) => {
                if(key!=='uploads/000000000000000000000000.pdf') return null;
                const bytes=new Uint8Array(64).fill(7), range=options?.range;
                return {size:64,httpEtag:'"r2"',httpMetadata:{contentType:'application/pdf'},body:new Response(range?bytes.slice(range.offset,range.offset+range.length):bytes).body};
              }
            }
          });
        }};`,
      resolveDir: process.cwd(),
      sourcefile: "public-read-runtime-fixture.ts",
    },
    write: false,
    bundle: true,
    format: "esm",
    platform: "browser",
    target: "es2022",
    conditions: ["workerd", "browser"],
    external: ["node:*", "cloudflare:workers"],
    define: options.manifest
      ? { __PORTFOLIO_ASSET_LENGTHS__: JSON.stringify(options.manifest) }
      : {},
  });
  assert(result.outputFiles?.length);
  return new Miniflare({
    cf: false,
    telemetry: { enabled: false },
    workers: [
      {
        config: {
          name: "public-read-fixture",
          compatibilityDate: "2026-12-16",
          compatibilityFlags: ["nodejs_compat"],
          manifest: {
            mainModule: "index.js",
            modules: {
              "index.js": { type: "esm", contents: result.outputFiles[0].text },
            },
          },
        },
      },
    ],
  });
}

test("actual Workerd emits fixed-length streaming206 from an always200 bundled asset", async () => {
  const runtime = await createRuntime({ explicitLength: true });
  try {
    const url =
      "https://portfolio.test/api/public-assets/assets/resume/runtime.pdf";
    const headers = { Origin: "https://pages.test", Range: "bytes=17-1040" };
    const response = await runtime.dispatchFetch(url, { headers });
    assert.equal(response.status, 206);
    assert.equal(response.headers.get("Content-Length"), "1024");
    assert.equal(
      response.headers.get("Content-Range"),
      "bytes 17-1040/2097152",
    );
    assert.equal(
      response.headers.get("Access-Control-Allow-Origin"),
      "https://pages.test",
    );
    assert.deepEqual(
      new Uint8Array(await response.arrayBuffer()),
      Uint8Array.from({ length: 1024 }, (_, i) => (17 + i) % 251),
    );
    const head = await runtime.dispatchFetch(url, { method: "HEAD", headers });
    assert.equal(head.status, 206);
    assert.equal(head.headers.get("Content-Length"), "1024");
    assert.equal((await head.arrayBuffer()).byteLength, 0);
    const invalid = await runtime.dispatchFetch(url, {
      headers: { ...headers, Range: "bytes=2097152-" },
    });
    assert.equal(invalid.status, 416);
    assert.equal(invalid.headers.get("Content-Range"), "bytes */2097152");
    assert.equal((await invalid.arrayBuffer()).byteLength, 0);
  } finally {
    await runtime.dispose();
  }
});

test("Workerd uses bundled size metadata only when native length is absent, with R2 and explicit headers taking precedence", async () => {
  const runtime = await createRuntime({
    manifest: {
      "/assets/resume/runtime.pdf": 2097152,
      "/assets/resume/explicit.pdf": 12,
      "/assets/resume/encoded.pdf": 2097152,
      "/assets/resume/invalid-length.pdf": 2097152,
      "/assets/resume/fractional.pdf": 1.5,
      "/assets/resume/negative.pdf": -1,
      "/assets/uploads/000000000000000000000000.pdf": 9999,
    },
  });
  const base = "https://portfolio.test/api/public-assets/assets/";
  const headers = { Origin: "https://pages.test", Range: "bytes=17-1040" };
  try {
    const full = await runtime.dispatchFetch(base + "resume/runtime.pdf", {
      headers: { Origin: "https://pages.test" },
    });
    assert.equal(full.status, 200);
    assert.equal(full.headers.get("Accept-Ranges"), "bytes");
    assert.equal(full.headers.get("Content-Length"), "2097152");
    assert.equal((await full.arrayBuffer()).byteLength, 2097152);
    const response = await runtime.dispatchFetch(base + "resume/runtime.pdf", {
      headers,
    });
    assert.equal(response.status, 206);
    assert.equal(response.headers.get("Content-Length"), "1024");
    assert.equal(
      response.headers.get("Content-Range"),
      "bytes 17-1040/2097152",
    );
    assert.deepEqual(
      new Uint8Array(await response.arrayBuffer()),
      Uint8Array.from({ length: 1024 }, (_, i) => (17 + i) % 251),
    );
    const head = await runtime.dispatchFetch(base + "resume/runtime.pdf", {
      method: "HEAD",
      headers,
    });
    assert.equal(head.status, 206);
    assert.equal(head.headers.get("Content-Length"), "1024");
    assert.equal((await head.arrayBuffer()).byteLength, 0);
    const invalid = await runtime.dispatchFetch(base + "resume/runtime.pdf", {
      headers: { ...headers, Range: "bytes=2097152-" },
    });
    assert.equal(invalid.status, 416);
    assert.equal(invalid.headers.get("Content-Range"), "bytes */2097152");
    const explicit = await runtime.dispatchFetch(base + "resume/explicit.pdf", {
      headers,
    });
    assert.equal(explicit.status, 206);
    assert.equal(
      explicit.headers.get("Content-Range"),
      "bytes 17-1040/2097152",
    );
    assert.equal((await explicit.arrayBuffer()).byteLength, 1024);
    const unknown = await runtime.dispatchFetch(base + "resume/unlisted.pdf", {
      headers,
    });
    assert.equal(unknown.status, 200);
    assert.equal((await unknown.arrayBuffer()).byteLength, 2097152);
    for (const name of ["invalid-length", "fractional", "negative"]) {
      const unchanged = await runtime.dispatchFetch(
        base + `resume/${name}.pdf`,
        { headers },
      );
      assert.equal(unchanged.status, 200, name);
      assert.equal(unchanged.headers.get("Content-Range"), null);
      assert.equal((await unchanged.arrayBuffer()).byteLength, 2097152);
    }
    const encoded = await runtime.dispatchFetch(base + "resume/encoded.pdf", {
      method: "HEAD",
      headers,
    });
    assert.equal(encoded.status, 200);
    assert.equal(encoded.headers.get("Content-Range"), null);
    const r2 = await runtime.dispatchFetch(
      base + "uploads/000000000000000000000000.pdf",
      { headers: { ...headers, Range: "bytes=0-15" } },
    );
    assert.equal(r2.status, 206);
    assert.equal(r2.headers.get("Content-Range"), "bytes 0-15/64");
    assert.deepEqual(
      new Uint8Array(await r2.arrayBuffer()),
      new Uint8Array(16).fill(7),
    );
  } finally {
    await runtime.dispose();
  }
});

test("Workerd safely passes through a full response when both native length and build metadata are absent", async () => {
  const runtime = await createRuntime();
  try {
    const url =
      "https://portfolio.test/api/public-assets/assets/resume/runtime.pdf";
    const headers = { Origin: "https://pages.test", Range: "bytes=0-1023" };
    const response = await runtime.dispatchFetch(url, { headers });
    assert.equal(response.status, 200);
    assert.equal(response.headers.get("Content-Range"), null);
    // The runtime adds this outgoing header even though it was absent inside ASSETS.
    assert.equal(response.headers.get("Content-Length"), "2097152");
    assert.equal((await response.arrayBuffer()).byteLength, 2097152);
    const head = await runtime.dispatchFetch(url, { method: "HEAD", headers });
    assert.equal(head.status, 200);
    assert.equal(head.headers.get("Content-Length"), null);
    assert.equal((await head.arrayBuffer()).byteLength, 0);
  } finally {
    await runtime.dispose();
  }
});
