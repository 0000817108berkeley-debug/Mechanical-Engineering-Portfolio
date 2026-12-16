import type { PortfolioData } from "../types";
import { copyDefaults, interpolate, type CopyKey } from "../text/copy";
import { textId } from "../text/textIds";
import {
  customSectionAnchor,
  withDefaultCustomSections,
} from "./custom-sections";

export const sectionCopyKeys: Record<string, CopyKey> = {
  summary: "summary",
  "work-history": "workHistory",
  "university-projects": "universityProjects",
  coursework: "coursework",
  "fun-facts": "funFacts",
  contact: "contact",
};

function defaultSectionOrder(data: PortfolioData): string[] {
  const custom = withDefaultCustomSections(data).customSections!;
  return [
    "summary",
    "work-history",
    "university-projects",
    "coursework",
    ...custom
      .filter((section) => section.id === "skills")
      .map(customSectionAnchor),
    "fun-facts",
    ...custom
      .filter((section) => section.id !== "skills")
      .map(customSectionAnchor),
    "contact",
  ];
}

/** Resolve presentation only: stored order and hidden sections are never rewritten. */
export function resolveSectionOrder(data: PortfolioData): string[] {
  const defaults = defaultSectionOrder(data);
  const valid = new Set(defaults);
  const seen = new Set<string>();
  const result = (data.sectionOrder ?? []).filter((id) => {
    if (!valid.has(id) || seen.has(id)) return false;
    seen.add(id);
    return true;
  });
  for (let index = 0; index < defaults.length; index++) {
    const id = defaults[index];
    if (seen.has(id)) continue;
    // Insert newly introduced sections near their default neighbors without
    // changing the relative order of any existing owner-selected sections.
    const previous = defaults
      .slice(0, index)
      .reverse()
      .find((item) => seen.has(item));
    const next = defaults.slice(index + 1).find((item) => seen.has(item));
    const position = previous
      ? result.indexOf(previous) + 1
      : next
        ? result.indexOf(next)
        : result.length;
    result.splice(position, 0, id);
    seen.add(id);
  }
  return result;
}

/** Readable editor labels retain copy/custom text, with a fallback for blank text. */
export function sectionOrderItems(
  data: PortfolioData,
): { id: string; label: string }[] {
  const custom = withDefaultCustomSections(data).customSections!;
  const styles = new Map<string, string>();
  for (const style of data.textStyles ?? []) {
    if (style.text !== undefined && !styles.has(style.id))
      styles.set(style.id, style.text);
  }
  return resolveSectionOrder(data).map((id) => {
    const key = sectionCopyKeys[id];
    const sectionIndex = custom.findIndex(
      (section) => customSectionAnchor(section) === id,
    );
    const section = custom[sectionIndex];
    const fallback = key
      ? copyDefaults[key]
      : `Custom section ${sectionIndex + 1}`;
    const value = key
      ? (styles.get(textId("copy", key)) ??
        interpolate(data.copy?.[key] ?? copyDefaults[key], {
          name: data.profile.name,
        }))
      : (styles.get(textId("customSections", section.id, "title")) ??
        section.title);
    return { id, label: value.trim() ? value : fallback };
  });
}
