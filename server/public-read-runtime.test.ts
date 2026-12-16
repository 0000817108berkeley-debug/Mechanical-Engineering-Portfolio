import assert from "node:assert/strict";
import { test } from "node:test";
import { build } from "esbuild";
import { Miniflare } from "miniflare";

test("actual Workerd emits fixed-length streaming206 from an always200 bundled asset", async () => {
  const result = await build({
    stdin: {
      contents: `import worker from './server/hosted.ts';
        export default { fetch(request) {
          return worker.fetch(request, {
            SITE_ORIGIN:'https://portfolio.test', PUBLIC_SITE_ORIGIN:'https://pages.test',
            ASSETS: { fetch(request) {
              const bytes = new Uint8Array(2 * 1024 * 1024);
              for(let i=0;i<bytes.length;i++) bytes[i]=i%251;
              return new Response(request.method==='HEAD'?null:bytes, {headers:{
                'Content-Type':'application/pdf', 'Content-Length':String(bytes.length), ETag:'"runtime"'
              }});
            }}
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
  });
  const runtime = new Miniflare({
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
