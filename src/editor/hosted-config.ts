import type { PortfolioData } from "../types";

export const HOSTED_EDITOR = import.meta.env.VITE_HOSTED_EDITOR === "true";

export interface HostedSnapshot {
  data: PortfolioData;
  revision: number;
}

const record = (value: unknown): value is Record<string, unknown> =>
  !!value && typeof value === "object" && !Array.isArray(value);

/** Check the public response envelope without importing the owner form schema.
 * Server-side writes perform full validation; rendering failures stay contained. */
export function isHostedSnapshot(value: unknown): value is HostedSnapshot {
  if (
    !record(value) ||
    !record(value.data) ||
    !Number.isSafeInteger(value.revision) ||
    (value.revision as number) < 0
  )
    return false;
  const data = value.data;
  return (
    data.schemaVersion === 1 &&
    record(data.settings) &&
    typeof data.settings.showPlaceholders === "boolean" &&
    record(data.profile) &&
    typeof data.profile.name === "string" &&
    typeof data.profile.resumePreview === "string" &&
    record(data.profile.resume) &&
    record(data.profile.photo) &&
    ["work", "projects", "semesters", "certifications"].every((key) =>
      Array.isArray(data[key]),
    ) &&
    ["afrotc", "nature", "piano", "veterans", "contact"].every((key) =>
      record(data[key]),
    ) &&
    (data.customSections === undefined || Array.isArray(data.customSections))
  );
}

/** The public bootstrap is separate from the owner-only storage and validation code. */
export function hostedBootstrap(): HostedSnapshot | null {
  if (!HOSTED_EDITOR) return null;
  try {
    const value: unknown = JSON.parse(
      document.getElementById("portfolio-bootstrap")?.textContent || "null",
    );
    return isHostedSnapshot(value) ? value : null;
  } catch {
    return null;
  }
}
