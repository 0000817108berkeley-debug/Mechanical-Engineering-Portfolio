import assert from "node:assert/strict";
import { test } from "node:test";
import { readFile } from "node:fs/promises";
import type { PortfolioData } from "../src/types";
import {
  createPortfolioState,
  portfolioReducer,
  serializePortfolio,
} from "../src/hooks/portfolioState";

const original = JSON.parse(
  await readFile(
    new URL("../src/content/portfolio.json", import.meta.url),
    "utf8",
  ),
) as PortfolioData;
const renamed = (name: string): PortfolioData => ({
  ...original,
  profile: { ...original.profile, name },
});

test("a clean view follows imported JSON edits and ignores formatting-only changes", () => {
  const start = createPortfolioState(original);
  const next = portfolioReducer(start, {
    type: "source",
    data: renamed("Updated on disk"),
  });
  assert.equal(next.data.profile.name, "Updated on disk");
  assert.equal(next.dataKey, next.savedKey);
  assert.equal(next.conflict, false);
  assert.equal(
    serializePortfolio({ a: 1, b: [2, 3] }),
    serializePortfolio({ b: [2, 3], a: 1 }),
  );
  assert.notEqual(serializePortfolio([2, 3]), serializePortfolio([3, 2]));
});

test("HMR and opening an editor session preserve a dirty draft and advance its saved baseline", () => {
  const start = createPortfolioState(original);
  const draft = portfolioReducer(start, {
    type: "draft",
    data: renamed("My unsaved draft"),
  });
  const external = portfolioReducer(draft, {
    type: "source",
    data: renamed("Changed in another editor"),
  });
  assert.equal(external.data.profile.name, "My unsaved draft");
  assert.equal(external.savedData.profile.name, "Changed in another editor");
  assert.equal(external.conflict, true);
  const session = portfolioReducer(draft, {
    type: "saved",
    data: renamed("Latest session snapshot"),
  });
  assert.equal(session.data.profile.name, "My unsaved draft");
  assert.equal(session.savedData.profile.name, "Latest session snapshot");
  const discarded = portfolioReducer(external, {
    type: "draft",
    data: external.savedData,
  });
  assert.equal(discarded.dataKey, discarded.savedKey);
  assert.equal(discarded.conflict, false);
});

test("an acknowledged save stays clean while its JSON module update is pending", () => {
  const start = createPortfolioState(original);
  const changed = renamed("Saved draft");
  const draft = portfolioReducer(start, { type: "draft", data: changed });
  const saved = portfolioReducer(draft, { type: "saved", data: changed });
  assert.equal(saved.dataKey, saved.savedKey);
  assert.equal(saved.conflict, false);
  const staleImport = portfolioReducer(saved, {
    type: "source",
    data: original,
  });
  assert.equal(staleImport, saved);
  const currentImport = portfolioReducer(staleImport, {
    type: "source",
    data: changed,
  });
  assert.equal(currentImport.data.profile.name, "Saved draft");
  assert.equal(currentImport.dataKey, currentImport.savedKey);
  const editedAgain = portfolioReducer(currentImport, {
    type: "draft",
    data: renamed("Newer unsaved edit"),
  });
  const lateCallback = portfolioReducer(editedAgain, {
    type: "saved",
    data: changed,
  });
  assert.equal(lateCallback.data.profile.name, "Newer unsaved edit");
  assert.notEqual(lateCallback.dataKey, lateCallback.savedKey);
});

test("a delayed save acknowledgment cannot roll back a newer source, including a reverted source", () => {
  const start = createPortfolioState(original);
  const saving = renamed("Save in flight");
  const newer = renamed("Newer disk contents");
  const drafted = portfolioReducer(start, { type: "draft", data: saving });
  const observedSave = portfolioReducer(drafted, {
    type: "source",
    data: saving,
  });
  const observedNewer = portfolioReducer(observedSave, {
    type: "source",
    data: newer,
  });
  const late = portfolioReducer(observedNewer, {
    type: "saved",
    data: saving,
    startedAtVersion: drafted.baselineVersion,
  });
  assert.equal(late, observedNewer);
  assert.equal(late.data.profile.name, "Newer disk contents");
  assert.equal(late.dataKey, late.savedKey);
  assert.equal(portfolioReducer(late, { type: "source", data: newer }), late);
  const reverted = portfolioReducer(observedNewer, {
    type: "source",
    data: original,
  });
  assert.equal(
    portfolioReducer(reverted, {
      type: "saved",
      data: saving,
      startedAtVersion: start.baselineVersion,
    }),
    reverted,
    "Returning to identical content still counts as a newer observation",
  );
});
