import {
  createContext,
  useContext,
  useMemo,
  type CSSProperties,
  type ReactNode,
} from "react";
import type { PortfolioData, TextStyle } from "../types";
import { copyDefaults, interpolate, type CopyKey } from "./copy";
import { AsyncPanel } from "../components/AsyncPanel";
import { normalizeTextStyleIds, textId, textIdForPath } from "./textIds";
import { textOrigin, withTextOrigin } from "./textOrigin";
import { sourceIndex, type SourceIndex } from "../content/sourceIndex";
export { textId, textIdForPath } from "./textIds";
import "../styles/typography.css";

const loadInlineTextEditor =
  import.meta.env.DEV || import.meta.env.VITE_HOSTED_EDITOR === "true"
    ? () => import("../editor/InlineTextEditor")
    : null;

const TypographyContext = createContext<Pick<
  PortfolioData,
  "profile" | "copy" | "textStyles"
> | null>(null);
const TextStylesContext = createContext<ReadonlyMap<string, TextStyle>>(
  new Map(),
);
const TextPathsContext = createContext<SourceIndex>({
  objects: new WeakMap(),
  byPath: new Map(),
  ids: new Map(),
  entries: new Map(),
});

/** Link deliberate preview copies without guessing between reused item IDs. */
export function useDerivedText() {
  const paths = useContext(TextPathsContext);
  return <T extends object>(
    copy: T,
    original: object,
    fields?: Record<string, string>,
  ): T => {
    const path = paths.objects.get(original) ?? textOrigin(original)?.path;
    return withTextOrigin(
      copy,
      path === undefined ? undefined : { path, fields },
    );
  };
}

/** Native controls cannot contain text wrapper spans; share their saved styling. */
export function useTextStyle(id: string): {
  hidden: boolean;
  text?: string;
  style: CSSProperties | undefined;
} {
  const entry = useContext(TextStylesContext).get(id);
  return {
    hidden: entry?.hidden === true,
    text: entry?.text,
    style:
      entry?.scale && entry.scale !== 100
        ? { fontSize: `${entry.scale / 100}em` }
        : undefined,
  };
}

export function TypographyProvider({
  data: source,
  children,
  editing = false,
  onChange,
}: {
  data: PortfolioData;
  children: ReactNode;
  editing?: boolean;
  onChange?: (data: PortfolioData) => void;
}) {
  const data = useMemo(() => normalizeTextStyleIds(source), [source]);
  const styles = useMemo(() => {
    const index = new Map<string, TextStyle>();
    for (const entry of data.textStyles ?? []) {
      // Preserve the former find() behavior even for an unvalidated duplicate ID.
      if (!index.has(entry.id)) index.set(entry.id, entry);
    }
    return index;
  }, [data.textStyles]);
  const paths = useMemo(() => sourceIndex(data), [data]);
  return (
    <TypographyContext.Provider value={data}>
      <TextStylesContext.Provider value={styles}>
        <TextPathsContext.Provider value={paths}>
          {children}
          {editing && onChange && loadInlineTextEditor && (
            <AsyncPanel
              load={loadInlineTextEditor}
              loading={null}
              componentProps={{ data, onChange }}
            />
          )}
        </TextPathsContext.Provider>
      </TextStylesContext.Provider>
    </TypographyContext.Provider>
  );
}

export function FieldText({
  object,
  field,
  children,
  keepAccessible = false,
  accessibleFallback,
}: {
  object: object;
  field: string | (string | number)[];
  children?: ReactNode;
  keepAccessible?: boolean;
  accessibleFallback?: ReactNode;
}) {
  const paths = useContext(TextPathsContext);
  const origin = textOrigin(object);
  const liveSource = origin ? paths.byPath.get(origin.path) : undefined;
  const source = paths.objects.get(object);
  const fallback =
    "id" in object ? paths.ids.get(String(object.id)) : undefined;
  let segments = typeof field === "string" ? [field] : field;
  const originalSegments = segments;
  const alias = origin?.fields?.[String(segments[0])];
  if (alias) segments = [alias, ...segments.slice(1)];
  if (
    !origin &&
    !source &&
    fallback &&
    segments[0] === "caption" &&
    !("caption" in fallback.object) &&
    "title" in fallback.object
  )
    segments = ["title"];
  const path = origin?.path ?? source ?? fallback?.path;
  const id = [path, ...segments].join("--");
  let value: unknown = liveSource ?? object;
  for (const part of liveSource ? segments : originalSegments)
    value =
      value && typeof value === "object"
        ? (value as Record<string | number, unknown>)[part]
        : undefined;
  const content =
    children !== undefined
      ? children
      : typeof value === "string" || typeof value === "number"
        ? value
        : null;
  // Unknown or ambiguous copies remain readable but cannot target another item.
  if (path === undefined || (origin && !liveSource))
    return content === null || content === "" ? null : <span>{content}</span>;
  return (
    <Text
      id={id}
      keepAccessible={keepAccessible}
      accessibleFallback={accessibleFallback}
    >
      {content}
    </Text>
  );
}

export function Text({
  id,
  children,
  keepAccessible = false,
  accessibleFallback,
}: {
  id: string;
  children?: ReactNode;
  keepAccessible?: boolean;
  accessibleFallback?: ReactNode;
}) {
  const style = useContext(TextStylesContext).get(id);
  const displayed = style?.text !== undefined ? style.text : children;
  const empty =
    displayed === null ||
    displayed === undefined ||
    (typeof displayed === "string" && !displayed.trim());
  const accessible = empty ? (accessibleFallback ?? children) : displayed;
  if (style?.hidden)
    return keepAccessible ? (
      <span className="sr-only">{accessible}</span>
    ) : null;
  if (empty)
    return keepAccessible && accessible ? (
      <span className="sr-only">{accessible}</span>
    ) : null;
  return (
    <span
      className="portfolio-text"
      data-text-id={id}
      style={
        style?.scale && style.scale !== 100
          ? { fontSize: `${style.scale / 100}em` }
          : undefined
      }
    >
      {displayed}
    </span>
  );
}

export function useCopy() {
  const data = useContext(TypographyContext);
  return (name: CopyKey, values: Record<string, string | number> = {}) =>
    interpolate(data?.copy?.[name] ?? copyDefaults[name], {
      name: data?.profile.name ?? "Kevin Yi",
      ...values,
    });
}

export function UiText({
  name,
  values,
  keepAccessible = false,
}: {
  name: CopyKey;
  values?: Record<string, string | number>;
  keepAccessible?: boolean;
}) {
  const copy = useCopy();
  const data = useContext(TypographyContext);
  const value = copy(name, values);
  const accessibleFallback = interpolate(copyDefaults[name], {
    name: data?.profile.name.trim() || "Portfolio",
    ...values,
  });
  return (
    <Text
      id={textId("copy", name)}
      keepAccessible={keepAccessible}
      accessibleFallback={accessibleFallback}
    >
      {value ||
        (keepAccessible ? (
          <span className="sr-only">{accessibleFallback}</span>
        ) : null)}
    </Text>
  );
}

export function updateTextStyle(
  data: PortfolioData,
  id: string,
  patch: Partial<Omit<TextStyle, "id">>,
): PortfolioData {
  data = normalizeTextStyleIds(data);
  const existing = data.textStyles?.find((entry) => entry.id === id);
  const next = { ...existing, id, ...patch };
  const entries = data.textStyles ?? [];
  return {
    ...data,
    textStyles: (existing
      ? entries.map((entry) => (entry.id === id ? next : entry))
      : [...entries, next]
    ).filter(
      (entry) =>
        entry.hidden ||
        entry.text !== undefined ||
        (entry.scale !== undefined && entry.scale !== 100),
    ),
  };
}

/** Primitive list entries have index-based text keys; carry their styles with a move. */
export function reorderTextStyles(
  data: PortfolioData,
  path: (string | number)[],
  from: number,
  to: number,
) {
  let list: unknown = data;
  for (const part of path)
    list =
      list && typeof list === "object"
        ? (list as Record<string | number, unknown>)[part]
        : undefined;
  if (
    Array.isArray(list) &&
    list[from] &&
    typeof list[from] === "object" &&
    "id" in list[from]
  )
    return data.textStyles;
  const prefix = `${textIdForPath(data, path)}--`;
  return data.textStyles?.map((entry) => {
    if (!entry.id.startsWith(prefix)) return entry;
    const suffix = entry.id.slice(prefix.length);
    const match = /^(\d+)(--.*)?$/.exec(suffix);
    if (!match) return entry;
    const current = Number(match[1]);
    const next =
      current === from
        ? to
        : from < to && current > from && current <= to
          ? current - 1
          : from > to && current >= to && current < from
            ? current + 1
            : current;
    return current === next
      ? entry
      : { ...entry, id: `${prefix}${next}${match[2] ?? ""}` };
  });
}

export function removeTextStyles(
  data: PortfolioData,
  path: (string | number)[],
  index: number,
) {
  let list: unknown = data;
  for (const part of path)
    list =
      list && typeof list === "object"
        ? (list as Record<string | number, unknown>)[part]
        : undefined;
  if (
    Array.isArray(list) &&
    list[index] &&
    typeof list[index] === "object" &&
    "id" in list[index]
  ) {
    const itemPrefix = `${textIdForPath(data, [...path, index])}--`;
    return data.textStyles?.filter((entry) => !entry.id.startsWith(itemPrefix));
  }
  const prefix = `${textIdForPath(data, path)}--`;
  return data.textStyles?.flatMap((entry) => {
    if (!entry.id.startsWith(prefix)) return [entry];
    const match = /^(\d+)(--.*)?$/.exec(entry.id.slice(prefix.length));
    if (!match) return [entry];
    const current = Number(match[1]);
    if (current === index) return [];
    return [
      {
        ...entry,
        id: `${prefix}${current > index ? current - 1 : current}${match[2] ?? ""}`,
      },
    ];
  });
}
