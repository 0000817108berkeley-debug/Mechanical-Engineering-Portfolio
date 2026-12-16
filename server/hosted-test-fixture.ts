import { DatabaseSync, type SQLInputValue } from "node:sqlite";
import { readFile, readdir } from "node:fs/promises";
import { hash } from "bcryptjs";
import worker from "./hosted";
import type { HostedEnv, Statement } from "./hosted-types";

/** Execute production SQL against SQLite, including transactional D1-style batches. */
export class TestDatabase {
  readonly sqlite: DatabaseSync;
  constructor(filename = ":memory:") {
    this.sqlite = new DatabaseSync(filename);
  }
  beforeRun?: (query: string, values: unknown[]) => Promise<void>;
  prepare(query: string): Statement {
    const owner = this;
    let values: unknown[] = [];
    const execute = () => owner.sqlite.prepare(query);
    const bound = () => values as SQLInputValue[];
    return {
      bind(...input) {
        values = input;
        return this;
      },
      async first<T>(column?: string) {
        const result = execute().get(...bound());
        return result ? ((column ? result[column] : { ...result }) as T) : null;
      },
      async all<T>() {
        return {
          results: execute()
            .all(...bound())
            .map((row) => ({ ...row })) as T[],
        };
      },
      async run() {
        if (owner.beforeRun) await owner.beforeRun(query, values);
        return { meta: { changes: Number(execute().run(...bound()).changes) } };
      },
      // The test adapter uses this private method to keep each batch synchronous.
      executeSync() {
        return { meta: { changes: Number(execute().run(...bound()).changes) } };
      },
    } as Statement;
  }
  async batch(statements: Statement[]) {
    this.sqlite.exec("BEGIN");
    try {
      const result = statements.map((statement) =>
        (statement as Statement & { executeSync(): unknown }).executeSync(),
      );
      this.sqlite.exec("COMMIT");
      return result;
    } catch (error) {
      this.sqlite.exec("ROLLBACK");
      throw error;
    }
  }
}

export async function hostedFixture() {
  const db = new TestDatabase();
  const migrations = new URL("../drizzle/", import.meta.url);
  for (const filename of (await readdir(migrations))
    .filter((name) => /^\d+_.+\.sql$/.test(name))
    .sort())
    db.sqlite.exec(await readFile(new URL(filename, migrations), "utf8"));
  const assets = new Map<
    string,
    { bytes: Uint8Array<ArrayBuffer>; contentType: string; etag: string }
  >();
  const password = `fixture-${crypto.randomUUID()}`;
  const env: HostedEnv = {
    DB: db,
    SITE_ORIGIN: "https://portfolio.test",
    OWNER_USERNAME: "fixture-owner",
    OWNER_PASSWORD_HASH: await hash(password, 4),
    BUCKET: {
      async put(key, body, options) {
        assets.set(key, {
          bytes: new Uint8Array(body.slice(0)),
          contentType: options.httpMetadata.contentType,
          etag: `"${key}"`,
        });
      },
      async get(key, options) {
        const object = assets.get(key);
        const range = options?.range ?? {
          offset: 0,
          length: object?.bytes.length ?? 0,
        };
        return object
          ? {
              body: new Response(
                object.bytes.slice(range.offset, range.offset + range.length),
              ).body!,
              size: object.bytes.length,
              range,
              httpEtag: object.etag,
              httpMetadata: { contentType: object.contentType },
            }
          : null;
      },
      async head(key) {
        const value = assets.get(key);
        return value
          ? { size: value.bytes.length, httpEtag: value.etag }
          : null;
      },
      async delete(key) {
        assets.delete(key);
      },
    },
    ASSETS: {
      async fetch(request) {
        return new URL(request.url).pathname === "/"
          ? new Response(
              "<!doctype html><html><head><title>Hosted test fixture</title></head><body>Fixture</body></html>",
              { headers: { "Content-Type": "text/html", ETag: '"static"' } },
            )
          : new Response("Not found", { status: 404 });
      },
    },
  };
  const request = (route: string, options: RequestInit = {}) => {
    const headers = new Headers(options.headers);
    if (
      options.method &&
      !["GET", "HEAD"].includes(options.method) &&
      !headers.has("Origin")
    )
      headers.set("Origin", env.SITE_ORIGIN);
    return worker.fetch(
      new Request(new URL(route, env.SITE_ORIGIN), { ...options, headers }),
      env,
    );
  };
  const send = (
    route: string,
    body: unknown,
    headers: HeadersInit = {},
    method = "POST",
  ) =>
    request(route, {
      method,
      body: JSON.stringify(body),
      headers: {
        "Content-Type": "application/json",
        ...Object.fromEntries(new Headers(headers)),
      },
    });
  const login = async () => {
    const response = await send("/api/auth/login", {
      username: env.OWNER_USERNAME,
      password,
    });
    const data = (await response.json()) as {
      csrfToken: string;
      authenticated: boolean;
    };
    return {
      response,
      data,
      cookie: response.headers.get("set-cookie")?.split(";")[0] ?? "",
    };
  };
  return {
    db,
    env,
    assets,
    password,
    request,
    send,
    login,
    close: () => db.sqlite.close(),
  };
}
