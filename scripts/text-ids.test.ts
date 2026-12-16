import assert from "node:assert/strict";
import { test } from "node:test";
import { readFile } from "node:fs/promises";
import type { PortfolioData } from "../src/types";
import { validatePortfolio } from "../src/editor/schema";
import {
  normalizeTextStyleIds,
  textId,
  textIdForPath,
} from "../src/text/textIds";
import {
  createPortfolioState,
  portfolioReducer,
} from "../src/hooks/portfolioState";

const source = JSON.parse(
  await readFile(
    new URL("../src/content/portfolio.json", import.meta.url),
    "utf8",
  ),
) as PortfolioData;
function collisionData() {
  const data = structuredClone(source);
  delete data.textStyleVersion;
  const first = {
    ...data.projects[0],
    id: "a",
    blocks: [
      {
        id: "b",
        type: "text" as const,
        title: "Nested title",
        text: "Nested content",
      },
    ],
  };
  const second = {
    ...data.projects[0],
    id: "a--blocks--b",
    title: "Other project",
    blocks: [],
  };
  data.projects = [first, second];
  data.textStyles = [];
  return data;
}

test("ordinary text paths stay stable while delimiters and escape-looking IDs remain distinct", () => {
  assert.equal(
    textId("projects", "ordinary-id", "title"),
    "projects--ordinary-id--title",
  );
  assert.equal(textId("copy", "workNote"), "copy--workNote");
  const data = collisionData();
  validatePortfolio(data);
  const nested = textIdForPath(data, ["projects", 0, "blocks", 0, "title"]);
  const other = textIdForPath(data, ["projects", 1, "title"]);
  assert.notEqual(nested, other);
  assert.equal(nested, "projects--a--blocks--b--title");
  assert.notEqual(textId("a--b"), textId("_id_612d2d62"));
  assert.equal(textId("__proto__"), "__proto__");
  assert.equal(textId("constructor"), "constructor");
});

test("unambiguous legacy styles migrate without changing content, values, or ordinary paths", () => {
  const data = collisionData();
  data.projects = [data.projects[1]];
  data.textStyles = [
    { id: "projects--a--blocks--b--title", scale: 175, text: "Custom title" },
    { id: "profile--name", hidden: true },
  ];
  const before = structuredClone(data);
  const result = normalizeTextStyleIds(data);
  validatePortfolio(result);
  assert.deepEqual(data, before);
  assert.equal(result.textStyleVersion, 2);
  assert.equal(result.projects, data.projects);
  assert.equal(
    result.textStyles![0].id,
    textIdForPath(result, ["projects", 0, "title"]),
  );
  assert.equal(result.textStyles![0].text, "Custom title");
  assert.equal(result.textStyles![0].scale, 175);
  assert.deepEqual(result.textStyles![1], data.textStyles[1]);
  assert.equal(normalizeTextStyleIds(result), result);
  const staleStyle = {
    id: result.textStyles![0].id,
    text: "An unrelated stale key",
  };
  data.textStyles!.push(staleStyle);
  const overlapping = normalizeTextStyleIds(data);
  assert.equal(
    overlapping.textStyles!.filter((entry) => entry.unresolvedTarget).length,
    2,
  );
  validatePortfolio(overlapping);
  data.textStyles = [staleStyle];
  const orphan = normalizeTextStyleIds(data);
  assert.equal(orphan.textStyles![0].unresolvedTarget, staleStyle.id);
  assert.equal(orphan.textStyles![0].text, "An unrelated stale key");
  assert.notEqual(
    orphan.textStyles![0].id,
    textIdForPath(orphan, ["projects", 0, "title"]),
  );
  validatePortfolio(orphan);
});

test("ambiguous legacy styles remain recoverable, while newly edited canonical targets survive reload", () => {
  const data = collisionData();
  const oldId = "projects--a--blocks--b--title";
  data.textStyles = [
    { id: oldId, hidden: true, scale: 200, text: "Preserved legacy wording" },
  ];
  const result = normalizeTextStyleIds(data);
  const recovered = result.textStyles![0];
  assert.equal(recovered.unresolvedTarget, oldId);
  assert.equal(recovered.text, "Preserved legacy wording");
  assert.equal(recovered.hidden, true);
  assert.equal(recovered.scale, 200);
  assert.notEqual(
    recovered.id,
    textIdForPath(result, ["projects", 0, "blocks", 0, "title"]),
  );
  assert.notEqual(
    recovered.id,
    textIdForPath(result, ["projects", 1, "title"]),
  );
  result.textStyles!.push({ id: oldId, scale: 150 });
  const reloaded = normalizeTextStyleIds(
    JSON.parse(JSON.stringify(result)) as PortfolioData,
  );
  assert.deepEqual(reloaded, result);
  validatePortfolio(reloaded);
});

test("initial content, HMR, imported drafts, and saved snapshots all normalize consistently", () => {
  const data = collisionData();
  data.textStyles = [
    { id: "projects--a--blocks--b--title", text: "Recover me" },
  ];
  const expected = normalizeTextStyleIds(data);
  assert.deepEqual(createPortfolioState(data).data, expected);
  for (const type of ["source", "draft", "saved"] as const) {
    const state = portfolioReducer(createPortfolioState(source), {
      type,
      data,
    });
    assert.deepEqual(state.data, expected);
  }
});
