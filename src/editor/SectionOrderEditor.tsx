import { useState } from "react";
import { ArrowDown, ArrowUp, GripVertical } from "lucide-react";
import type { PortfolioData } from "../types";
import { sectionOrderItems } from "../content/section-order";
import { usePointerReorder } from "./usePointerReorder";

/** Reorders existing anchors only; section data and text identities stay unchanged. */
export function SectionOrderEditor({
  data,
  onChange,
}: {
  data: PortfolioData;
  onChange: (order: string[]) => void;
}) {
  const entries = sectionOrderItems(data);
  const [announcement, setAnnouncement] = useState("");
  const keys = entries.map((entry) => entry.id);
  const move = (from: number, to: number, focus = "handle") => {
    if (from === to || to < 0 || to >= entries.length) return;
    const order = [...keys];
    const [id] = order.splice(from, 1);
    order.splice(to, 0, id);
    onChange(order);
    setAnnouncement(
      `Moved ${entries[from].label} to position ${to + 1} of ${entries.length}.`,
    );
    requestAnimationFrame(() => {
      const row = Array.from(sortable.listRef.current?.children ?? []).find(
        (element) => (element as HTMLElement).dataset.sortableKey === id,
      );
      const desired = row?.querySelector<HTMLButtonElement>(
        `[data-sortable-action="${focus}"]`,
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
    labels: entries.map((entry) => entry.label),
    onMove: move,
    announce: setAnnouncement,
  });
  return (
    <div className="editor-section-order">
      <p className="editor-help">
        Drag a handle or use Move up and Move down to arrange every page
        heading. The navigation follows the same order. New sections appear here
        automatically.
      </p>
      <div
        ref={sortable.listRef}
        className="editor-sortable-items"
        role="list"
        aria-label="Page section order"
        data-sortable-list={sortable.listId}
        data-sortable-path="sectionOrder"
      >
        {entries.map((entry, index) => {
          const custom = entry.id.startsWith("custom-section-")
            ? data.customSections?.find(
                (section) => `custom-section-${section.id}` === entry.id,
              )
            : undefined;
          const hidden =
            custom?.hidden ||
            (custom?.sample && !data.settings.showPlaceholders);
          return (
            <div
              key={entry.id}
              role="listitem"
              data-sortable-owner={sortable.listId}
              data-sortable-index={index}
              data-sortable-key={entry.id}
              className={
                "editor-sortable-row editor-section-order-row" +
                (sortable.drag?.from === index ? " is-dragging" : "") +
                (sortable.drag?.insertion === index ? " is-drop-before" : "")
              }
            >
              <span className="editor-entry-number" aria-hidden="true">
                {String(index + 1).padStart(2, "0")}
              </span>
              <div className="editor-section-order-label">
                <span>{entry.label}</span>
                {hidden && <small>Not shown publicly</small>}
              </div>
              <div className="editor-section-order-actions">
                <button
                  type="button"
                  disabled={index === 0}
                  onClick={() => move(index, index - 1, "up")}
                  data-sortable-action="up"
                  aria-label={`Move ${entry.label} up`}
                >
                  <ArrowUp size={14} aria-hidden="true" /> Move up
                </button>
                <button
                  type="button"
                  disabled={index === entries.length - 1}
                  onClick={() => move(index, index + 1, "down")}
                  data-sortable-action="down"
                  aria-label={`Move ${entry.label} down`}
                >
                  <ArrowDown size={14} aria-hidden="true" /> Move down
                </button>
              </div>
              <button
                type="button"
                className="editor-drag-handle"
                data-sortable-action="handle"
                aria-label={`Drag to reorder ${entry.label}`}
                title="Drag to reorder. Move up and Move down are also available."
                {...sortable.handleProps(index)}
              >
                <GripVertical size={18} aria-hidden="true" />
              </button>
            </div>
          );
        })}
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
            top: Math.max(8, Math.min(sortable.drag.y + 16, innerHeight - 60)),
          }}
        >
          <GripVertical size={16} />
          {sortable.drag.label}
        </div>
      )}
    </div>
  );
}
