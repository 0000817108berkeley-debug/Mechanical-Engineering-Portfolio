import type { Photo, PortfolioData, Resource } from "../types";
import {
  textOrigin,
  withTextOrigin,
  type TextOrigin,
} from "../text/textOrigin";
import { resolveResume } from "../resume";
import { sourceVisible, type SourceIndex } from "./sourceIndex";

export interface GallerySelection {
  sources: TextOrigin[];
  collection?: string;
  selected: string;
  index: number;
}

function originFor(index: SourceIndex, value: object): TextOrigin | undefined {
  const derived = textOrigin(value);
  const path = derived?.path ?? index.objects.get(value);
  return path === undefined ? undefined : { ...derived, path };
}
export function selectDocument(index: SourceIndex, resource: Resource) {
  return originFor(index, resource)?.path ?? null;
}
export function resolveDocument(
  data: PortfolioData,
  index: SourceIndex,
  path: string | null,
  samples: boolean,
) {
  const entry = path ? index.entries.get(path) : undefined;
  if (!entry) return null;
  const value =
    path === "profile--resume"
      ? resolveResume(data.profile).resource
      : (entry.value as Resource);
  return "kind" in value &&
    typeof value.src === "string" &&
    sourceVisible(entry, samples, value)
    ? value
    : null;
}

export function selectGallery(
  index: SourceIndex,
  photos: Photo[],
  position: number,
): GallerySelection | null {
  const sources = photos.map((photo) => originFor(index, photo));
  const selected = sources[position];
  if (!selected) return null;
  const known = sources.filter((source): source is TextOrigin => !!source);
  const parent = index.entries.get(selected.path)?.parent;
  const collection =
    parent &&
    Array.isArray(index.byPath.get(parent)) &&
    known.every(
      (source) =>
        !source.fields && index.entries.get(source.path)?.parent === parent,
    )
      ? parent
      : undefined;
  return {
    sources: known,
    collection,
    selected: selected.path,
    index: position,
  };
}

export function resolveGallery(
  index: SourceIndex,
  selection: GallerySelection | null,
  samples: boolean,
) {
  if (!selection) return null;
  const collection = selection.collection
    ? index.entries.get(selection.collection)
    : undefined;
  if (
    selection.collection &&
    (!collection || !sourceVisible(collection, samples))
  )
    return null;
  const sources =
    collection && Array.isArray(collection.value)
      ? collection.value.flatMap((value) => {
          const path =
            value && typeof value === "object"
              ? index.objects.get(value)
              : undefined;
          return path === undefined ? [] : [{ path } as TextOrigin];
        })
      : selection.sources;
  const current = sources.flatMap((origin) => {
    const entry = index.entries.get(origin.path);
    if (!entry || !sourceVisible(entry, samples)) return [];
    const source = entry.value as Record<string, unknown>;
    if (origin.fields && "type" in source && source.type !== "image") return [];
    const projected = { ...source };
    for (const [target, field] of Object.entries(origin.fields ?? {}))
      projected[target] = source[field];
    if (
      typeof projected.src !== "string" ||
      typeof projected.alt !== "string" ||
      projected.hidden ||
      (!samples && projected.sample)
    )
      return [];
    return [
      { photo: withTextOrigin(projected as unknown as Photo, origin), origin },
    ];
  });
  if (!current.length) return null;
  const found = current.findIndex(
    (item) => item.origin.path === selection.selected,
  );
  const position =
    found < 0 ? Math.min(selection.index, current.length - 1) : found;
  return {
    photos: current.map((item) => item.photo),
    index: position,
    selection: {
      ...selection,
      selected: current[position].origin.path,
      index: position,
    },
    select: (next: number): GallerySelection => ({
      ...selection,
      selected: current[next].origin.path,
      index: next,
    }),
  };
}
