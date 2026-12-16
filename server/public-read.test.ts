import assert from "node:assert/strict";
import { test } from "node:test";
import worker from "./hosted";
import { hostedFixture } from "./hosted-test-fixture";

const publicOrigin = "https://0000817108berkeley-debug.github.io";
const publicHeaders = { Origin: publicOrigin };
const assetRoute = "/api/public-assets/assets/";

function allowsAnonymousRead(response: Response, origin = publicOrigin) {
  assert.equal(response.headers.get("Access-Control-Allow-Origin"), origin);
  assert.equal(response.headers.get("Access-Control-Allow-Credentials"), null);
  assert.equal(response.headers.get("Set-Cookie"), null);
  assert.match(response.headers.get("Vary")!, /(?:^|,\s*)Origin(?:,|$)/);
  for (const name of [
    "Accept-Ranges",
    "Content-Range",
    "ETag",
    "Content-Length",
    "Content-Disposition",
  ])
    assert(
      response.headers.get("Access-Control-Expose-Headers")?.includes(name),
    );
}

test("configured public origin reads JSON without relaxing owner origin, credentials, or CSRF", async () => {
  const f = await hostedFixture();
  f.env.PUBLIC_SITE_ORIGIN = publicOrigin;
  try {
    const read = await f.request("/api/portfolio", { headers: publicHeaders });
    assert.equal(read.status, 200);
    allowsAnonymousRead(read);
    const initial = (await read.json()) as { revision: number; data: unknown };
    assert.equal(initial.revision, 0);
    assert(initial.data);
    const etag = read.headers.get("ETag")!;
    const cached = await f.request("/api/portfolio", {
      headers: { ...publicHeaders, "If-None-Match": etag },
    });
    assert.equal(cached.status, 304);
    allowsAnonymousRead(cached);
    assert.equal(cached.body, null);
    const head = await f.request("/api/portfolio", {
      method: "HEAD",
      headers: publicHeaders,
    });
    assert.equal(head.status, 200);
    assert.equal(head.body, null);
    assert.equal(head.headers.get("ETag"), etag);
    allowsAnonymousRead(head);

    for (const origin of [
      undefined,
      "https://attacker.test",
      publicOrigin + ".attacker.test",
      "null",
    ]) {
      const response = await f.request("/api/portfolio", {
        headers: origin ? { Origin: origin } : {},
      });
      assert.equal(response.status, 200);
      assert.equal(response.headers.get("Access-Control-Allow-Origin"), null);
      assert.match(response.headers.get("Vary")!, /Origin/);
    }
    const wrongHost = await worker.fetch(
      new Request("https://wrong.test/api/portfolio", {
        headers: publicHeaders,
      }),
      f.env,
    );
    assert.equal(wrongHost.headers.get("Access-Control-Allow-Origin"), null);
    for (const configured of [
      undefined,
      "*",
      publicOrigin + "/",
      "http://insecure.test",
    ]) {
      f.env.PUBLIC_SITE_ORIGIN = configured;
      const response = await f.request("/api/portfolio", {
        headers: publicHeaders,
      });
      assert.equal(response.headers.get("Access-Control-Allow-Origin"), null);
    }
    f.env.PUBLIC_SITE_ORIGIN = publicOrigin;

    const options = {
      method: "OPTIONS",
      headers: {
        ...publicHeaders,
        "Access-Control-Request-Method": "GET",
        "Access-Control-Request-Headers": "Range, If-Range, If-None-Match",
      },
    };
    const preflight = await f.request("/api/portfolio", options);
    assert.equal(preflight.status, 204);
    assert.equal(preflight.body, null);
    allowsAnonymousRead(preflight);
    assert.equal(
      preflight.headers.get("Access-Control-Allow-Methods"),
      "GET, HEAD, OPTIONS",
    );
    for (const headers of [
      { ...options.headers, "Access-Control-Request-Method": "PUT" },
      { ...options.headers, "Access-Control-Request-Headers": "X-CSRF-Token" },
      { ...options.headers, "Access-Control-Request-Headers": "Authorization" },
      { ...options.headers, Origin: "https://attacker.test" },
    ]) {
      const denied = await f.request("/api/portfolio", {
        method: "OPTIONS",
        headers,
      });
      assert.equal(denied.status, 403);
      assert.equal(denied.headers.get("Access-Control-Allow-Methods"), null);
    }
    assert.equal(
      (await f.send("/api/portfolio", {}, publicHeaders, "PUT")).status,
      401,
    );
    assert.equal((await f.send("/api/upload", {}, publicHeaders)).status, 401);
    const crossLogin = await f.send(
      "/api/auth/login",
      { username: f.env.OWNER_USERNAME, password: f.password },
      publicHeaders,
    );
    assert.equal(crossLogin.status, 403);
    assert.equal(crossLogin.headers.get("Access-Control-Allow-Origin"), null);
    const signedIn = await f.login();
    assert.equal(signedIn.response.status, 200);
    assert.match(
      signedIn.response.headers.get("Set-Cookie")!,
      /Secure; SameSite=Strict/,
    );
    const auth = {
      ...publicHeaders,
      Cookie: signedIn.cookie,
      "X-CSRF-Token": signedIn.data.csrfToken,
    };
    const deniedSave = await f.send("/api/portfolio", {}, auth, "PUT");
    assert.equal(deniedSave.status, 403);
    assert.equal(deniedSave.headers.get("Access-Control-Allow-Origin"), null);
    assert.equal((await f.send("/api/upload", {}, auth)).status, 403);
    assert.equal((await f.send("/api/auth/logout", {}, auth)).status, 403);
    const authPreflight = await f.request("/api/auth/login", options);
    assert.equal(
      authPreflight.headers.get("Access-Control-Allow-Origin"),
      null,
    );
    assert.equal(
      f.db.sqlite.prepare("SELECT count(*) AS count FROM portfolio_data").get()!
        .count,
      0,
    );
  } finally {
    f.close();
  }
});

test("explicit loopback previews share conditional public reads without gaining owner or arbitrary-origin access", async () => {
  const f = await hostedFixture();
  const previews = ["http://127.0.0.1:5173", "http://localhost:5173"];
  f.env.PUBLIC_SITE_ORIGIN = publicOrigin;
  f.env.PUBLIC_PREVIEW_ORIGINS = ` ${previews.join(", ")} `;
  const preflight = (
    origin: string,
    method = "GET",
    headers = "If-None-Match",
  ) =>
    f.request("/api/portfolio", {
      method: "OPTIONS",
      headers: {
        Origin: origin,
        "Access-Control-Request-Method": method,
        "Access-Control-Request-Headers": headers,
      },
    });
  try {
    const initial = await f.request("/api/portfolio", {
      headers: publicHeaders,
    });
    const saved = (await initial.json()) as { revision: number; data: unknown };
    const etag = initial.headers.get("ETag")!;
    const signedIn = await f.login();
    assert.equal(signedIn.response.status, 200);
    const ownerHeaders = {
      Cookie: signedIn.cookie,
      "X-CSRF-Token": signedIn.data.csrfToken,
    };
    const filename = "abcdef0123456789abcdef01.pdf";
    await f.env.BUCKET.put(
      `uploads/${filename}`,
      new TextEncoder().encode("%PDF-local").buffer,
      {
        httpMetadata: { contentType: "application/pdf" },
      },
    );
    for (const origin of previews) {
      const options = await preflight(origin);
      assert.equal(options.status, 204);
      allowsAnonymousRead(options, origin);
      assert.match(
        options.headers.get("Access-Control-Allow-Headers")!,
        /If-None-Match/,
      );
      const read = await f.request("/api/portfolio", {
        headers: { Origin: origin },
      });
      assert.equal(read.status, 200);
      allowsAnonymousRead(read, origin);
      assert.deepEqual(await read.json(), saved);
      for (const method of ["GET", "HEAD"]) {
        const cached = await f.request("/api/portfolio", {
          method,
          headers: { Origin: origin, "If-None-Match": etag },
        });
        assert.equal(cached.status, 304);
        assert.equal(cached.body, null);
        allowsAnonymousRead(cached, origin);
      }
      const media = await f.request(assetRoute + `uploads/${filename}`, {
        headers: { Origin: origin, Range: "bytes=0-3" },
      });
      assert.equal(media.status, 206);
      assert.equal(await media.text(), "%PDF");
      allowsAnonymousRead(media, origin);
      for (const [method, headers] of [
        ["PUT", "If-None-Match"],
        ["GET", "X-CSRF-Token"],
        ["GET", "Authorization"],
      ])
        assert.equal((await preflight(origin, method, headers)).status, 403);
      assert.equal(
        (await f.send("/api/portfolio", {}, { Origin: origin }, "PUT")).status,
        401,
      );
      assert.equal(
        (
          await f.send(
            "/api/auth/login",
            { username: f.env.OWNER_USERNAME, password: f.password },
            { Origin: origin },
          )
        ).status,
        403,
      );
      for (const [route, method] of [
        ["/api/portfolio", "PUT"],
        ["/api/upload", "POST"],
        ["/api/auth/logout", "POST"],
      ]) {
        const denied = await f.send(
          route,
          {},
          { ...ownerHeaders, Origin: origin },
          method,
        );
        assert.equal(denied.status, 403);
        assert.equal(denied.headers.get("Access-Control-Allow-Origin"), null);
      }
      const auth = await f.request("/api/auth/session", {
        headers: { Origin: origin, Cookie: signedIn.cookie },
      });
      assert.equal(auth.headers.get("Access-Control-Allow-Origin"), null);
      const wrongHost = await worker.fetch(
        new Request("https://wrong.test/api/portfolio", {
          headers: { Origin: origin },
        }),
        f.env,
      );
      assert.equal(wrongHost.headers.get("Access-Control-Allow-Origin"), null);
    }
    // An owner save is immediately reflected at all public origins; the previous
    // ETag must no longer produce 304 after the revision changes.
    assert.equal(
      (await f.send("/api/portfolio", saved, ownerHeaders, "PUT")).status,
      200,
    );
    for (const origin of [...previews, publicOrigin]) {
      const changed = await f.request("/api/portfolio", {
        headers: { Origin: origin, "If-None-Match": etag },
      });
      assert.equal(changed.status, 200);
      allowsAnonymousRead(changed, origin);
      assert.deepEqual(await changed.json(), { ...saved, revision: 1 });
      assert.notEqual(changed.headers.get("ETag"), etag);
    }

    for (const origin of [
      "http://127.0.0.1:5174",
      "http://localhost:80",
      "http://localhost.attacker.test:5173",
      "http://192.168.1.10:5173",
      "http://127.0.0.2:5173",
      "https://localhost:5173",
      "null",
    ]) {
      const denied = await f.request("/api/portfolio", {
        headers: { Origin: origin },
      });
      assert.equal(
        denied.headers.get("Access-Control-Allow-Origin"),
        null,
        origin,
      );
      assert.equal((await preflight(origin)).status, 403, origin);
    }
    // Invalid configured entries must not grant read access, even if explicitly
    // listed alongside the valid preview. No path, LAN address, alias or wildcard.
    for (const origin of [
      "*",
      "null",
      "http://192.168.1.10:5173",
      "http://localhost.attacker.test:5173",
      "https://localhost:5173",
      "http://127.1:5173",
      "http://localhost:5173/",
      "http://localhost:5173/path",
      "http://localhost:5173?x=1",
      "http://localhost:5173#x",
      "http://user@localhost:5173",
      "http://[::1]:5173",
    ]) {
      f.env.PUBLIC_PREVIEW_ORIGINS = `${previews[0]},${origin}`;
      assert.equal((await preflight(origin)).status, 403, origin);
    }
    f.env.PUBLIC_PREVIEW_ORIGINS = undefined;
    assert.equal((await preflight(previews[0])).status, 403);
    const pages = await f.request("/api/portfolio", { headers: publicHeaders });
    allowsAnonymousRead(pages);
  } finally {
    f.close();
  }
});

test("conditional portfolio and R2 reads weakly match proxy tags, lists and wildcard without weakening If-Range", async () => {
  const f = await hostedFixture();
  f.env.PUBLIC_SITE_ORIGIN = publicOrigin;
  try {
    const initial = await f.request("/api/portfolio", {
      headers: publicHeaders,
    });
    const initialTag = initial.headers.get("ETag")!;
    await initial.body?.cancel();
    const filename = "fedcba9876543210fedcba98.pdf";
    const key = `uploads/${filename}`;
    await f.env.BUCKET.put(
      key,
      new TextEncoder().encode("%PDF-etag-test").buffer,
      {
        httpMetadata: { contentType: "application/pdf" },
      },
    );
    // Quoted opaque ETags may contain commas; list parsing must preserve them.
    f.assets.get(key)!.etag = '"asset,revision-1"';
    const mediaRoute = assetRoute + `uploads/${filename}`;
    for (const [route, etag] of [
      ["/api/portfolio", initialTag],
      [mediaRoute, '"asset,revision-1"'],
    ]) {
      for (const method of ["GET", "HEAD"]) {
        for (const condition of [
          etag,
          `W/${etag}`,
          `"older", W/${etag}, "other"`,
          `,\tW/${etag}, ,`,
          "*",
        ]) {
          const response = await f.request(route, {
            method,
            headers: { ...publicHeaders, "If-None-Match": condition },
          });
          assert.equal(response.status, 304, `${method} ${route} ${condition}`);
          assert.equal(response.body, null);
          assert.equal(response.headers.get("ETag"), etag);
          allowsAnonymousRead(response);
        }
        for (const condition of [
          '"stale"',
          etag.toUpperCase(),
          `w/${etag}`,
          `${etag} "other"`,
          `${etag}, invalid`,
          `${etag}, *`,
          `W/ ${etag}`,
          `${etag.slice(0, -1)}`,
        ]) {
          const response = await f.request(route, {
            method,
            headers: { ...publicHeaders, "If-None-Match": condition },
          });
          assert.equal(response.status, 200, `${method} ${route} ${condition}`);
          if (method === "HEAD") assert.equal(response.body, null);
          await response.body?.cancel();
        }
      }
    }
    // Weak response tags also match a strong request tag for cache validation.
    f.assets.get(key)!.etag = 'W/"asset,revision-1"';
    const weakStored = await f.request(mediaRoute, {
      headers: { ...publicHeaders, "If-None-Match": '"asset,revision-1"' },
    });
    assert.equal(weakStored.status, 304);
    f.assets.get(key)!.etag = '"asset,revision-1"';
    const strongRange = await f.request(mediaRoute, {
      headers: {
        ...publicHeaders,
        Range: "bytes=0-3",
        "If-Range": '"asset,revision-1"',
      },
    });
    assert.equal(strongRange.status, 206);
    assert.equal(await strongRange.text(), "%PDF");
    const weakRange = await f.request(mediaRoute, {
      headers: {
        ...publicHeaders,
        Range: "bytes=0-3",
        "If-Range": 'W/"asset,revision-1"',
      },
    });
    assert.equal(weakRange.status, 200);
    assert.equal(weakRange.headers.get("Content-Range"), null);
    assert.equal(await weakRange.text(), "%PDF-etag-test");
    const cachedRange = await f.request(mediaRoute, {
      headers: {
        ...publicHeaders,
        Range: "bytes=0-3",
        "If-None-Match": 'W/"asset,revision-1"',
      },
    });
    assert.equal(cachedRange.status, 304);
    assert.equal(cachedRange.body, null);
    let objectReads = 0;
    const get = f.env.BUCKET.get;
    f.env.BUCKET.get = (...args) => {
      objectReads++;
      return get(...args);
    };
    for (const condition of ['W/"asset,revision-1"', "*"]) {
      const cachedInvalidRange = await f.request(mediaRoute, {
        headers: {
          ...publicHeaders,
          Range: "bytes=99999-",
          "If-None-Match": condition,
        },
      });
      assert.equal(cachedInvalidRange.status, 304);
      assert.equal(cachedInvalidRange.body, null);
      assert.equal(
        cachedInvalidRange.headers.get("ETag"),
        '"asset,revision-1"',
      );
      allowsAnonymousRead(cachedInvalidRange);
    }
    assert.equal(
      objectReads,
      0,
      "A matching cache precondition requires no R2 body read.",
    );
    const staleInvalidRange = await f.request(mediaRoute, {
      headers: {
        ...publicHeaders,
        Range: "bytes=99999-",
        "If-None-Match": '"stale"',
      },
    });
    assert.equal(staleInvalidRange.status, 416);
    const absent = await f.request(
      assetRoute + "uploads/000000000000000000000000.pdf",
      { headers: { ...publicHeaders, "If-None-Match": "*" } },
    );
    assert.equal(absent.status, 404);
    // The wildcard comparison never intercepts or authorizes an owner write.
    assert.equal(
      (
        await f.send(
          "/api/portfolio",
          {},
          { ...publicHeaders, "If-None-Match": "*" },
          "PUT",
        )
      ).status,
      401,
    );
  } finally {
    f.close();
  }
});

test("public R2 media preserves large byte ranges, ETags, HEAD and safe download filenames", async () => {
  const f = await hostedFixture();
  f.env.PUBLIC_SITE_ORIGIN = publicOrigin;
  try {
    const filename = "0123456789abcdef01234567.pdf";
    const bytes = new Uint8Array(2 * 1024 * 1024 + 31);
    bytes.set(new TextEncoder().encode("%PDF-1.7\n"));
    for (let i = 16; i < bytes.length; i++) bytes[i] = i % 251;
    await f.env.BUCKET.put(`uploads/${filename}`, bytes.buffer, {
      httpMetadata: { contentType: "application/pdf" },
    });
    const route = assetRoute + `uploads/${filename}`;
    const full = await f.request(route, { headers: publicHeaders });
    assert.equal(full.status, 200);
    allowsAnonymousRead(full);
    assert.equal(full.headers.get("Content-Type"), "application/pdf");
    assert.equal(full.headers.get("Content-Length"), String(bytes.length));
    assert.equal(full.headers.get("Accept-Ranges"), "bytes");
    assert.equal(full.headers.get("X-Content-Type-Options"), "nosniff");
    assert.deepEqual(new Uint8Array(await full.arrayBuffer()), bytes);
    const etag = full.headers.get("ETag")!;
    const head = await f.request(route, {
      method: "HEAD",
      headers: { ...publicHeaders, Range: "bytes=100-199" },
    });
    assert.equal(head.status, 200);
    assert.equal(head.body, null);
    assert.equal(head.headers.get("Content-Length"), String(bytes.length));
    allowsAnonymousRead(head);
    const offset = 1024 * 1024;
    const part = await f.request(route + "?download=1", {
      headers: {
        ...publicHeaders,
        Range: `bytes=${offset}-${offset + 63}`,
        "If-Range": etag,
      },
    });
    assert.equal(part.status, 206);
    allowsAnonymousRead(part);
    assert.equal(
      part.headers.get("Content-Range"),
      `bytes ${offset}-${offset + 63}/${bytes.length}`,
    );
    assert.equal(part.headers.get("Content-Length"), "64");
    assert.equal(
      part.headers.get("Content-Disposition"),
      `attachment; filename="${filename}"`,
    );
    assert.deepEqual(
      new Uint8Array(await part.arrayBuffer()),
      bytes.slice(offset, offset + 64),
    );
    const suffix = await f.request(route, {
      headers: { ...publicHeaders, Range: "bytes=-31" },
    });
    assert.equal(suffix.status, 206);
    assert.deepEqual(
      new Uint8Array(await suffix.arrayBuffer()),
      bytes.slice(-31),
    );
    const stale = await f.request(route, {
      headers: { ...publicHeaders, Range: "bytes=0-7", "If-Range": '"stale"' },
    });
    assert.equal(stale.status, 200);
    assert.equal(stale.headers.get("Content-Length"), String(bytes.length));
    const invalid = await f.request(route, {
      headers: { ...publicHeaders, Range: `bytes=${bytes.length}-` },
    });
    assert.equal(invalid.status, 416);
    assert.equal(
      invalid.headers.get("Content-Range"),
      `bytes */${bytes.length}`,
    );
    allowsAnonymousRead(invalid);
    const cached = await f.request(route + "?download=1", {
      headers: { ...publicHeaders, "If-None-Match": etag },
    });
    assert.equal(cached.status, 304);
    assert.equal(cached.body, null);
    assert.equal(cached.headers.get("ETag"), etag);
    assert.equal(
      cached.headers.get("Content-Disposition"),
      `attachment; filename="${filename}"`,
    );
    allowsAnonymousRead(cached);
  } finally {
    f.close();
  }
});

test("public asset bridge confines paths, strips credentials and delegates bundled range/conditional reads", async () => {
  const f = await hostedFixture();
  f.env.PUBLIC_SITE_ORIGIN = publicOrigin;
  const forwarded: Request[] = [];
  f.env.ASSETS.fetch = async (request) => {
    forwarded.push(request);
    const pathname = new URL(request.url).pathname;
    if (pathname === "/assets/resume/My%20Resume.pdf") {
      if (request.headers.get("If-None-Match") === '"bundled"')
        return new Response(null, {
          status: 304,
          headers: { ETag: '"bundled"' },
        });
      return new Response(request.method === "HEAD" ? null : "PDF", {
        status: request.headers.has("Range") ? 206 : 200,
        headers: {
          "Content-Type": "application/pdf",
          "Content-Length": "3",
          "Content-Range": "bytes 0-2/50",
          "Accept-Ranges": "bytes",
          ETag: '"bundled"',
        },
      });
    }
    // A static host's SPA fallback must never become a successful file response.
    return new Response("<!doctype html>private fallback", {
      headers: { "Content-Type": "text/html" },
    });
  };
  try {
    const route = assetRoute + "resume/My%20Resume.pdf?download=1";
    const response = await f.request(route, {
      headers: {
        ...publicHeaders,
        Range: "bytes=0-2",
        Cookie: "secret=cookie",
        Authorization: "Bearer private",
      },
    });
    assert.equal(response.status, 206);
    allowsAnonymousRead(response);
    assert.equal(await response.text(), "PDF");
    assert.equal(
      response.headers.get("Content-Disposition"),
      'attachment; filename="My Resume.pdf"',
    );
    assert.equal(response.headers.get("Content-Range"), "bytes 0-2/50");
    assert.equal(forwarded[0].headers.get("Cookie"), null);
    assert.equal(forwarded[0].headers.get("Authorization"), null);
    assert.equal(forwarded[0].headers.get("Origin"), null);
    assert.equal(new URL(forwarded[0].url).search, "");
    const head = await f.request(route, {
      method: "HEAD",
      headers: publicHeaders,
    });
    assert.equal(head.status, 200);
    assert.equal(head.body, null);
    const cached = await f.request(route, {
      headers: { ...publicHeaders, "If-None-Match": '"bundled"' },
    });
    assert.equal(cached.status, 304);
    allowsAnonymousRead(cached);
    const before = forwarded.length;
    for (const path of [
      "/api/public-assets/portfolio-data/private.json",
      "/api/public-assets/api/auth/session",
      assetRoute + "uploads/%2e%2e%2f%2e%2e%2fportfolio-data/private.json",
      assetRoute + "uploads/%252e%252e%252fprivate.json",
      assetRoute + "uploads/%5cprivate.json",
      assetRoute + "uploads/%00private.pdf",
      assetRoute + "uploads/%ZZ.pdf",
      assetRoute + "//secret.pdf",
      assetRoute + "file.pdf?url=https://attacker.test/secret",
      assetRoute + "file.pdf?download=private.json",
      assetRoute + "file.pdf?download=1&download=1",
    ]) {
      const denied = await f.request(path, { headers: publicHeaders });
      assert.equal(denied.status, 404, path);
    }
    assert.equal(forwarded.length, before);
    const missing = await f.request(assetRoute + "missing.pdf", {
      headers: publicHeaders,
    });
    assert.equal(missing.status, 404);
    allowsAnonymousRead(missing);
    const missingHead = await f.request(assetRoute + "missing.pdf", {
      method: "HEAD",
      headers: publicHeaders,
    });
    assert.equal(missingHead.status, 404);
    assert.equal(missingHead.body, null);
    allowsAnonymousRead(missingHead);
    const invalidHost = await worker.fetch(
      new Request("https://wrong.test" + route, { headers: publicHeaders }),
      f.env,
    );
    assert.equal(invalidHost.status, 404);
    assert.equal(invalidHost.headers.get("Access-Control-Allow-Origin"), null);
    const deniedWrite = await f.request(route, {
      method: "PUT",
      headers: publicHeaders,
      body: "private",
    });
    assert.equal(deniedWrite.status, 405);
    assert.equal(deniedWrite.headers.get("Access-Control-Allow-Origin"), null);
    const options = await f.request(route, {
      method: "OPTIONS",
      headers: { ...publicHeaders, "Access-Control-Request-Method": "HEAD" },
    });
    assert.equal(options.status, 204);
    allowsAnonymousRead(options);
  } finally {
    f.close();
  }
});

test("bundled full200 responses stream bounded ranges and honor conditional/HEAD/error behavior", async () => {
  const f = await hostedFixture();
  f.env.PUBLIC_SITE_ORIGIN = publicOrigin;
  const size = 20 * 1024 * 1024,
    chunkSize = 16 * 1024;
  const observations: { reads: number; cancelled: boolean }[] = [];
  let mode: "full" | "encoded" | "unknown" | "partial" | "not-modified" =
    "full";
  f.env.ASSETS.fetch = async (request) => {
    const stats = { reads: 0, cancelled: false };
    observations.push(stats);
    const headers = new Headers({
      "Content-Type": "application/pdf",
      "Content-Length": String(size),
      ETag: '"bundled-large"',
      "Last-Modified": "Wed, 16 Dec 2026 10:00:00 GMT",
    });
    if (mode === "not-modified")
      return new Response(null, { status: 304, headers });
    if (mode === "partial") {
      headers.set("Content-Length", "3");
      headers.set("Content-Range", `bytes 5-7/${size}`);
      return new Response(new Uint8Array([5, 6, 7]), { status: 206, headers });
    }
    if (mode === "encoded") headers.set("Content-Encoding", "gzip");
    if (mode === "unknown") headers.delete("Content-Length");
    let offset = 0;
    const body =
      request.method === "HEAD"
        ? null
        : new ReadableStream<Uint8Array>({
            pull(controller) {
              stats.reads++;
              const bytes = new Uint8Array(Math.min(chunkSize, size - offset));
              for (let i = 0; i < bytes.length; i++)
                bytes[i] = (offset + i) % 251;
              offset += bytes.length;
              controller.enqueue(bytes);
              if (offset === size) controller.close();
            },
            cancel() {
              stats.cancelled = true;
            },
          });
    // Intentionally ignores Range, matching the observed live static binding.
    return new Response(body, { status: 200, headers });
  };
  const route = assetRoute + "uploads/23c54620eedc987d04e98c58.pdf";
  const ranged = (
    range: string,
    extra: Record<string, string> = {},
    method = "GET",
  ) =>
    f.request(route, {
      method,
      headers: { ...publicHeaders, Range: range, ...extra },
    });
  try {
    const small = await ranged("bytes=0-1023");
    assert.equal(small.status, 206);
    assert.equal(small.headers.get("Content-Range"), `bytes 0-1023/${size}`);
    assert.equal(small.headers.get("Content-Length"), "1024");
    assert.equal(small.headers.get("Accept-Ranges"), "bytes");
    allowsAnonymousRead(small);
    assert.deepEqual(
      new Uint8Array(await small.arrayBuffer()),
      Uint8Array.from({ length: 1024 }, (_, i) => i % 251),
    );
    await new Promise((resolve) => setTimeout(resolve, 0));
    assert(
      observations.at(-1)!.reads <= 2,
      "must not consume the full20 MB file for its first1 KB",
    );
    assert.equal(observations.at(-1)!.cancelled, true);

    const offset = 1024 * 1024 + 17;
    const middle = await ranged(`bytes=${offset}-${offset + 61}`, {
      "If-Range": '"bundled-large"',
    });
    assert.equal(middle.status, 206);
    assert.deepEqual(
      new Uint8Array(await middle.arrayBuffer()),
      Uint8Array.from({ length: 62 }, (_, i) => (offset + i) % 251),
    );
    assert(
      observations.at(-1)!.reads <= Math.ceil((offset + 62) / chunkSize) + 1,
    );
    const suffix = await ranged("bytes=-7");
    assert.equal(suffix.status, 206);
    assert.deepEqual(
      new Uint8Array(await suffix.arrayBuffer()),
      Uint8Array.from({ length: 7 }, (_, i) => (size - 7 + i) % 251),
    );
    const open = await ranged(`bytes=${size - 5}-`);
    assert.deepEqual(
      new Uint8Array(await open.arrayBuffer()),
      Uint8Array.from({ length: 5 }, (_, i) => (size - 5 + i) % 251),
    );
    for (const range of [
      `bytes=${size}-`,
      "bytes=9-2",
      "bytes=-0",
      "bytes=-",
    ]) {
      const invalid = await ranged(range);
      assert.equal(invalid.status, 416, range);
      assert.equal(invalid.headers.get("Content-Range"), `bytes */${size}`);
      assert.equal(invalid.headers.get("Content-Length"), "0");
      assert.equal(invalid.body, null);
      allowsAnonymousRead(invalid);
    }
    const head = await ranged("bytes=100-199", {}, "HEAD");
    assert.equal(head.status, 206);
    assert.equal(head.body, null);
    assert.equal(head.headers.get("Content-Length"), "100");
    assert.equal(head.headers.get("Content-Range"), `bytes 100-199/${size}`);
    assert.equal(observations.at(-1)!.reads, 0);
    assert.equal((await ranged(`bytes=${size}-`, {}, "HEAD")).status, 416);

    for (const value of [
      '"old"',
      'W/"bundled-large"',
      "Tue, 15 Dec 2026 10:00:00 GMT",
      "invalid",
    ]) {
      const full = await ranged("bytes=0-7", { "If-Range": value });
      assert.equal(full.status, 200, value);
      assert.equal(full.headers.get("Content-Range"), null);
      await full.body!.cancel();
    }
    const dated = await ranged("bytes=5-7", {
      "If-Range": "Wed, 16 Dec 2026 10:00:00 GMT",
    });
    assert.equal(dated.status, 206);
    assert.deepEqual(
      new Uint8Array(await dated.arrayBuffer()),
      new Uint8Array([5, 6, 7]),
    );
    const multipart = await ranged("bytes=0-1,3-4");
    assert.equal(multipart.status, 200);
    await multipart.body!.cancel();
    for (const next of ["encoded", "unknown"] as const) {
      mode = next;
      const full = await ranged("bytes=0-7");
      assert.equal(full.status, 200);
      assert.equal(full.headers.get("Content-Range"), null);
      await full.body!.cancel();
    }
    mode = "partial";
    const partial = await ranged("bytes=5-7");
    assert.equal(partial.status, 206);
    assert.deepEqual(
      new Uint8Array(await partial.arrayBuffer()),
      new Uint8Array([5, 6, 7]),
    );
    mode = "not-modified";
    assert.equal((await ranged("bytes=5-7")).status, 304);
    mode = "full";
    const cancelled = await ranged("bytes=0-999999");
    const reader = cancelled.body!.getReader();
    await reader.read();
    await reader.cancel();
    assert.equal(observations.at(-1)!.cancelled, true);
    assert(observations.at(-1)!.reads < 10);
  } finally {
    f.close();
  }
});
