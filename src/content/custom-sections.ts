import type { CustomSection, PortfolioData } from "../types";

/** Older content gets a usable Skills section in memory; no file is written. */
export function withDefaultCustomSections(data: PortfolioData): PortfolioData {
  if (data.customSections !== undefined) return data;
  return {
    ...data,
    customSections: [
      { id: "skills", title: "Skills", description: "", entries: [] },
    ],
  };
}

export function customSectionAnchor(section: Pick<CustomSection, "id">) {
  return `custom-section-${section.id}`;
}
