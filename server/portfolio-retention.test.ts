import assert from "node:assert/strict";
import { test } from "node:test";
import { readFile } from "node:fs/promises";
import { hostedFixture } from "./hosted-test-fixture";
import { cleanupPortfolioBlobs } from "./hosted";
import type { PortfolioData } from "../src/types";

const source = JSON.parse(
  await readFile(
    new URL("../src/content/portfolio.json", import.meta.url),
    "utf8",
  ),
) as PortfolioData;
const large = (name: string): PortfolioData => ({
  ...source,
  profile: { ...source.profile, name },
  projects: [
    {
      ...source.projects[0],
      blocks: Array.from({ length: 90 }, (_, index) => ({
        id: `retention-${index}`,
        title: "Long notes",
        type: "text",
        text: "x".repeat(25_000),
      })),
    },
  ],
});
const small = (name: string) => ({
  ...source,
  profile: { ...source.profile, name },
});
const seconds = () => Math.floor(Date.now() / 1000);
type Fixture = Awaited<ReturnType<typeof hostedFixture>>;
const pointer = (fixture: Fixture) =>
  JSON.parse(
    String(
      fixture.db.sqlite
        .prepare("SELECT json FROM portfolio_data WHERE id=1")
        .get()!.json,
    ),
  ).__portfolioBlob as string | undefined;
const queued = (fixture: Fixture, key: string) =>
  fixture.db.sqlite
    .prepare(
      "SELECT object_key,delete_after FROM portfolio_blob_cleanup WHERE object_key=?",
    )
    .get(key);
async function owner(fixture: Fixture) {
  const login = await fixture.login();
  return { Cookie: login.cookie, "X-CSRF-Token": login.data.csrfToken };
}
async function save(
  fixture: Fixture,
  auth: Record<string, string>,
  data: PortfolioData,
  revision: number,
) {
  const response = await fixture.send(
    "/api/portfolio",
    { data, revision },
    auth,
    "PUT",
  );
  return { status: response.status, body: await response.json() };
}

test("replaced blobs are queued atomically, survive the grace period, and conflicts retain the current snapshot", async () => {
  const f = await hostedFixture();
  try {
    const auth = await owner(f);
    assert.equal((await save(f, auth, large("A"), 0)).status, 200);
    const first = pointer(f)!;
    const started = seconds();
    assert.equal((await save(f, auth, large("B"), 1)).status, 200);
    const second = pointer(f)!;
    assert.notEqual(first, second);
    assert(Number(queued(f, first)!.delete_after) >= started + 86400);
    assert(Number(queued(f, first)!.delete_after) <= seconds() + 86400);
    assert.equal(f.assets.size, 2);
    assert.equal(queued(f, second), undefined);
    assert.equal(
      (await save(f, auth, large("Rejected stale save"), 1)).status,
      409,
    );
    assert.equal(pointer(f), second);
    assert.equal(
      f.assets.size,
      2,
      "A conflicted save deletes only its unique uncommitted staging object",
    );
    assert.equal(queued(f, second), undefined);
    assert.equal((await save(f, auth, small("C"), 2)).status, 200);
    assert(queued(f, first));
    assert(queued(f, second));
    assert(f.assets.has(first) && f.assets.has(second));
    f.db.sqlite
      .prepare(
        "UPDATE portfolio_blob_cleanup SET delete_after=? WHERE object_key=?",
      )
      .run(seconds() - 1, first);
    assert.equal((await save(f, auth, small("D"), 3)).status, 200);
    assert(!f.assets.has(first));
    assert.equal(queued(f, first), undefined);
    assert(
      f.assets.has(second),
      "The other retired snapshot is still inside its own grace period",
    );
    const current = await (await f.request("/api/portfolio")).json();
    assert.equal(current.data.profile.name, "D");
    assert.equal(current.revision, 4);
  } finally {
    f.close();
  }
});

test("cleanup processes at most four due jobs and protects the current pointer and shared uploaded media", async () => {
  const f = await hostedFixture();
  try {
    const auth = await owner(f);
    assert.equal((await save(f, auth, large("Current"), 0)).status, 200);
    const active = pointer(f)!;
    const payload = new TextEncoder().encode("retired").buffer;
    const insert = f.db.sqlite.prepare(
      "INSERT INTO portfolio_blob_cleanup(object_key,delete_after) VALUES(?,0)",
    );
    insert.run(active);
    const shared = `uploads/${"a".repeat(24)}.png`;
    await f.env.BUCKET.put(shared, payload, {
      httpMetadata: { contentType: "image/png" },
    });
    insert.run(shared);
    const oldKeys = Array.from(
      { length: 6 },
      () => `portfolio-data/${crypto.randomUUID()}.json`,
    );
    for (const key of oldKeys) {
      await f.env.BUCKET.put(key, payload, {
        httpMetadata: { contentType: "application/json" },
      });
      insert.run(key);
    }
    const deletions: string[] = [];
    const remove = f.env.BUCKET.delete;
    f.env.BUCKET.delete = async (key) => {
      deletions.push(key);
      await remove(key);
    };
    // A later save retires the current object, refreshing its deadline even if
    // a stale queue row incorrectly said it was immediately eligible.
    assert.equal((await save(f, auth, large("New current"), 1)).status, 200);
    const next = pointer(f)!;
    assert.equal(deletions.length, 4);
    assert(deletions.every((key) => oldKeys.includes(key)));
    assert.equal(oldKeys.filter((key) => f.assets.has(key)).length, 2);
    assert(f.assets.has(active) && f.assets.has(next) && f.assets.has(shared));
    assert(Number(queued(f, active)!.delete_after) >= seconds() + 86399);
    insert.run(next);
    // Exercise the current-object filter directly without changing the pointer:
    // a metadata-only SQL update must not retire or delete the referenced blob.
    const before = f.assets.size;
    f.db.sqlite
      .prepare("UPDATE portfolio_data SET updated_at=? WHERE id=1")
      .run(seconds());
    assert.equal(f.assets.size, before);
    assert(f.assets.has(next));
    await cleanupPortfolioBlobs(f.env);
    assert(f.assets.has(next));
    assert(queued(f, next));
    assert(f.assets.has(shared));
    assert(!deletions.includes(next) && !deletions.includes(shared));
  } finally {
    f.close();
  }
});

test("cleanup failures cannot turn committed saves into errors or discard retry jobs", async () => {
  const f = await hostedFixture();
  try {
    const auth = await owner(f);
    assert.equal((await save(f, auth, large("Retire me"), 0)).status, 200);
    const old = pointer(f)!;
    assert.equal((await save(f, auth, small("Small baseline"), 1)).status, 200);
    f.db.sqlite
      .prepare(
        "UPDATE portfolio_blob_cleanup SET delete_after=0 WHERE object_key=?",
      )
      .run(old);
    const remove = f.env.BUCKET.delete;
    f.env.BUCKET.delete = async () => {
      throw new Error("Simulated object-store interruption");
    };
    assert.equal(
      (await save(f, auth, small("Saved despite R2 cleanup failure"), 2))
        .status,
      200,
    );
    assert(f.assets.has(old));
    assert(queued(f, old));
    f.env.BUCKET.delete = remove;
    f.db.beforeRun = async (query) => {
      if (query.startsWith("DELETE FROM portfolio_blob_cleanup"))
        throw new Error("Simulated queue acknowledgment failure");
    };
    assert.equal(
      (await save(f, auth, small("Saved despite queue failure"), 3)).status,
      200,
    );
    assert(!f.assets.has(old));
    assert(queued(f, old));
    f.db.beforeRun = undefined;
    assert.equal(
      (await save(f, auth, small("Retry acknowledged"), 4)).status,
      200,
    );
    assert.equal(queued(f, old), undefined);
    const originalPrepare = f.env.DB.prepare.bind(f.env.DB);
    f.env.DB.prepare = (query) => {
      if (query.startsWith("SELECT object_key FROM portfolio_blob_cleanup"))
        throw new Error("Simulated unavailable cleanup query");
      return originalPrepare(query);
    };
    assert.equal(
      (await save(f, auth, small("Saved despite housekeeping outage"), 5))
        .status,
      200,
    );
    const current = await (await f.request("/api/portfolio")).json();
    assert.equal(current.revision, 6);
    assert.equal(
      current.data.profile.name,
      "Saved despite housekeeping outage",
    );
  } finally {
    f.close();
  }
});
