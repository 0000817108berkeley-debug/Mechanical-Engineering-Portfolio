import assert from "node:assert/strict";
import { test } from "node:test";
import { readFile } from "node:fs/promises";
import type { PortfolioData } from "../src/types";
import {
  resolveSectionOrder,
  sectionOrderItems,
} from "../src/content/section-order";
import { textId } from "../src/text/textIds";

const fixture: PortfolioData = JSON.parse(
  await readFile(
    new URL("../tests/fixtures/saved-portfolio-v1.json", import.meta.url),
    "utf8",
  ),
);
const defaults = [
  "summary",
  "work-history",
  "university-projects",
  "coursework",
  "custom-section-skills",
  "fun-facts",
  "contact",
];

function freeze(value: unknown) {
  if (value && typeof value === "object") {
    Object.values(value).forEach(freeze);
    Object.freeze(value);
  }
}

test("default section order inserts Skills after Coursework without rewriting saved content", () => {
  const data = structuredClone(fixture);
  delete data.sectionOrder;
  delete data.customSections;
  freeze(data);
  const before = JSON.stringify(data);
  assert.deepEqual(resolveSectionOrder(data), defaults);
  assert.equal(JSON.stringify(data), before);
  assert.equal(data.customSections, undefined);
  assert.deepEqual(
    resolveSectionOrder({ ...data, customSections: [] }),
    defaults.filter((id) => id !== "custom-section-skills"),
  );
  const hidden = {
    ...data,
    customSections: [
      {
        id: "skills",
        title: "Renamed",
        description: "",
        entries: [],
        hidden: true,
      },
    ],
  };
  assert.deepEqual(resolveSectionOrder(hidden), defaults);
});

test("saved order remains authoritative while missing, stale, restored and duplicate IDs resolve safely", () => {
  const data: PortfolioData = {
    ...structuredClone(fixture),
    customSections: [
      { id: "skills", title: "Skills", description: "", entries: [] },
      { id: "new", title: "New section", description: "", entries: [] },
    ],
    sectionOrder: [
      "contact",
      "custom-section-deleted",
      "fun-facts",
      "coursework",
      "summary",
      "summary",
      "university-projects",
      "work-history",
      "unknown",
    ],
  };
  freeze(data);
  const before = JSON.stringify(data);
  const resolved = resolveSectionOrder(data);
  assert.deepEqual(resolved, [
    "contact",
    "fun-facts",
    "custom-section-new",
    "coursework",
    "custom-section-skills",
    "summary",
    "university-projects",
    "work-history",
  ]);
  assert.equal(JSON.stringify(data), before);
  assert.deepEqual(
    resolved.filter((id) => data.sectionOrder!.includes(id)),
    [
      "contact",
      "fun-facts",
      "coursework",
      "summary",
      "university-projects",
      "work-history",
    ],
  );
  const restored = {
    ...data,
    customSections: [
      ...data.customSections!,
      { id: "deleted", title: "Restored", description: "", entries: [] },
    ],
  };
  assert.equal(resolveSectionOrder(restored)[1], "custom-section-deleted");
  assert.deepEqual(resolveSectionOrder({ ...data, sectionOrder: [] }), [
    ...defaults.slice(0, -1),
    "custom-section-new",
    "contact",
  ]);
});

test("ordering labels retain text overrides, escaped stable IDs and accessible blank fallbacks", () => {
  const data: PortfolioData = {
    ...structuredClone(fixture),
    customSections: [
      { id: "skills", title: "Toolbox", description: "", entries: [] },
      {
        id: "with--delimiter",
        title: "Original",
        description: "",
        entries: [],
      },
      { id: "empty", title: "", description: "", entries: [] },
    ],
    copy: {
      ...fixture.copy,
      workHistory: "My experience",
      coursework: "",
      contact: "Reach {name}",
    },
    textStyles: [
      {
        id: textId("customSections", "with--delimiter", "title"),
        text: "Personal heading",
        hidden: true,
      },
      { id: textId("copy", "funFacts"), text: "Beyond engineering" },
    ],
  };
  freeze(data);
  const labels = new Map(
    sectionOrderItems(data).map((entry) => [entry.id, entry.label]),
  );
  assert.equal(labels.get("work-history"), "My experience");
  assert.equal(labels.get("coursework"), "Coursework");
  assert.equal(labels.get("contact"), `Reach ${data.profile.name}`);
  assert.equal(labels.get("custom-section-skills"), "Toolbox");
  assert.equal(
    labels.get("custom-section-with--delimiter"),
    "Personal heading",
  );
  assert.equal(labels.get("custom-section-empty"), "Custom section 3");
  assert.equal(labels.get("fun-facts"), "Beyond engineering");
});
