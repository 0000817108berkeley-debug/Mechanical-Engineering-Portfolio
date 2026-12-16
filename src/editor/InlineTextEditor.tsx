import { useEffect, useId, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { Pencil, Trash2, X } from "lucide-react";
import type { PortfolioData } from "../types";
import { textIdForPath, updateTextStyle } from "../text/Typography";
import {
  contextualField,
  portfolioSchema,
  titleCase,
  type Field,
} from "./schema";
import "./inline-text.css";

type Path = (string | number)[];
type Entry = { path: Path; field: Field; value: unknown };
type Anchor = {
  key: number;
  id: string;
  element: HTMLElement;
  host: HTMLElement;
  x: number;
  y: number;
  label: string;
};
type Selection = {
  id: string;
  label: string;
  initial: string;
  direct: boolean;
  element: HTMLElement;
};
type ClipBounds = Pick<DOMRect, "left" | "top" | "right" | "bottom">;

const intersects = (rect: ClipBounds, clip: ClipBounds) =>
  rect.right > clip.left &&
  rect.left < clip.right &&
  rect.bottom > clip.top &&
  rect.top < clip.bottom;

function nativeText(element: HTMLElement): string | undefined {
  if (
    element instanceof HTMLInputElement ||
    element instanceof HTMLTextAreaElement
  )
    return element.value ? "" : element.placeholder;
  if (element instanceof HTMLSelectElement)
    return element.selectedOptions[0]?.textContent ?? "";
  return undefined;
}

function indexText(data: PortfolioData) {
  const entries = new Map<string, Entry>();
  function visit(field: Field, value: unknown, path: Path) {
    if (path[0] === "textStyles") return;
    if (field.kind === "array") {
      if (Array.isArray(value))
        value.forEach((item, index) =>
          visit(field.item!, item, [...path, index]),
        );
    } else if (field.kind === "object") {
      const object =
        value && typeof value === "object"
          ? (value as Record<string, unknown>)
          : {};
      for (const key of Object.keys(field.fields!))
        visit(contextualField(field, key, object), object[key], [...path, key]);
    } else entries.set(textIdForPath(data, path), { path, field, value });
  }
  visit(portfolioSchema, data, []);
  return entries;
}

function setValue(root: unknown, path: Path, value: string): unknown {
  if (!path.length) return value;
  const [head, ...rest] = path;
  if (Array.isArray(root))
    return root.map((entry, index) =>
      index === head ? setValue(entry, rest, value) : entry,
    );
  const current = (root ?? {}) as Record<string, unknown>;
  return { ...current, [head]: setValue(current[head], rest, value) };
}

/** Pencils are portals, so links, buttons, and card controls never contain buttons. */
export default function InlineTextEditor({
  data,
  onChange,
}: {
  data: PortfolioData;
  onChange: (data: PortfolioData) => void;
}) {
  const entries = useMemo(() => indexText(data), [data]);
  const [anchors, setAnchors] = useState<Anchor[]>([]);
  const [selection, setSelection] = useState<Selection | null>(null);
  const keys = useRef(new WeakMap<HTMLElement, number>());
  const nextKey = useRef(0);
  useEffect(() => {
    let frame = 0;
    const scan = () => {
      frame = 0;
      const dialog = Array.from(
        document.querySelectorAll<HTMLDialogElement>(
          "dialog[open]:not([data-inline-editor-ui])",
        ),
      ).at(-1);
      const result: Anchor[] = [];
      const occupied: { host: HTMLElement; x: number; y: number }[] = [];
      // Many labels share the same scrolling ancestors. Measure each ancestor
      // once per scan rather than repeating style/layout reads for every pencil.
      const measured = new Map<
        HTMLElement,
        { bounds: DOMRect; style: CSSStyleDeclaration }
      >();
      const clips = new Map<HTMLElement, ClipBounds>();
      const measure = (element: HTMLElement) => {
        let value = measured.get(element);
        if (!value) {
          value = {
            bounds: element.getBoundingClientRect(),
            style: getComputedStyle(element),
          };
          measured.set(element, value);
        }
        return value;
      };
      const ancestorClip = (
        element: HTMLElement | null,
        host: HTMLElement,
        root: ClipBounds,
      ): ClipBounds => {
        if (!element || element === host) return root;
        const cached = clips.get(element);
        if (cached) return cached;
        const clip = { ...ancestorClip(element.parentElement, host, root) };
        const { bounds, style } = measure(element);
        const hardClip = /^(hidden|clip)$/;
        const scrollClip = /^(auto|scroll|overlay)$/;
        const scrolls =
          element.scrollWidth > element.clientWidth ||
          element.scrollHeight > element.clientHeight;
        // An auto-sized, non-scrolling label container must not pull its
        // portaled pencil back over the text simply because overflow is auto.
        if (
          hardClip.test(style.overflowX) ||
          (scrollClip.test(style.overflowX) && scrolls)
        ) {
          const left = bounds.left + element.clientLeft;
          clip.left = Math.max(clip.left, left);
          clip.right = Math.min(clip.right, left + element.clientWidth);
        }
        if (
          hardClip.test(style.overflowY) ||
          (scrollClip.test(style.overflowY) && scrolls)
        ) {
          const top = bounds.top + element.clientTop;
          clip.top = Math.max(clip.top, top);
          clip.bottom = Math.min(clip.bottom, top + element.clientHeight);
        }
        clips.set(element, clip);
        return clip;
      };
      for (const element of document.querySelectorAll<HTMLElement>(
        ".portfolio-text[data-text-id], [data-inline-text-target]",
      )) {
        if (
          element.closest(
            ".portfolio-editor, [data-inline-editor-ui], .sr-only, [hidden], [aria-hidden='true']",
          ) ||
          element.parentElement?.closest(".portfolio-text[data-text-id]")
        )
          continue;
        if (dialog && !dialog.contains(element)) continue;
        const { bounds, style } = measure(element);
        const nativeLabel = nativeText(element);
        if (nativeLabel === "") continue;
        if (
          !bounds.width ||
          !bounds.height ||
          style.visibility === "hidden" ||
          bounds.bottom < 0 ||
          bounds.top > innerHeight ||
          bounds.right < 0 ||
          bounds.left > innerWidth
        )
          continue;
        const host =
          element.closest<HTMLDialogElement>("dialog[open]") ?? document.body;
        const root =
          host === document.body
            ? { left: 0, top: 0, right: innerWidth, bottom: innerHeight }
            : measure(host).bounds;
        const clip = ancestorClip(element.parentElement, host, {
          left: Math.max(0, root.left),
          top: Math.max(0, root.top),
          right: Math.min(innerWidth, root.right),
          bottom: Math.min(innerHeight, root.bottom),
        });
        if (
          !intersects(bounds, clip) ||
          clip.right - clip.left < 24 ||
          clip.bottom - clip.top < 24
        )
          continue;
        const range = document.createRange();
        range.selectNodeContents(element);
        const rects = Array.from(range.getClientRects()).filter(
          (rect) => rect.width && rect.height,
        );
        const rect =
          nativeLabel === undefined
            ? rects.length
              ? rects.filter((rect) => intersects(rect, clip)).at(-1)
              : bounds
            : bounds;
        if (!rect) continue;
        const maxX = Math.max(clip.left, clip.right - 27);
        const maxY = Math.max(clip.top, clip.bottom - 27);
        const minX = Math.min(clip.left + 2, maxX);
        const minY = Math.min(clip.top + 2, maxY);
        let x = Math.min(Math.max(rect.right + 3, minX), maxX);
        let y = Math.min(Math.max(rect.top - 2, minY), maxY);
        const collides = (left: number, top: number) =>
          occupied.some(
            (other) =>
              other.host === host &&
              Math.abs(other.x - left) < 24 &&
              Math.abs(other.y - top) < 24,
          );
        while (collides(x, y) && y + 25 <= maxY) y += 25;
        // A genuinely clipped title may have no room beneath its last line.
        // Try nearby columns inside the same clip before moving above it.
        for (
          let offset = 25;
          collides(x, y) && offset <= maxX - minX;
          offset += 25
        ) {
          const candidate = [x + offset, x - offset].find(
            (left) => left >= minX && left <= maxX && !collides(left, y),
          );
          if (candidate !== undefined) x = candidate;
        }
        while (collides(x, y) && y - 25 >= minY) y -= 25;
        if (collides(x, y)) continue;
        occupied.push({ host, x, y });
        x -= root.left + (host === document.body ? 0 : host.clientLeft);
        y -= root.top + (host === document.body ? 0 : host.clientTop);
        let key = keys.current.get(element);
        if (key === undefined) {
          key = ++nextKey.current;
          keys.current.set(element, key);
        }
        result.push({
          key,
          id: element.dataset.textId ?? element.dataset.inlineTextTarget!,
          element,
          host,
          x,
          y,
          label:
            (nativeLabel ?? element.textContent ?? "Text")
              .trim()
              .slice(0, 80) || "Text",
        });
      }
      setAnchors(result);
    };
    const schedule = () => {
      if (!frame) frame = requestAnimationFrame(scan);
    };
    const observer = new MutationObserver((records) => {
      if (
        records.some(
          (record) =>
            !(
              record.target instanceof Element
                ? record.target
                : record.target.parentElement
            )?.closest("[data-inline-editor-ui]"),
        )
      )
        schedule();
    });
    observer.observe(document.body, {
      subtree: true,
      childList: true,
      characterData: true,
      attributes: true,
      attributeFilter: ["open", "class", "style", "data-text-id"],
    });
    const resize = new ResizeObserver(schedule);
    resize.observe(document.body);
    window.addEventListener("scroll", schedule, true);
    window.addEventListener("resize", schedule);
    document.addEventListener("change", schedule, true);
    document.addEventListener("input", schedule, true);
    document.fonts.ready.then(schedule);
    scan();
    return () => {
      observer.disconnect();
      resize.disconnect();
      window.removeEventListener("scroll", schedule, true);
      window.removeEventListener("resize", schedule);
      document.removeEventListener("change", schedule, true);
      document.removeEventListener("input", schedule, true);
      if (frame) cancelAnimationFrame(frame);
    };
  }, [data]);

  const open = (anchor: Anchor) => {
    const entry = entries.get(anchor.id);
    const direct =
      !!entry &&
      entry.field.kind === "string" &&
      !entry.field.options &&
      !entry.field.dynamicOptions &&
      !entry.field.asset &&
      !entry.field.url &&
      !["id", "position", "alt"].includes(String(entry.path.at(-1)));
    const override = data.textStyles?.find(
      (style) => style.id === anchor.id,
    )?.text;
    const displayed =
      nativeText(anchor.element) ?? anchor.element.textContent ?? "";
    setSelection({
      id: anchor.id,
      label:
        entry?.field.label ??
        titleCase(String(entry?.path.at(-1) ?? "Displayed text")),
      initial:
        override ??
        String(
          direct
            ? (entry!.value ?? entry!.field.default ?? displayed)
            : displayed,
        ),
      direct: direct && override === undefined,
      element: anchor.element,
    });
  };
  const close = () => {
    const previous = selection;
    setSelection(null);
    requestAnimationFrame(() => {
      const pencil = Array.from(
        document.querySelectorAll<HTMLButtonElement>("[data-inline-text-id]"),
      ).find((button) => button.dataset.inlineTextId === previous?.id);
      if (pencil) pencil.focus({ preventScroll: true });
      else
        previous?.element
          .closest<HTMLElement>("button, a, [tabindex]")
          ?.focus({ preventScroll: true });
    });
  };
  const groups = new Map<HTMLElement, Anchor[]>();
  for (const anchor of anchors)
    groups.set(anchor.host, [...(groups.get(anchor.host) ?? []), anchor]);
  return (
    <>
      {!selection &&
        Array.from(groups, ([host, items]) =>
          createPortal(
            <div
              className={
                "inline-text-layer" +
                (host === document.body ? " inline-text-layer--page" : "")
              }
              data-inline-editor-ui
            >
              {items.map((anchor) => (
                <button
                  key={anchor.key}
                  type="button"
                  className="inline-text-pencil"
                  style={{ left: anchor.x, top: anchor.y }}
                  data-inline-text-id={anchor.id}
                  aria-label={`Edit text: ${anchor.label}`}
                  title={`Edit ${anchor.label}`}
                  onPointerDown={(event) => event.stopPropagation()}
                  onClick={(event) => {
                    event.preventDefault();
                    event.stopPropagation();
                    open(anchor);
                  }}
                >
                  <Pencil size={13} aria-hidden="true" />
                </button>
              ))}
            </div>,
            host,
          ),
        )}
      {selection &&
        createPortal(
          <InlineTextDialog
            key={selection.id}
            selection={selection}
            data={data}
            onClose={close}
            onApply={(text, hidden, scale) => {
              const entry = entries.get(selection.id);
              let next =
                selection.direct && entry
                  ? (setValue(data, entry.path, text) as PortfolioData)
                  : data;
              next = updateTextStyle(next, selection.id, {
                hidden,
                scale,
                text: selection.direct && entry ? undefined : text,
              });
              onChange(next);
              close();
            }}
          />,
          document.body,
        )}
    </>
  );
}

function InlineTextDialog({
  selection,
  data,
  onClose,
  onApply,
}: {
  selection: Selection;
  data: PortfolioData;
  onClose: () => void;
  onApply: (text: string, hidden: boolean, scale: number) => void;
}) {
  const style = data.textStyles?.find((entry) => entry.id === selection.id);
  const [text, setText] = useState(selection.initial);
  const [hidden, setHidden] = useState(!!style?.hidden);
  const [scale, setScale] = useState(String(style?.scale ?? 100));
  const dialog = useRef<HTMLDialogElement>(null);
  const textInputId = useId();
  const valid = scale !== "" && Number(scale) >= 25 && Number(scale) <= 400;
  useEffect(() => {
    const element = dialog.current!;
    element.showModal();
    return () => element.close();
  }, []);
  return (
    <dialog
      ref={dialog}
      className="inline-text-dialog"
      data-inline-editor-ui
      aria-label="Edit displayed text"
      onCancel={(event) => {
        event.preventDefault();
        event.stopPropagation();
        onClose();
      }}
      onClick={(event) => event.stopPropagation()}
    >
      <header>
        <div>
          <small>Inline text editor</small>
          <h2>{selection.label}</h2>
        </div>
        <button
          type="button"
          className="inline-text-close"
          aria-label="Cancel inline text editing"
          onClick={onClose}
        >
          <X size={18} />
        </button>
      </header>
      <label htmlFor={textInputId}>Text</label>
      <textarea
        id={textInputId}
        autoFocus
        value={text}
        onChange={(event) => setText(event.target.value)}
        rows={5}
      />
      {/\{[^}]+\}/.test(selection.initial) && (
        <p className="inline-text-help">
          Keep tokens in braces to retain live names, dates, or counts.
        </p>
      )}
      {!selection.direct && (
        <p className="inline-text-help">
          This changes the displayed wording. The underlying date, format, or
          other value stays available in the full editor.
        </p>
      )}
      <div className="inline-text-options">
        <label>
          <input
            type="checkbox"
            checked={hidden}
            onChange={(event) => setHidden(event.target.checked)}
          />{" "}
          Hide text
        </label>
        <label>
          Text size (%)
          <input
            type="number"
            min={25}
            max={400}
            step={5}
            value={scale}
            onChange={(event) => setScale(event.target.value)}
          />
        </label>
        <button
          type="button"
          onClick={() => {
            setHidden(false);
            setScale("100");
          }}
        >
          Reset style
        </button>
      </div>
      {!valid && <p role="alert">Enter a text size between 25 and 400%.</p>}
      <p className="inline-text-help">
        Apply updates your draft. Use Save changes in Developer Mode to keep it.
      </p>
      <footer>
        <button
          type="button"
          className="inline-text-delete"
          onClick={() => onApply("", false, valid ? Number(scale) : 100)}
        >
          <Trash2 size={15} /> Delete text
        </button>
        <button type="button" onClick={onClose}>
          Cancel
        </button>
        <button
          type="button"
          className="inline-text-apply"
          disabled={!valid}
          onClick={() => onApply(text, hidden, Number(scale))}
        >
          Apply to draft
        </button>
      </footer>
    </dialog>
  );
}
