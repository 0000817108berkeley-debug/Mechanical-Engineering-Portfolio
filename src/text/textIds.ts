import type { PortfolioData, TextStyle } from "../types";

const escapePrefix = "_id_";

/** Escape delimiter-bearing IDs without changing ordinary content IDs or paths. */
function segment(value: string | number | { id: string }) {
  const raw = typeof value === "object" ? value.id : String(value);
  return raw.includes("--") || raw.startsWith(escapePrefix)
    ? escapePrefix +
        Array.from(raw, (character) =>
          character.charCodeAt(0).toString(16).padStart(2, "0"),
        ).join("")
    : raw;
}

export function textId(...segments: (string | number | { id: string })[]) {
  return segments.map(segment).join("--");
}

export function textIdForPath(data: PortfolioData, path: (string | number)[]) {
  let current: unknown = data;
  const segments: (string | number)[] = [];
  for (const part of path) {
    const next =
      current && typeof current === "object"
        ? (current as Record<string | number, unknown>)[part]
        : undefined;
    segments.push(
      typeof part === "number" &&
        next &&
        typeof next === "object" &&
        "id" in next
        ? String(next.id)
        : part,
    );
    current = next;
  }
  return textId(...segments);
}

/** Upgrade legacy keys in memory. Only an explicit save writes the upgraded data. */
export function normalizeTextStyleIds(data: PortfolioData): PortfolioData {
  if (data.textStyleVersion === 2) return data;
  if (!data.textStyles?.length) return { ...data, textStyleVersion: 2 };
  const targets = new Map<string, Set<string>>();
  const canonicalTargets = new Set<string>();
  function visit(value: unknown, path: (string | number)[]) {
    if (path.length) {
      const legacy = path.join("--");
      const paths = targets.get(legacy) ?? new Set<string>();
      const canonical = textId(...path);
      paths.add(canonical);
      canonicalTargets.add(canonical);
      targets.set(legacy, paths);
    }
    if (Array.isArray(value)) {
      value.forEach((entry, index) =>
        visit(entry, [
          ...path,
          entry && typeof entry === "object" && "id" in entry
            ? String(entry.id)
            : index,
        ]),
      );
    } else if (value && typeof value === "object") {
      for (const [key, child] of Object.entries(value)) {
        if (
          !path.length &&
          (key === "textStyles" || key === "textStyleVersion")
        )
          continue;
        visit(child, [...path, key]);
      }
    }
  }
  visit(data, []);
  const candidates = data.textStyles.map((entry) => {
    const matches = targets.get(entry.id);
    return {
      entry,
      id: matches?.values().next().value ?? entry.id,
      // A formerly orphaned key must not acquire an unrelated target merely
      // because that target now uses the escaped spelling.
      ambiguous: matches ? matches.size > 1 : canonicalTargets.has(entry.id),
    };
  });
  const counts = new Map<string, number>();
  for (const candidate of candidates)
    counts.set(candidate.id, (counts.get(candidate.id) ?? 0) + 1);
  const used = new Set(candidates.flatMap(({ entry, id }) => [entry.id, id]));
  const styles: TextStyle[] = [];
  let recovered = 0;
  for (const { entry, id: target, ambiguous } of candidates) {
    if (ambiguous || counts.get(target)! > 1) {
      let id: string;
      do {
        id = `recovery--ambiguous--${++recovered}`;
      } while (used.has(id));
      used.add(id);
      styles.push({ ...entry, id, unresolvedTarget: entry.id });
    } else {
      styles.push(target === entry.id ? entry : { ...entry, id: target });
    }
  }
  return { ...data, textStyleVersion: 2, textStyles: styles };
}
