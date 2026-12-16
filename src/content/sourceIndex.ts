import { textId } from "../text/textIds";
import type { PortfolioData } from "../types";

export interface SourceEntry {
  value: object;
  path: string;
  parent?: string;
  ancestorHidden: boolean;
  ancestorSample: boolean;
  ancestorStatic: boolean;
  inactive: boolean;
}
export interface SourceIndex {
  objects: WeakMap<object, string>;
  byPath: Map<string, object>;
  ids: Map<string, { object: object; path: string } | null>;
  entries: Map<string, SourceEntry>;
}
const indexes = new WeakMap<object, SourceIndex>();

/** One identity-cached traversal serves text editing and open media selections. */
export function sourceIndex(data: PortfolioData): SourceIndex {
  const cached = indexes.get(data);
  if (cached) return cached;
  const index: SourceIndex = {
    objects: new WeakMap(),
    byPath: new Map(),
    ids: new Map(),
    entries: new Map(),
  };
  function visit(
    value: unknown,
    path: (string | number)[],
    parent?: SourceEntry,
  ) {
    if (!value || typeof value !== "object") return;
    const key = textId(...path);
    const flags = parent?.value as Record<string, unknown> | undefined;
    const entry: SourceEntry = {
      value,
      path: key,
      parent: parent?.path,
      ancestorHidden: !!(parent?.ancestorHidden || flags?.hidden),
      ancestorSample: !!(parent?.ancestorSample || flags?.sample),
      ancestorStatic: !!(parent?.ancestorStatic || flags?.doNotExpand),
      inactive: !!(
        parent?.inactive ||
        (typeof flags?.type === "string" &&
          path.at(-1) === "images" &&
          flags.type !== "gallery") ||
        (typeof flags?.type === "string" &&
          path.at(-1) === "resource" &&
          flags.type !== "document")
      ),
    };
    index.objects.set(value, key);
    index.byPath.set(key, value);
    index.entries.set(key, entry);
    if ("id" in value && typeof value.id === "string")
      index.ids.set(
        value.id,
        index.ids.has(value.id) ? null : { object: value, path: key },
      );
    if (Array.isArray(value))
      value.forEach((child, position) =>
        visit(
          child,
          [
            ...path,
            child && typeof child === "object" && "id" in child
              ? String(child.id)
              : position,
          ],
          entry,
        ),
      );
    else
      for (const [property, child] of Object.entries(value)) {
        if (
          !path.length &&
          (property === "textStyles" || property === "textStyleVersion")
        )
          continue;
        visit(child, [...path, property], entry);
      }
  }
  visit(data, []);
  indexes.set(data, index);
  return index;
}

export function sourceVisible(
  entry: SourceEntry,
  samples: boolean,
  value = entry.value,
) {
  const flags = value as {
    hidden?: boolean;
    sample?: boolean;
    doNotExpand?: boolean;
  };
  return (
    !entry.inactive &&
    !entry.ancestorHidden &&
    !entry.ancestorStatic &&
    !flags.hidden &&
    !flags.doNotExpand &&
    (samples || (!entry.ancestorSample && !flags.sample))
  );
}
