import assert from "node:assert/strict";
import { test } from "node:test";
import { readFile } from "node:fs/promises";
import { hash } from "bcryptjs";
import { chromium, type Page } from "@playwright/test";
import worker, { handleRequest } from "./hosted";
import { digest, json, now } from "./hosted-auth";
import { hostedFixture } from "./hosted-test-fixture";

test("JSON responses override headers case-insensitively without weakening private auth responses", async () => {
  const overrides: HeadersInit[] = [
    { "Cache-Control": "public, no-cache" },
    { "cache-control": "public, no-cache" },
    new Headers({ "CACHE-CONTROL": "public, no-cache" }),
  ];
  for (const extra of overrides) {
    const response = json({ saved: true }, 200, extra);
    assert.equal(response.headers.get("Cache-Control"), "public, no-cache");
    assert.equal(
      response.headers.get("Content-Type"),
      "application/json; charset=utf-8",
    );
    assert.equal(response.headers.get("X-Content-Type-Options"), "nosniff");
  }
  const f = await hostedFixture();
  try {
    const portfolio = await f.request("/api/portfolio");
    assert.equal(portfolio.headers.get("Cache-Control"), "public, no-cache");
    await portfolio.body?.cancel();
    const auth = await f.login();
    assert.equal(auth.response.status, 200);
    assert.equal(
      auth.response.headers.get("Cache-Control"),
      "private, no-store",
    );
    assert.match(
      auth.response.headers.get("Set-Cookie")!,
      /HttpOnly; Secure; SameSite=Strict/,
    );
    const session = await f.request("/api/auth/session", {
      headers: { Cookie: auth.cookie },
    });
    assert.equal(session.headers.get("Cache-Control"), "private, no-store");
  } finally {
    f.close();
  }
});

test("hosted mutations require owner session, exact origin and CSRF; saves use revisions and logout invalidates", async () => {
  const f = await hostedFixture();
  try {
    assert.equal((await f.request("/api/auth/session")).status, 200);
    assert.equal((await f.send("/api/portfolio", {}, {}, "PUT")).status, 401);
    assert.equal((await f.send("/api/upload", {})).status, 401);
    assert.equal(
      (
        await f.send(
          "/api/auth/login",
          { username: f.env.OWNER_USERNAME, password: f.password },
          { Origin: "https://attacker.test" },
        )
      ).status,
      403,
    );
    assert.equal(
      (
        await f.send("/api/auth/login", {
          username: "wrong-owner",
          password: f.password,
        })
      ).status,
      401,
    );
    const signedIn = await f.login();
    assert.equal(signedIn.response.status, 200);
    assert.equal(signedIn.data.authenticated, true);
    assert.match(
      signedIn.response.headers.get("set-cookie")!,
      /^__Host-portfolio-owner=[\w-]{43}; Path=\/; HttpOnly; Secure; SameSite=Strict; Max-Age=28800$/,
    );
    const token = signedIn.cookie.split("=")[1];
    const row = f.db.sqlite.prepare("SELECT * FROM owner_sessions").get()!;
    assert.equal(row.token_hash, await digest(token));
    assert.notEqual(row.token_hash, token);
    const auth = {
      Cookie: signedIn.cookie,
      "X-CSRF-Token": signedIn.data.csrfToken,
    };
    assert.equal(
      (await f.send("/api/portfolio", {}, { Cookie: signedIn.cookie }, "PUT"))
        .status,
      403,
    );
    assert.equal(
      (
        await f.send(
          "/api/portfolio",
          {},
          { ...auth, "X-CSRF-Token": "incorrect" },
          "PUT",
        )
      ).status,
      403,
    );
    assert.equal(
      (
        await f.send(
          "/api/portfolio",
          {},
          { ...auth, "Sec-Fetch-Site": "cross-site" },
          "PUT",
        )
      ).status,
      403,
    );
    const duplicate = `${signedIn.cookie}; ${signedIn.cookie}`;
    assert.equal(
      (
        await f.send(
          "/api/portfolio",
          {},
          { ...auth, Cookie: duplicate },
          "PUT",
        )
      ).status,
      401,
    );
    const data = JSON.parse(
      await readFile(
        new URL("../src/content/portfolio.json", import.meta.url),
        "utf8",
      ),
    );
    data.profile.introduction =
      "</script><script>window.injected=true</script>\u2028";
    assert.equal(
      (await f.send("/api/portfolio", { data, revision: 0 }, auth, "PUT"))
        .status,
      200,
    );
    assert.equal(
      (await f.send("/api/portfolio", { data, revision: 0 }, auth, "PUT"))
        .status,
      409,
    );
    assert.equal(
      (
        await f.send(
          "/api/portfolio",
          { data: { ...data, unknown: true }, revision: 1 },
          auth,
          "PUT",
        )
      ).status,
      400,
    );
    const concurrentSaves = await Promise.all([
      f.send("/api/portfolio", { data, revision: 1 }, auth, "PUT"),
      f.send("/api/portfolio", { data, revision: 1 }, auth, "PUT"),
    ]);
    assert.deepEqual(
      concurrentSaves.map((response) => response.status).sort(),
      [200, 409],
    );
    const html = await f.request("/");
    assert.equal(html.headers.get("etag"), null);
    const source = await html.text();
    assert(!source.includes("</script><script>window.injected"));
    const bootstrap = /id="portfolio-bootstrap">([^<]+)<\/script>/.exec(
      source,
    )!;
    assert.equal(
      JSON.parse(bootstrap[1]).data.profile.introduction,
      data.profile.introduction,
    );
    const publicRead = await f.request("/api/portfolio");
    assert.equal(
      (
        await f.request("/api/portfolio", {
          headers: { "If-None-Match": publicRead.headers.get("etag")! },
        })
      ).status,
      304,
    );
    assert.equal(
      (await f.send("/api/auth/logout", {}, { Cookie: signedIn.cookie }))
        .status,
      403,
    );
    assert.equal((await f.send("/api/auth/logout", {}, auth)).status, 200);
    assert.equal((await f.send("/api/portfolio", {}, auth, "PUT")).status, 401);
    const another = await f.login();
    f.db.sqlite.exec("UPDATE owner_sessions SET expires=0");
    assert.equal(
      (
        await f
          .request("/api/auth/session", { headers: { Cookie: another.cookie } })
          .then((response) => response.json())
      ).authenticated,
      false,
    );
  } finally {
    f.close();
  }
});

test("hosted document routes render saved content without a static index asset", async () => {
  const f = await hostedFixture();
  try {
    const initial = await f
      .request("/api/portfolio")
      .then((response) => response.json());
    initial.data.profile.name = "Saved page fixture";
    f.db.sqlite
      .prepare(
        "INSERT INTO portfolio_data(id,json,revision,updated_at) VALUES(1,?,1,0)",
      )
      .run(JSON.stringify(initial.data));
    f.env.ASSETS.fetch = async () =>
      new Response("Missing static asset", { status: 404 });
    const template =
      '<!doctype html><html><head><title>Bundled title</title><script src="/assets/app.js"></script></head><body><div id="root"></div></body></html>';
    for (const route of ["/", "/index.html", "/portfolio/"]) {
      const response = await handleRequest(
        new Request(new URL(route, f.env.SITE_ORIGIN)),
        f.env,
        template,
      );
      assert.equal(response.status, 200);
      const html = await response.text();
      assert.match(html, /<title[^>]*>Saved page fixture/);
      assert.equal(
        JSON.parse(/id="portfolio-bootstrap">([^<]+)<\/script>/.exec(html)![1])
          .revision,
        1,
      );
      assert(html.includes('src="/assets/app.js"'));
    }
    assert.equal(
      (
        await handleRequest(
          new Request(f.env.SITE_ORIGIN, { method: "HEAD" }),
          f.env,
          template,
        )
      ).body,
      null,
    );
    assert.equal(
      (
        await handleRequest(
          new Request(f.env.SITE_ORIGIN + "/assets/missing.png"),
          f.env,
          template,
        )
      ).status,
      404,
    );
  } finally {
    f.close();
  }
});

test("bundled content validators follow the content and missing assets never return the app HTML", async () => {
  const f = await hostedFixture();
  try {
    const response = await f.request("/api/portfolio");
    const initial = await response.json();
    const expected = `"portfolio-initial-${await digest(JSON.stringify(initial.data))}"`;
    assert.equal(response.headers.get("ETag"), expected);
    assert.equal(
      (
        await f.request("/api/portfolio", {
          headers: { "If-None-Match": expected },
        })
      ).status,
      304,
    );
    assert.equal(
      (
        await f.request("/api/portfolio", {
          headers: { "If-None-Match": '"portfolio-0"' },
        })
      ).status,
      200,
    );
    f.env.ASSETS.fetch = async () =>
      new Response("<html><head></head></html>", {
        headers: { "Content-Type": "text/html" },
      });
    assert.equal(
      (await f.request("/assets/uploads/000000000000000000000000.pdf")).status,
      404,
    );
    assert.equal((await f.request("/assets/missing.png")).status, 404);
    assert.equal((await f.request("/portfolio")).status, 200);
  } finally {
    f.close();
  }
});

test("hosted uploads enforce ownership, signatures, traversal and size limits before storage", async () => {
  const f = await hostedFixture();
  try {
    const { cookie, data } = await f.login();
    const png = Buffer.from(
      "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+aD9sAAAAASUVORK5CYII=",
      "base64",
    );
    const auth = { Cookie: cookie, "X-CSRF-Token": data.csrfToken };
    for (const [name, body] of [
      ["../escape.png", png],
      ...[
        "<script/>",
        '<g onload="bad()"/>',
        "<foreignObject/>",
        '<use href="https://example.com"/>',
        '<path fill="u&#114;l(//example.com)"/>',
        '<style>@import "external.css"</style>',
        "<g>",
      ].map(
        (markup) =>
          [
            "unsafe.svg",
            Buffer.from(
              '<svg xmlns="http://www.w3.org/2000/svg">' + markup + "</svg>",
            ),
          ] as const,
      ),
      ["untrusted.svg", Buffer.from("<svg/>")],
      ["fake.png", Buffer.from("<script>bad</script>")],
      ["captions.vtt", Buffer.from("WEBVTTinvalid")],
    ] as const) {
      assert.equal(
        (
          await f.request("/api/upload", {
            method: "POST",
            headers: { ...auth, "X-File-Name": name },
            body,
          })
        ).status,
        400,
      );
    }
    assert.equal(
      (
        await f.request("/api/upload", {
          method: "POST",
          headers: { ...auth, "X-File-Name": "large.png" },
          body: new Uint8Array(20 * 1024 * 1024 + 1),
        })
      ).status,
      413,
    );
    assert.equal(f.assets.size, 0);
    const vector =
      '<svg xmlns="http://www.w3.org/2000/svg"><defs><linearGradient id="a"/></defs><path fill="url(#a)" d="M0 0"/></svg>';
    const logo = await f.request("/api/upload", {
      method: "POST",
      headers: { ...auth, "X-File-Name": "logo.svg" },
      body: vector,
    });
    assert.equal(logo.status, 200);
    const logoPath = ((await logo.json()) as { src: string }).src;
    const displayed = await f.request("/" + logoPath);
    assert.equal(displayed.headers.get("Content-Type"), "image/svg+xml");
    assert.match(
      displayed.headers.get("Content-Security-Policy") ?? "",
      /sandbox/,
    );
    assert.equal(await displayed.text(), vector);
    const uploaded = await f.request("/api/upload", {
      method: "POST",
      headers: { ...auth, "X-File-Name": "fixture.png" },
      body: png,
    });
    assert.equal(uploaded.status, 200);
    const { src } = (await uploaded.json()) as { src: string };
    assert.match(src, /^assets\/uploads\/[a-f0-9]{24}\.png$/);
    const publicFile = await f.request(`/${src}`);
    assert.equal(publicFile.status, 200);
    assert.equal(publicFile.headers.get("Content-Type"), "image/png");
    assert.equal(publicFile.headers.get("X-Content-Type-Options"), "nosniff");
    assert.deepEqual(Buffer.from(await publicFile.arrayBuffer()), png);
    assert.equal((await f.request(`/${src}`, { method: "HEAD" })).body, null);
    assert.equal(
      (
        await f.request(`/${src}`, {
          headers: { "If-None-Match": publicFile.headers.get("ETag")! },
        })
      ).status,
      304,
    );
    const part = await f.request(`/${src}`, {
      headers: { Range: "bytes=0-7" },
    });
    assert.equal(part.status, 206);
    assert.equal(part.headers.get("Content-Range"), `bytes 0-7/${png.length}`);
    assert.deepEqual(Buffer.from(await part.arrayBuffer()), png.subarray(0, 8));
    const suffix = await f.request(`/${src}`, {
      headers: { Range: "bytes=-4" },
    });
    assert.deepEqual(Buffer.from(await suffix.arrayBuffer()), png.subarray(-4));
    assert.equal(
      (await f.request(`/${src}`, { headers: { Range: "bytes=9999-" } }))
        .status,
      416,
    );
    assert.equal(
      (
        await f.request(`/${src}`, {
          headers: { Range: "bytes=0-7", "If-Range": '"old-version"' },
        })
      ).status,
      200,
    );
  } finally {
    f.close();
  }
});

test("large valid portfolios use durable object storage without exceeding D1 row limits", async () => {
  const f = await hostedFixture();
  try {
    const signedIn = await f.login();
    const data = JSON.parse(
      await readFile(
        new URL("../src/content/portfolio.json", import.meta.url),
        "utf8",
      ),
    );
    data.projects[0].blocks = Array.from({ length: 90 }, (_, index) => ({
      id: `large-block-${index}`,
      type: "text",
      title: `Notes ${index}`,
      text: "a".repeat(25_000),
    }));
    const auth = {
      Cookie: signedIn.cookie,
      "X-CSRF-Token": signedIn.data.csrfToken,
    };
    assert.equal(
      (await f.send("/api/portfolio", { data, revision: 0 }, auth, "PUT"))
        .status,
      200,
    );
    const row = f.db.sqlite
      .prepare("SELECT json FROM portfolio_data WHERE id=1")
      .get()!;
    assert(Buffer.byteLength(String(row.json)) < 2_000_000);
    assert.match(
      JSON.parse(String(row.json)).__portfolioBlob,
      /^portfolio-data\//,
    );
    const saved = await f
      .request("/api/portfolio")
      .then((response) => response.json());
    assert.deepEqual(saved.data, data);
    assert.equal(saved.revision, 1);
    assert.equal(
      (await f.send("/api/portfolio", { data, revision: 0 }, auth, "PUT"))
        .status,
      409,
    );
    assert.equal(
      f.assets.size,
      1,
      "Rejected large saves remove only their own unique staged object",
    );
    assert.deepEqual(
      (await f.request("/api/portfolio").then((response) => response.json()))
        .data,
      data,
    );
    let objectReads = 0;
    const readObject = f.env.BUCKET.get;
    f.env.BUCKET.get = async (...args) => {
      objectReads++;
      return readObject(...args);
    };
    const current = await f.request("/api/portfolio");
    assert.equal(objectReads, 1);
    assert.equal(
      (
        await f.request("/api/portfolio", {
          headers: { "If-None-Match": current.headers.get("ETag")! },
        })
      ).status,
      304,
    );
    assert.equal(
      objectReads,
      1,
      "A matching validator avoids loading the large R2 document",
    );
  } finally {
    f.close();
  }
});

test("expired rate counters are cleaned in indexed bounded batches without resetting active throttles", async () => {
  const f = await hostedFixture();
  try {
    const timestamp = Math.floor(Date.now() / 1000),
      expiry = timestamp + 900;
    const insert = f.db.sqlite.prepare(
      "INSERT INTO auth_rate(key,attempts,expires) VALUES(?,?,?)",
    );
    for (let index = 0; index < 250; index++)
      insert.run(`expired-${index}`, 100, timestamp - 1000 + index);
    const passwordKey = `password:${await digest("local")}`;
    const passkeyKey = `passkey:${await digest("local")}`;
    insert.run(passwordKey, 8, expiry);
    insert.run(passkeyKey, 40, expiry);
    const expiredCount = () =>
      f.db.sqlite
        .prepare("SELECT COUNT(*) AS total FROM auth_rate WHERE expires<=?")
        .get(timestamp)!.total;
    const count = (key: string) =>
      f.db.sqlite
        .prepare("SELECT attempts,expires FROM auth_rate WHERE key=?")
        .get(key)!;
    const plan = f.db.sqlite
      .prepare(
        "EXPLAIN QUERY PLAN SELECT key FROM auth_rate WHERE expires<=? ORDER BY expires LIMIT 100",
      )
      .all(timestamp);
    assert.ok(
      plan.some((row) => String(row.detail).includes("auth_rate_expiry")),
      "All fixture migrations must install the expiry index used by cleanup.",
    );

    assert.equal((await f.login()).response.status, 429);
    assert.equal(
      expiredCount(),
      150,
      "One request removes no more than 100 expired counters.",
    );
    assert.deepEqual(
      { ...count(passwordKey) },
      { attempts: 9, expires: expiry },
    );
    assert.deepEqual(
      { ...count(passkeyKey) },
      { attempts: 40, expires: expiry },
    );
    assert.equal(
      (await f.send("/api/auth/passkey/auth/options", {})).status,
      429,
    );
    assert.equal(expiredCount(), 50);
    assert.deepEqual(
      { ...count(passkeyKey) },
      { attempts: 41, expires: expiry },
    );
    const blocked = await Promise.all([f.login(), f.login()]);
    assert.deepEqual(
      blocked.map((result) => result.response.status),
      [429, 429],
    );
    assert.equal(expiredCount(), 0);
    assert.deepEqual(
      { ...count(passwordKey) },
      { attempts: 11, expires: expiry },
    );

    // A genuinely expired caller gets a fresh window while another live limit stays intact.
    f.db.sqlite
      .prepare("UPDATE auth_rate SET expires=? WHERE key=?")
      .run(timestamp - 1, passwordKey);
    assert.equal((await f.login()).response.status, 200);
    assert.equal(count(passwordKey).attempts, 1);
    assert.ok(Number(count(passwordKey).expires) > timestamp);
    assert.deepEqual(
      { ...count(passkeyKey) },
      { attempts: 41, expires: expiry },
    );
  } finally {
    f.close();
  }
});

test("password throttling expires correctly and oversized bcrypt input is rejected by UTF-8 byte length", async () => {
  const f = await hostedFixture();
  try {
    for (let index = 0; index < 8; index++)
      assert.equal(
        (
          await f.send("/api/auth/login", {
            username: f.env.OWNER_USERNAME,
            password: "incorrect",
          })
        ).status,
        401,
      );
    assert.equal((await f.login()).response.status, 429);
    f.db.sqlite.exec("UPDATE auth_rate SET expires=0");
    assert.equal((await f.login()).response.status, 200);
    f.env.OWNER_PASSWORD_HASH = await hash("é".repeat(36), 4);
    assert.equal(
      (
        await f.send("/api/auth/login", {
          username: f.env.OWNER_USERNAME,
          password: "é".repeat(36) + "x",
        })
      ).status,
      401,
    );
    assert.equal(
      (
        await f.request("/api/auth/login", {
          method: "POST",
          headers: { "Content-Type": "text/plain" },
          body: "not JSON",
        })
      ).status,
      415,
    );
    assert.equal(
      (
        await f.request("/api/auth/login", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: "{",
        })
      ).status,
      400,
    );
    assert.equal(
      (
        await f.send("/api/auth/login", {
          username: "x".repeat(33 * 1024),
          password: "irrelevant",
        })
      ).status,
      413,
    );
  } finally {
    f.close();
  }
});

async function browserApi(
  page: Page,
  route: string,
  body: unknown = {},
  csrf?: string,
) {
  return page.evaluate(
    async ({ route, body, csrf }) => {
      const response = await fetch(`/api/auth/${route}`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          ...(csrf ? { "X-CSRF-Token": csrf } : {}),
        },
        body: JSON.stringify(body),
      });
      return { status: response.status, data: await response.json() };
    },
    { route, body, csrf },
  );
}

test(
  "real WebAuthn registration/authentication enforce owner access, UV, single-use binding, expiry and monotonic counters",
  { timeout: 90_000 },
  async () => {
    const f = await hostedFixture();
    const browser = await chromium.launch({
      channel: "chrome",
      headless: true,
    });
    try {
      const context = await browser.newContext();
      const page = await context.newPage();
      await page.route("https://portfolio.test/**", async (route) => {
        const request = route.request();
        const body = request.postDataBuffer();
        const response = await worker.fetch(
          new Request(request.url(), {
            method: request.method(),
            headers: await request.allHeaders(),
            body:
              ["GET", "HEAD"].includes(request.method()) || !body
                ? undefined
                : Uint8Array.from(body).buffer,
          }),
          f.env,
        );
        await route.fulfill({
          status: response.status,
          headers: Object.fromEntries(response.headers),
          body: Buffer.from(await response.arrayBuffer()),
        });
      });
      const cdp = await context.newCDPSession(page);
      await cdp.send("WebAuthn.enable");
      const { authenticatorId } = await cdp.send(
        "WebAuthn.addVirtualAuthenticator",
        {
          options: {
            protocol: "ctap2",
            transport: "internal",
            hasResidentKey: true,
            hasUserVerification: true,
            isUserVerified: true,
            automaticPresenceSimulation: true,
          },
        },
      );
      await page.goto(f.env.SITE_ORIGIN);
      assert.equal(
        (await browserApi(page, "passkey/register/options")).status,
        401,
      );
      const login = await browserApi(page, "login", {
        username: f.env.OWNER_USERNAME,
        password: f.password,
      });
      assert.equal(login.status, 200);
      const csrf = login.data.csrfToken as string;
      assert.equal(
        (await browserApi(page, "passkey/register/options", {}, "wrong"))
          .status,
        403,
      );
      f.db.sqlite.exec(
        `UPDATE owner_sessions SET authenticated_at=${now() - 901}`,
      );
      assert.equal(
        (await browserApi(page, "passkey/register/options", {}, csrf)).status,
        401,
      );
      f.db.sqlite.exec(`UPDATE owner_sessions SET authenticated_at=${now()}`);
      const registration = await browserApi(
        page,
        "passkey/register/options",
        {},
        csrf,
      );
      assert.equal(registration.status, 200);
      const credential = await page.evaluate(async (options) => {
        const publicKey =
          PublicKeyCredential.parseCreationOptionsFromJSON(options);
        return (
          (await navigator.credentials.create({
            publicKey,
          })) as PublicKeyCredential
        ).toJSON();
      }, registration.data.options);
      const registrationBody = {
        id: registration.data.id,
        response: credential,
      };
      assert.equal(
        (await f.send("/api/auth/passkey/register/verify", registrationBody))
          .status,
        401,
      );
      const anotherSession = await f.login();
      assert.equal(
        (
          await f.send("/api/auth/passkey/register/verify", registrationBody, {
            Cookie: anotherSession.cookie,
            "X-CSRF-Token": anotherSession.data.csrfToken,
          })
        ).status,
        400,
      );
      assert.equal(
        (
          await browserApi(
            page,
            "passkey/register/verify",
            registrationBody,
            csrf,
          )
        ).status,
        200,
      );
      assert.equal(
        (
          await browserApi(
            page,
            "passkey/register/verify",
            registrationBody,
            csrf,
          )
        ).status,
        400,
      );
      assert.equal((await browserApi(page, "logout", {}, csrf)).status, 200);
      const assertion = async () => {
        const options = await browserApi(page, "passkey/auth/options");
        assert.equal(options.status, 200);
        const challengeCookie = (await context.cookies()).find(
          (cookie) => cookie.name === "__Host-portfolio-challenge",
        )!;
        const response = await page.evaluate(async (options) => {
          const publicKey =
            PublicKeyCredential.parseRequestOptionsFromJSON(options);
          return (
            (await navigator.credentials.get({
              publicKey,
            })) as PublicKeyCredential
          ).toJSON();
        }, options.data.options);
        return {
          body: { id: options.data.id, response },
          cookie: `${challengeCookie.name}=${challengeCookie.value}`,
        };
      };
      const first = await assertion();
      assert.equal(
        (
          await f.send("/api/auth/passkey/auth/verify", first.body, {
            Cookie: first.cookie,
            Origin: "https://attacker.test",
          })
        ).status,
        403,
      );
      assert.equal(
        (
          await f.send("/api/auth/passkey/auth/verify", first.body, {
            Cookie: "__Host-portfolio-challenge=" + "x".repeat(43),
          })
        ).status,
        400,
      );
      assert.equal(
        (
          await f.send("/api/auth/passkey/auth/verify", first.body, {
            Cookie: first.cookie,
          })
        ).status,
        200,
      );
      assert.equal(
        (
          await f.send("/api/auth/passkey/auth/verify", first.body, {
            Cookie: first.cookie,
          })
        ).status,
        400,
      );
      const expired = await assertion();
      f.db.sqlite
        .prepare("UPDATE auth_challenges SET expires=0 WHERE id=?")
        .run(expired.body.id);
      assert.equal(
        (
          await f.send("/api/auth/passkey/auth/verify", expired.body, {
            Cookie: expired.cookie,
          })
        ).status,
        400,
      );
      await cdp.send("WebAuthn.setResponseOverrideBits", {
        authenticatorId,
        isBadUV: true,
      });
      const unverified = await assertion();
      assert.equal(
        (
          await f.send("/api/auth/passkey/auth/verify", unverified.body, {
            Cookie: unverified.cookie,
          })
        ).status,
        401,
      );
      await cdp.send("WebAuthn.setResponseOverrideBits", {
        authenticatorId,
        isBogusSignature: true,
      });
      const unsigned = await assertion();
      assert.equal(
        (
          await f.send("/api/auth/passkey/auth/verify", unsigned.body, {
            Cookie: unsigned.cookie,
          })
        ).status,
        401,
      );
      await cdp.send("WebAuthn.setResponseOverrideBits", { authenticatorId });
      const unknown = await assertion();
      const unknownResponse = {
        ...unknown.body.response,
        id: "unknown-credential",
      };
      assert.equal(
        (
          await f.send(
            "/api/auth/passkey/auth/verify",
            { ...unknown.body, response: unknownResponse },
            { Cookie: unknown.cookie },
          )
        ).status,
        401,
      );
      const lower = await assertion();
      const higher = await assertion();
      const stored = await cdp.send("WebAuthn.getCredentials", {
        authenticatorId,
      });
      const latestCounter = stored.credentials[0].signCount;
      // D1 calls can finish out of order. Force the older valid assertion's UPDATE last.
      f.db.beforeRun = async (query, values) => {
        if (
          /^UPDATE owner_passkeys SET counter/.test(query) &&
          Number(values[0]) < latestCounter
        )
          await new Promise((resolve) => setTimeout(resolve, 80));
      };
      const concurrent = await Promise.all([
        f.send("/api/auth/passkey/auth/verify", lower.body, {
          Cookie: lower.cookie,
        }),
        f.send("/api/auth/passkey/auth/verify", higher.body, {
          Cookie: higher.cookie,
        }),
      ]);
      assert(concurrent.some((response) => response.status === 200));
      assert.equal(
        f.db.sqlite.prepare("SELECT counter FROM owner_passkeys").get()!
          .counter,
        latestCounter,
        "An older concurrent assertion must not roll the stored counter backward",
      );
    } finally {
      await browser.close();
      f.close();
    }
  },
);
