import { useEffect, useMemo, useRef, useState } from "react";
import {
  ArrowDown,
  ArrowUp,
  Check,
  Download,
  Eye,
  ExternalLink,
  FileUp,
  ImagePlus,
  GripVertical,
  Pencil,
  Plus,
  Save,
  Trash2,
  Undo2,
  X,
} from "lucide-react";
import type { PortfolioData } from "../types";
import { MediaImage } from "../components/MediaImage";
import { serializePortfolio } from "../hooks/portfolioState";
import { replaceResumeReference, resolveResume } from "../resume";
import { normalizeTextStyleIds } from "../text/textIds";
import {
  customSectionAnchor,
  withDefaultCustomSections,
} from "../content/custom-sections";
import { resolveSectionOrder } from "../content/section-order";
import {
  assetExtensions,
  blockSchema,
  contextualField,
  createValue,
  fieldValueError,
  portfolioSchema,
  relevantObjectField,
  titleCase,
  validatePortfolio,
} from "./schema";
import type { AssetKind, Field } from "./schema";
import { LocalPortfolioStorage, type PortfolioStorage } from "./storage";
import { usePointerReorder } from "./usePointerReorder";
import { SectionOrderEditor } from "./SectionOrderEditor";
import {
  EditorTextProvider,
  TextStyleControls,
  TextRecovery,
  useEditorContent,
} from "./TextStyleControls";
import {
  removeTextStyles,
  reorderTextStyles,
  UiText,
} from "../text/Typography";
import { PUBLIC_SITE_URL, LOCAL_PREVIEW_URL } from "../public-config";
import { FILE_LIMIT } from "../assets/validation";
import "./editor.css";

type Json =
  | string
  | number
  | boolean
  | undefined
  | Json[]
  | { [key: string]: Json };
type Path = (string | number)[];
type ArrayChange = { from: number; to: number } | { remove: number };
interface EditorProps {
  data: PortfolioData;
  savedData?: PortfolioData;
  onChange: (data: PortfolioData) => void;
  onSaved?: (data: PortfolioData) => void;
  onExit: () => void;
  onPreview: () => void;
  onInlineEdit?: () => void;
  section?: string;
  storage?: PortfolioStorage;
}
const sections = [
  ...Object.entries(portfolioSchema.fields!).filter(
    ([key]) =>
      !["schemaVersion", "textStyles", "textStyleVersion"].includes(key),
  ),
  ["textRecovery", { kind: "object", label: "Text recovery" } as Field] as [
    string,
    Field,
  ],
];
const sectionAliases: Record<string, string> = {
  summary: "profile",
  "work-history": "work",
  "university-projects": "projects",
  coursework: "semesters",
  "fun-facts": "afrotc",
  contact: "contact",
};
const ACCEPT =
  ".png,.jpg,.jpeg,.webp,.gif,.pdf,.mp3,.wav,.ogg,.m4a,.mp4,.webm,.pptx,.glb,.gltf,.vtt";

function setAt(root: Json, path: Path, value: Json): Json {
  if (!path.length) return value;
  const [head, ...tail] = path;
  if (Array.isArray(root))
    return root.map((entry, index) =>
      index === head ? setAt(entry, tail, value) : entry,
    );
  const current = (root ?? {}) as Record<string, Json>;
  const copy = { ...current, [head]: setAt(current[head], tail, value) };
  if (value === undefined && !tail.length) delete copy[head];
  return copy;
}

/** Follow the original entry IDs if saved content moves while a file uploads. */
function currentUploadPath(
  original: PortfolioData,
  current: PortfolioData,
  path: Path,
): Path {
  let before = original as unknown as Json;
  let after = current as unknown as Json;
  const resolved: Path = [];
  const changed = () =>
    new Error(
      "The upload target changed or was removed. Choose the file again in its current field.",
    );
  for (const part of path) {
    if (
      !before ||
      typeof before !== "object" ||
      !after ||
      typeof after !== "object"
    )
      throw changed();
    if (
      !Array.isArray(before) &&
      typeof before.id === "string" &&
      (Array.isArray(after) || after.id !== before.id)
    )
      throw changed();
    if (typeof part === "number") {
      if (!Array.isArray(before) || !Array.isArray(after)) throw changed();
      const entry = before[part];
      const id =
        entry && typeof entry === "object" && !Array.isArray(entry)
          ? entry.id
          : undefined;
      const index =
        typeof id === "string"
          ? after.findIndex(
              (candidate) =>
                candidate &&
                typeof candidate === "object" &&
                !Array.isArray(candidate) &&
                candidate.id === id,
            )
          : part;
      if (index < 0 || (id === undefined && after[index] !== entry))
        throw changed();
      resolved.push(index);
      before = entry;
      after = after[index];
    } else {
      if (Array.isArray(before) || Array.isArray(after)) throw changed();
      resolved.push(part);
      before = before[part];
      after = after[part];
    }
  }
  return resolved;
}
function titleFor(value: Json, index: number) {
  if (value && typeof value === "object" && !Array.isArray(value))
    return String(
      value.title ||
        value.name ||
        value.organization ||
        value.label ||
        value.caption ||
        value.code ||
        `Entry ${index + 1}`,
    );
  return `Entry ${index + 1}`;
}

interface FormProps {
  schema: Field;
  value: Json;
  path: Path;
  label: string;
  change: (path: Path, value: Json, arrayChange?: ArrayChange) => void;
  upload: (
    file: File,
    path: Path,
    kind?: AssetKind,
    svg?: boolean,
  ) => Promise<void>;
  filterText?: string;
  focusedField?: string;
}
function ArrayField({ schema, value, path, label, change, upload }: FormProps) {
  const entries = (value ?? []) as Json[];
  const [announcement, setAnnouncement] = useState("");
  const keys = entries.map((entry, index) =>
    typeof entry === "object" && entry && !Array.isArray(entry)
      ? String(entry.id ?? index)
      : String(index),
  );
  const move = (
    from: number,
    to: number,
    focus: "up" | "down" | "handle" = "handle",
  ) => {
    if (from === to || to < 0 || to >= entries.length) return;
    const reordered = [...entries];
    const [entry] = reordered.splice(from, 1);
    reordered.splice(to, 0, entry);
    change(path, reordered, { from, to });
    setAnnouncement(
      "Moved " +
        titleFor(entry, from) +
        " to position " +
        (to + 1) +
        " of " +
        entries.length +
        ".",
    );
    requestAnimationFrame(() => {
      const row = Array.from(sortable.listRef.current?.children ?? []).filter(
        (element) =>
          (element as HTMLElement).dataset.sortableOwner === sortable.listId,
      )[to];
      const desired = row?.querySelector<HTMLButtonElement>(
        '[data-sortable-action="' + focus + '"]',
      );
      const target =
        desired && !desired.disabled
          ? desired
          : row?.querySelector<HTMLButtonElement>(".editor-drag-handle");
      target?.focus({ preventScroll: true });
    });
  };
  const sortable = usePointerReorder({
    keys,
    labels: entries.map(titleFor),
    onMove: move,
    announce: setAnnouncement,
  });
  return (
    <div className="editor-array">
      <div className="editor-group-heading">
        <h3>{label}</h3>
        <span>
          {entries.length} {entries.length === 1 ? "entry" : "entries"}
        </span>
      </div>
      {entries.length === 0 && (
        <p className="editor-empty">No entries yet. Add one below.</p>
      )}
      {entries.length > 1 && (
        <p className="editor-reorder-hint">
          Drag a handle to reorder. Expand an entry for Move up and Move down
          controls.
        </p>
      )}
      <div
        ref={sortable.listRef}
        className="editor-sortable-items"
        role="list"
        aria-label={label + " order"}
        data-sortable-list={sortable.listId}
        data-sortable-path={path.join(".")}
      >
        {entries.map((entry, index) => (
          <div
            key={keys[index]}
            role="listitem"
            data-sortable-owner={sortable.listId}
            data-sortable-index={index}
            data-sortable-key={keys[index]}
            className={
              "editor-sortable-row" +
              (sortable.drag?.from === index ? " is-dragging" : "") +
              (sortable.drag?.insertion === index ? " is-drop-before" : "")
            }
          >
            <button
              type="button"
              className="editor-drag-handle"
              data-sortable-action="handle"
              aria-label={"Drag to reorder " + titleFor(entry, index)}
              title="Drag to reorder. Move up and Move down are available when expanded."
              disabled={entries.length < 2}
              {...sortable.handleProps(index)}
            >
              <GripVertical size={18} aria-hidden="true" />
            </button>
            <details
              className="editor-entry"
              open={schema.item!.kind !== "object" ? true : undefined}
            >
              <summary>
                <span className="editor-entry-number">
                  {String(index + 1).padStart(2, "0")}
                </span>
                <span>{titleFor(entry, index)}</span>
                {entry &&
                  typeof entry === "object" &&
                  !Array.isArray(entry) &&
                  entry.hidden && <small>Hidden</small>}
              </summary>
              <div className="editor-entry-body">
                <div className="editor-entry-actions">
                  <button
                    type="button"
                    disabled={!index}
                    onClick={() => move(index, index - 1, "up")}
                    data-sortable-action="up"
                    aria-label={`Move ${titleFor(entry, index)} up`}
                  >
                    <ArrowUp size={14} /> Move up
                  </button>
                  <button
                    type="button"
                    disabled={index === entries.length - 1}
                    onClick={() => move(index, index + 1, "down")}
                    data-sortable-action="down"
                    aria-label={`Move ${titleFor(entry, index)} down`}
                  >
                    <ArrowDown size={14} /> Move down
                  </button>
                  <button
                    type="button"
                    className="editor-danger"
                    onClick={() =>
                      change(
                        path,
                        entries.filter((_, at) => at !== index),
                        { remove: index },
                      )
                    }
                    aria-label={`Remove ${titleFor(entry, index)}`}
                  >
                    <Trash2 size={14} /> Remove
                  </button>
                </div>
                <FormField
                  schema={schema.item!}
                  value={entry}
                  path={[...path, index]}
                  label={schema.item!.label ?? "Entry"}
                  change={change}
                  upload={upload}
                />
              </div>
            </details>
          </div>
        ))}
        <div
          className={
            "editor-sortable-tail" +
            (sortable.drag?.insertion === entries.length
              ? " is-drop-before"
              : "")
          }
          aria-hidden="true"
        />
      </div>
      <span className="editor-sr-only" aria-live="polite" aria-atomic="true">
        {announcement}
      </span>
      {sortable.drag && (
        <div
          className="editor-drag-preview"
          aria-hidden="true"
          style={{
            left: Math.max(8, Math.min(sortable.drag.x + 16, innerWidth - 260)),
            top: Math.min(sortable.drag.y + 18, innerHeight - 58),
          }}
        >
          <GripVertical size={15} />
          {sortable.drag.label}
        </div>
      )}
      <button
        type="button"
        className="editor-add"
        onClick={() => {
          change(path, [...entries, createValue(schema.item!) as Json]);
          requestAnimationFrame(() => {
            const field = document.getElementById(
              `editor-${[...path, entries.length, "id"].join("-")}`,
            );
            const entry = field?.closest("details");
            if (entry) entry.open = true;
            const input = entry?.querySelector<HTMLInputElement>(
              'input:not([readonly]):not([type="checkbox"]), textarea',
            );
            input?.focus({ preventScroll: true });
            entry?.scrollIntoView({ block: "nearest", behavior: "instant" });
          });
        }}
      >
        <Plus size={15} /> Add{" "}
        {label.toLowerCase().replace(/ies$/, "y").replace(/s$/, "")}
      </button>
    </div>
  );
}

function FormField({
  schema,
  value,
  path,
  label,
  change,
  upload,
  filterText,
  focusedField,
}: FormProps) {
  const [format, setFormat] = useState<{ source: Json; svg: boolean }>();
  const contentData = useEditorContent();
  const id = `editor-${path.join("-")}`;
  const key = String(path.at(-1));
  const dynamicChoices =
    schema.dynamicOptions === "work"
      ? (contentData?.work ?? []).map((work) => ({
          value: work.id,
          label: `${work.organization} · ${work.role}`,
        }))
      : schema.dynamicOptions === "course"
        ? (contentData?.semesters ?? []).flatMap((semester) =>
            semester.courses.map((course) => ({
              value: `${semester.id}::${course.id}`,
              label: `${semester.label} · ${course.code} · ${course.title}`,
            })),
          )
        : undefined;
  if (schema.kind === "array")
    return (
      <ArrayField
        schema={schema}
        value={value}
        path={path}
        label={label}
        change={change}
        upload={upload}
      />
    );
  if (schema.kind === "object") {
    const inlineFlags =
      schema.optional &&
      Object.keys(schema.fields!).length > 0 &&
      Object.values(schema.fields!).every((field) => field.kind === "boolean");
    if (value === undefined && schema.optional && !inlineFlags)
      return (
        <div className="editor-optional">
          <span>{label}</span>
          <button
            type="button"
            onClick={() => change(path, createValue(schema) as Json)}
          >
            <Plus size={14} /> Add {label.toLowerCase()}
          </button>
        </div>
      );
    const current = (value ?? {}) as Record<string, Json>;
    const content = (
      <>
        {schema.fields === blockSchema.fields && (
          <p className="editor-help">
            Fields follow the selected block type. Switching types keeps earlier
            values available if you switch back.
          </p>
        )}
        <div className="editor-fields">
          {Object.keys(schema.fields!)
            .filter(
              (fieldKey) =>
                relevantObjectField(schema, fieldKey, current) &&
                (!filterText ||
                  fieldKey === focusedField ||
                  [
                    fieldKey,
                    schema.fields![fieldKey].label,
                    current[fieldKey] ?? schema.fields![fieldKey].default,
                  ]
                    .join(" ")
                    .toLocaleLowerCase()
                    .includes(filterText.toLocaleLowerCase().trim())),
            )
            .map((fieldKey) => {
              const field = contextualField(schema, fieldKey, current);
              return (
                <FormField
                  key={fieldKey}
                  schema={field}
                  value={current[fieldKey]}
                  path={[...path, fieldKey]}
                  label={field.label ?? titleCase(fieldKey)}
                  change={
                    inlineFlags && value === undefined
                      ? (fieldPath, next) => {
                          const defaults = createValue(schema) as Record<
                            string,
                            Json
                          >;
                          change(path, {
                            ...defaults,
                            [String(fieldPath.at(-1))]: next,
                          });
                        }
                      : change
                  }
                  upload={upload}
                />
              );
            })}
        </div>
      </>
    );
    if (path.length <= 1 || typeof path.at(-1) === "number") return content;
    if (inlineFlags)
      return (
        <div className="editor-flag-group">
          <h3>{label}</h3>
          {content}
        </div>
      );
    return (
      <details className="editor-object">
        <summary>{label}</summary>
        <div className="editor-object-content">
          {schema.optional && (
            <button
              type="button"
              className="editor-danger editor-remove-optional"
              onClick={() => change(path, undefined)}
            >
              <Trash2 size={14} /> Remove {label.toLowerCase()}
            </button>
          )}
          {content}
        </div>
      </details>
    );
  }
  if (schema.kind === "boolean")
    return (
      <label className="editor-checkbox" htmlFor={id}>
        <input
          id={id}
          type="checkbox"
          checked={Boolean(value ?? schema.default)}
          onChange={(event) => change(path, event.target.checked)}
        />
        <span>{label}</span>
      </label>
    );
  const imagePreview =
    schema.asset &&
    typeof value === "string" &&
    /\.(png|jpe?g|webp|gif|svg)$/i.test(value);
  const fieldError = fieldValueError(schema, value);
  const supportsSvg =
    !schema.assetKind || assetExtensions[schema.assetKind].includes(".svg");
  const svg =
    supportsSvg &&
    (format && format.source === value
      ? format.svg
      : /\.svg(?:[?#]|$)/i.test(String(value)));
  const accepted = svg
    ? ".svg"
    : schema.assetKind
      ? assetExtensions[schema.assetKind]
          .filter((extension) => extension !== ".svg")
          .join(",")
      : ACCEPT;
  const validationProps = {
    "aria-invalid": fieldError ? (true as const) : undefined,
    "aria-describedby": fieldError ? `${id}-error` : undefined,
  };
  return (
    <div
      className={`editor-field ${schema.multiline || schema.asset ? "editor-field-wide" : ""}`}
      data-editor-field={key}
    >
      <label htmlFor={schema.choicesStyle === "checkbox" ? undefined : id}>
        {label}
        {schema.optional && <span>Optional</span>}
      </label>
      {dynamicChoices ? (
        <select
          id={id}
          value={String(value ?? "")}
          onChange={(event) => change(path, event.target.value)}
        >
          <option value="">No association selected</option>
          {value &&
            !dynamicChoices.some((choice) => choice.value === value) && (
              <option value={String(value)}>
                Unavailable selection — choose a replacement
              </option>
            )}
          {dynamicChoices.map((choice) => (
            <option key={choice.value} value={choice.value}>
              {choice.label}
            </option>
          ))}
        </select>
      ) : schema.options && schema.choicesStyle === "checkbox" ? (
        <fieldset className="editor-choice-group" id={id}>
          <legend className="editor-sr-only">{label}</legend>
          {schema.options.filter(Boolean).map((option) => (
            <label key={option} className="editor-checkbox">
              <input
                type="checkbox"
                checked={value === option}
                onChange={(event) =>
                  change(path, event.target.checked ? option : "")
                }
                aria-label={`${label} ${option}`}
              />
              <span>{option}</span>
            </label>
          ))}
          <button
            type="button"
            onClick={() => change(path, "")}
            disabled={!value}
          >
            Clear grade
          </button>
        </fieldset>
      ) : schema.options ? (
        <select
          id={id}
          value={String(value ?? schema.default ?? "")}
          onChange={(event) => change(path, event.target.value)}
        >
          {schema.options.map((option) => (
            <option key={option}>{option}</option>
          ))}
        </select>
      ) : schema.multiline ? (
        <textarea
          id={id}
          rows={4}
          value={String(value ?? schema.default ?? "")}
          onChange={(event) => change(path, event.target.value)}
        />
      ) : (
        <input
          id={id}
          {...validationProps}
          type={
            schema.kind === "number" ? "number" : schema.url ? "url" : "text"
          }
          value={String(value ?? schema.default ?? "")}
          readOnly={key === "id"}
          min={schema.kind === "number" ? (schema.min ?? 0) : undefined}
          max={schema.kind === "number" ? (schema.max ?? 9999) : undefined}
          step={schema.kind === "number" ? schema.step : undefined}
          onChange={(event) =>
            change(
              path,
              schema.kind === "number"
                ? Number(event.target.value)
                : event.target.value,
            )
          }
          placeholder={
            schema.asset
              ? "assets/category/filename or https://…"
              : schema.url
                ? "https://…"
                : undefined
          }
        />
      )}
      <TextStyleControls path={path} field={schema} label={label} />
      {fieldError && (
        <small className="editor-field-error" id={`${id}-error`}>
          {fieldError}
        </small>
      )}
      {schema.hint && <small>{schema.hint}</small>}
      {key === "id" && (
        <small>
          Created automatically; stays unchanged when you rearrange this entry.
        </small>
      )}
      {key === "position" && (
        <small>
          Use CSS object-position, for example 50% 35% to move the crop upward.
        </small>
      )}
      {schema.asset && supportsSvg && (
        <label className="editor-checkbox">
          <input
            type="checkbox"
            checked={svg}
            aria-label={"Use SVG for " + label}
            onChange={(event) =>
              setFormat({ source: value, svg: event.target.checked })
            }
          />
          <span>Use SVG for replacement</span>
        </label>
      )}
      {schema.asset && (
        <div className="editor-asset">
          <label className="editor-upload">
            <ImagePlus size={15} /> Upload replacement
            <input
              type="file"
              accept={accepted}
              aria-label={`Upload ${label.toLowerCase()}`}
              onChange={(event) => {
                const file = event.target.files?.[0];
                if (file) void upload(file, path, schema.assetKind, svg);
                event.target.value = "";
              }}
            />
          </label>
          <small>
            {svg ? "Static SVG · Up to 2 MB" : "Up to 20 MB · "}
            {svg
              ? null
              : schema.assetKind
                ? accepted
                    .replaceAll(".", "")
                    .replaceAll(",", ", ")
                    .toUpperCase()
                : "images, documents, audio, video, or models"}
          </small>
          {imagePreview && !fieldError && (
            <MediaImage
              src={
                String(value).startsWith("assets/")
                  ? `${import.meta.env.BASE_URL}${value}`
                  : String(value)
              }
              alt="Selected asset preview"
              loading="lazy"
            />
          )}
        </div>
      )}
    </div>
  );
}

export default function Editor({
  data,
  savedData,
  onChange,
  onSaved,
  onExit,
  onPreview,
  onInlineEdit,
  section,
  storage,
}: EditorProps) {
  const [active, setActive] = useState(
    sectionAliases[section ?? ""] ?? section ?? "profile",
  );
  const [ready, setReady] = useState(false);
  const store = useMemo(
    () => storage ?? new LocalPortfolioStorage(),
    [storage],
  );
  const hosted = store.kind === "hosted";
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState(
    hosted
      ? "Connecting to your portfolio…"
      : "Connecting to the local content files…",
  );
  const [error, setError] = useState(false);
  const [baseline, setBaseline] = useState(() =>
    normalizeTextStyleIds(withDefaultCustomSections(data)),
  );
  const [confirmDiscard, setConfirmDiscard] = useState(false);
  const [copySearch, setCopySearch] = useState("");
  const [focusedCopyField, setFocusedCopyField] = useState<string>();
  const importInput = useRef<HTMLInputElement>(null);
  const editorRef = useRef<HTMLDivElement>(null);
  const toolbarRef = useRef<HTMLDivElement>(null);
  const mounted = useRef(false);
  const applyUpload = useRef<
    (original: PortfolioData, path: Path, src: string) => void
  >(() => {});
  const dirty =
    serializePortfolio(normalizeTextStyleIds(data)) !==
    serializePortfolio(baseline);
  const selected =
    active === "textRecovery"
      ? ({ kind: "object", label: "Text recovery" } as Field)
      : (portfolioSchema.fields![active] ?? portfolioSchema.fields!.profile);
  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
    };
  }, []);
  useEffect(() => {
    if (savedData)
      setBaseline(normalizeTextStyleIds(withDefaultCustomSections(savedData)));
  }, [savedData]);
  useEffect(() => {
    const toolbar = toolbarRef.current;
    if (!toolbar) return;
    const observer = new ResizeObserver(() =>
      editorRef.current?.style.setProperty(
        "--editor-toolbar-height",
        `${toolbar.getBoundingClientRect().height}px`,
      ),
    );
    observer.observe(toolbar);
    return () => observer.disconnect();
  }, []);
  useEffect(() => {
    let alive = true;
    setReady(false);
    setMessage(
      hosted
        ? "Connecting to your portfolio…"
        : "Connecting to the local content files…",
    );
    store
      .open()
      .then((saved) => {
        saved = normalizeTextStyleIds(withDefaultCustomSections(saved));
        if (alive) {
          setReady(true);
          if (!onSaved || savedData === undefined) setBaseline(saved);
          onSaved?.(structuredClone(saved));
          setMessage(
            hosted
              ? "Editing is ready. Save changes when your draft is ready."
              : "Local editing is ready. Save changes when your draft is ready.",
          );
        }
      })
      .catch((reason) => {
        if (alive) {
          setError(true);
          setMessage(String(reason.message));
        }
      });
    return () => {
      alive = false;
    };
  }, [store]);
  useEffect(() => {
    const warn = (event: BeforeUnloadEvent) => {
      if (dirty) {
        event.preventDefault();
        event.returnValue = "";
      }
    };
    window.addEventListener("beforeunload", warn);
    return () => window.removeEventListener("beforeunload", warn);
  }, [dirty]);
  async function perform(action: () => Promise<void>) {
    setBusy(true);
    setError(false);
    setConfirmDiscard(false);
    try {
      await action();
    } catch (reason) {
      if (!mounted.current) return;
      const message =
        reason instanceof Error
          ? reason.message
          : "The change could not be completed.";
      setError(true);
      setMessage(message);
      const fieldPath = /^Portfolio\.([^:]+):/.exec(message)?.[1];
      if (fieldPath) {
        const keys = fieldPath
          .replace(/\[(\d+)\]/g, (_, index) => `.${Number(index) - 1}`)
          .split(".");
        setActive(keys[0]);
        requestAnimationFrame(() => {
          if (!mounted.current) return;
          const input = document.getElementById(`editor-${keys.join("-")}`);
          let parent = input?.parentElement;
          while (parent && !parent.classList.contains("portfolio-editor")) {
            if (parent instanceof HTMLDetailsElement) parent.open = true;
            parent = parent.parentElement;
          }
          input?.focus({ preventScroll: true });
          input?.scrollIntoView({ block: "center", behavior: "instant" });
        });
      }
    } finally {
      if (mounted.current) setBusy(false);
    }
  }
  const changeData = (next: PortfolioData) => {
    onChange(next);
    setConfirmDiscard(false);
    setMessage("Unsaved changes. Preview them, then save when ready.");
    setError(false);
  };
  const change = (
    path: Path,
    value: Json,
    arrayChange?: ArrayChange,
    uploaded = false,
  ) => {
    let next = setAt(
      data as unknown as Json,
      path,
      value,
    ) as unknown as PortfolioData;
    if (arrayChange)
      next = {
        ...next,
        textStyles:
          "remove" in arrayChange
            ? removeTextStyles(data, path, arrayChange.remove)
            : reorderTextStyles(data, path, arrayChange.from, arrayChange.to),
      };
    if (
      path.length === 1 &&
      path[0] === "customSections" &&
      arrayChange &&
      "from" in arrayChange
    ) {
      const customOrder = (next.customSections ?? []).map(customSectionAnchor);
      let customIndex = 0;
      next = {
        ...next,
        sectionOrder: resolveSectionOrder(data).map((id) =>
          id.startsWith("custom-section-")
            ? (customOrder[customIndex++] ?? id)
            : id,
        ),
      };
    }
    if (path.join(".") === "profile.resume.src" && typeof value === "string") {
      next = {
        ...next,
        profile: replaceResumeReference(next.profile, "src", value),
      };
    }
    if (
      path.join(".") === "profile.resumePreview" &&
      typeof value === "string"
    ) {
      next = {
        ...next,
        profile: replaceResumeReference(data.profile, "preview", value),
      };
    }
    if (
      path.join(".") === "profile.resume.sample" &&
      typeof value === "boolean"
    )
      next = {
        ...next,
        profile: {
          ...next.profile,
          resume: { ...resolveResume(data.profile).resource, sample: value },
        },
      };
    if (uploaded) {
      // Clear only the uploaded media's own marker, never an enclosing project or section.
      const markers: Record<string, string> = {
        src: "sample",
        audio: "sample",
        video: "sample",
        cover: "coverSample",
        logo: "logoSample",
        thumbnail: "thumbnailSample",
        universityLogo: "universityLogoSample",
      };
      const marker = markers[String(path.at(-1))];
      if (marker)
        next = setAt(
          next as unknown as Json,
          [...path.slice(0, -1), marker],
          false,
        ) as unknown as PortfolioData;
    }
    if (path.at(-1) === "grade" && path[0] === "semesters" && value)
      next = setAt(
        next as unknown as Json,
        [...path.slice(0, -1), "hideGrade"],
        false,
      ) as unknown as PortfolioData;
    changeData(next);
  };
  applyUpload.current = (original, path, src) =>
    change(currentUploadPath(original, data, path), src, undefined, true);
  const upload = async (
    file: File,
    path: Path,
    kind?: AssetKind,
    svg = false,
  ) =>
    perform(async () => {
      if (file.size > FILE_LIMIT)
        throw new Error("Choose a file no larger than 20 MB.");
      const extensions = svg
        ? [".svg"]
        : kind
          ? assetExtensions[kind].filter((ext) => ext !== ".svg")
          : ACCEPT.split(",");
      if (
        !extensions.includes(
          file.name.slice(file.name.lastIndexOf(".")).toLowerCase(),
        )
      )
        throw new Error("Supported uploads: " + extensions.join(", ") + ".");
      const src = await store.upload(file);
      if (!mounted.current) return;
      applyUpload.current(data, path, src);
      setMessage(
        hosted
          ? "File uploaded. Save changes to keep the new reference."
          : "File uploaded locally. Save changes to keep the new reference.",
      );
    });
  const save = () =>
    perform(async () => {
      validatePortfolio(data);
      await store.save(data);
      // A completed save still advances the parent's disk baseline after close.
      onSaved?.(structuredClone(data));
      if (!mounted.current) return;
      if (!onSaved || savedData === undefined)
        setBaseline(structuredClone(data));
      setMessage(
        hosted
          ? "Portfolio changes saved."
          : "Saved to src/content/portfolio.json. Your changes will survive a server restart.",
      );
    });
  const exportData = () =>
    perform(async () => {
      validatePortfolio(data);
      setMessage(
        hosted
          ? "Collecting portfolio data and assets…"
          : "Collecting portfolio data and local assets…",
      );
      const bundle = await store.exportData(data);
      const href = URL.createObjectURL(
        new Blob([JSON.stringify(bundle)], { type: "application/json" }),
      );
      const link = document.createElement("a");
      link.href = href;
      link.download = `kevin-yi-portfolio-${new Date().toISOString().slice(0, 10)}.json`;
      link.click();
      window.setTimeout(() => URL.revokeObjectURL(href), 1000);
      setMessage(
        hosted
          ? "Exported your current content and associated assets."
          : "Exported your current content and associated local assets.",
      );
    });
  const importData = (file: File) =>
    perform(async () => {
      if (file.size > 90 * 1024 * 1024)
        throw new Error("Choose an archive smaller than 90 MB.");
      const bundle = JSON.parse(await file.text());
      if (!mounted.current) return;
      const imported = await store.importData(bundle);
      // Closing the editor abandons this draft update, not any staged assets.
      if (!mounted.current) return;
      onChange(normalizeTextStyleIds(withDefaultCustomSections(imported)));
      setMessage(
        "Imported into your draft. Preview and save changes to apply it.",
      );
    });
  return (
    <EditorTextProvider data={data} onChange={changeData}>
      <div className="portfolio-editor" ref={editorRef}>
        <div className="editor-intro">
          <span className="editor-status-dot" />
          <strong>{hosted ? "Developer Mode" : "Local Developer Mode"}</strong>
          <span>
            {hosted
              ? "Signed-in editing · save changes to your portfolio"
              : "Repository files · no online account required"}
          </span>
        </div>
        <div
          className="editor-toolbar"
          aria-label="Content editing actions"
          ref={toolbarRef}
        >
          <button
            type="button"
            className="editor-primary"
            onClick={() => void save()}
            disabled={busy || !ready}
          >
            <Save size={15} /> Save changes
          </button>
          <button
            type="button"
            onClick={() => setConfirmDiscard(true)}
            disabled={busy || !dirty}
          >
            <Undo2 size={15} /> Discard changes
          </button>
          <button type="button" onClick={onPreview} disabled={busy}>
            <Eye size={15} /> Preview public view
          </button>
          {onInlineEdit && (
            <button type="button" onClick={onInlineEdit} disabled={busy}>
              <Pencil size={15} /> Edit text on page
            </button>
          )}
          <button
            type="button"
            onClick={() => void exportData()}
            disabled={busy || !ready}
          >
            <Download size={15} /> Export portfolio data
          </button>
          <button
            type="button"
            onClick={() => importInput.current?.click()}
            disabled={busy || !ready}
          >
            <FileUp size={15} /> Import portfolio data
          </button>
          <button type="button" onClick={onExit} disabled={busy}>
            <X size={15} /> Exit Developer Mode
          </button>
          {hosted && (
            <>
              {PUBLIC_SITE_URL && (
                <a
                  className="editor-toolbar-link"
                  href={PUBLIC_SITE_URL}
                  target="_blank"
                  rel="noopener noreferrer"
                >
                  <ExternalLink size={15} aria-hidden="true" />
                  <UiText name="publicWebsite" keepAccessible />
                </a>
              )}
              {LOCAL_PREVIEW_URL && (
                <a
                  className="editor-toolbar-link"
                  href={LOCAL_PREVIEW_URL}
                  target="_blank"
                  rel="noopener noreferrer"
                >
                  <ExternalLink size={15} aria-hidden="true" />
                  <UiText name="localPreview" keepAccessible />
                </a>
              )}
            </>
          )}
          <input
            ref={importInput}
            type="file"
            accept=".json,application/json"
            hidden
            onChange={(event) => {
              const file = event.target.files?.[0];
              if (file) void importData(file);
              event.target.value = "";
            }}
          />
        </div>
        <div
          className={`editor-feedback ${error ? "editor-feedback-error" : ""}`}
          role={error ? "alert" : "status"}
          aria-live="polite"
        >
          {busy ? (
            "Working… "
          ) : !dirty && !error && ready ? (
            <Check size={14} />
          ) : null}
          {message}
        </div>
        {confirmDiscard && (
          <div className="editor-confirm">
            <span>
              Restore the last saved portfolio? Unsaved text and ordering will
              be discarded.
            </span>
            <button
              type="button"
              onClick={() => {
                onChange(structuredClone(baseline));
                setConfirmDiscard(false);
                setMessage("Restored the last saved content.");
                setError(false);
              }}
            >
              Discard unsaved changes
            </button>
            <button type="button" onClick={() => setConfirmDiscard(false)}>
              Keep editing
            </button>
          </div>
        )}
        <div className="editor-layout">
          <nav className="editor-tabs" aria-label="Editable sections">
            {sections.map(([key, schema]) => (
              <button
                type="button"
                key={key}
                aria-current={active === key ? "page" : undefined}
                onClick={() => setActive(key)}
              >
                {schema.label ?? titleCase(key)}
              </button>
            ))}
          </nav>
          <fieldset
            disabled={busy || !ready}
            className="editor-form"
            onFocusCapture={(event) => {
              if (active === "copy")
                setFocusedCopyField(
                  event.target.closest<HTMLElement>("[data-editor-field]")
                    ?.dataset.editorField,
                );
            }}
            onBlurCapture={(event) => {
              if (active === "copy")
                setFocusedCopyField(
                  event.relatedTarget instanceof Element
                    ? event.relatedTarget.closest<HTMLElement>(
                        "[data-editor-field]",
                      )?.dataset.editorField
                    : undefined,
                );
            }}
          >
            <legend>{selected.label ?? titleCase(active)}</legend>
            {active !== "sectionOrder" && (
              <p className="editor-help">
                Changes appear in your preview immediately. Expand an entry to
                edit its fields, move it, or remove it.
              </p>
            )}
            {active === "copy" && (
              <div className="editor-field editor-copy-search">
                <label htmlFor="editor-copy-search">Find website text</label>
                <input
                  id="editor-copy-search"
                  type="search"
                  value={copySearch}
                  onChange={(event) => {
                    setCopySearch(event.target.value);
                    setFocusedCopyField(undefined);
                  }}
                  placeholder="Search labels or text"
                />
              </div>
            )}
            {active === "sectionOrder" ? (
              <SectionOrderEditor
                data={data}
                onChange={(order) => change(["sectionOrder"], order)}
              />
            ) : active === "textRecovery" ? (
              <TextRecovery />
            ) : (
              <FormField
                schema={selected}
                value={(data as unknown as Record<string, Json>)[active]}
                path={[active]}
                label={selected.label ?? titleCase(active)}
                change={change}
                upload={upload}
                filterText={active === "copy" ? copySearch : undefined}
                focusedField={active === "copy" ? focusedCopyField : undefined}
              />
            )}
          </fieldset>
        </div>
      </div>
    </EditorTextProvider>
  );
}
