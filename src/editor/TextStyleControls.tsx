import {
  createContext,
  useContext,
  useEffect,
  useState,
  useMemo,
  useCallback,
  useRef,
  memo,
  type ReactNode,
} from "react";
import type { PortfolioData, TextStyle } from "../types";
import type { Field } from "./schema";
import { textIdForPath, updateTextStyle } from "../text/Typography";
import { normalizeTextStyleIds } from "../text/textIds";

const EditorTextContext = createContext<{
  data: PortfolioData;
  onChange: (data: PortfolioData) => void;
} | null>(null);
export const useEditorContent = () => useContext(EditorTextContext)?.data;
export function EditorTextProvider({
  data: source,
  onChange,
  children,
}: {
  data: PortfolioData;
  onChange: (data: PortfolioData) => void;
  children: ReactNode;
}) {
  const data = useMemo(() => normalizeTextStyleIds(source), [source]);
  return (
    <EditorTextContext.Provider value={{ data, onChange }}>
      {children}
    </EditorTextContext.Provider>
  );
}

function TextSizeInput({
  scale,
  label,
  onChange,
}: {
  scale: number;
  label: string;
  onChange: (scale: number) => void;
}) {
  const [draft, setDraft] = useState(String(scale));
  useEffect(() => setDraft(String(scale)), [scale]);
  return (
    <input
      type="number"
      min={25}
      max={400}
      step={5}
      value={draft}
      aria-label={`${label} text size (%)`}
      onChange={(event) => {
        const raw = event.target.value;
        setDraft(raw);
        const value = Number(raw);
        if (raw !== "" && value >= 25 && value <= 400) onChange(value);
      }}
      onBlur={() => setDraft(String(scale))}
      onKeyDown={(event) => {
        if (event.key === "Enter") {
          event.preventDefault();
          setDraft(String(scale));
        }
      }}
    />
  );
}

export function TextStyleControls({
  path,
  field,
  label,
}: {
  path: (string | number)[];
  field: Field;
  label: string;
}) {
  const editor = useContext(EditorTextContext);
  if (
    !editor ||
    !["string", "number"].includes(field.kind) ||
    field.asset ||
    field.url ||
    (field.options &&
      !["grade", "status", "kind"].includes(String(path.at(-1)))) ||
    ["id", "position", "alt"].includes(String(path.at(-1)))
  )
    return null;
  const id = textIdForPath(editor.data, path);
  const style = editor.data.textStyles?.find((entry) => entry.id === id);
  const setStyle = (patch: { hidden?: boolean; scale?: number }) =>
    editor.onChange(updateTextStyle(editor.data, id, patch));
  return (
    <div className="text-style-controls">
      <label>
        <input
          type="checkbox"
          checked={!!style?.hidden}
          onChange={(event) => setStyle({ hidden: event.target.checked })}
          aria-label={`Hide ${label} text`}
        />{" "}
        Hide text
      </label>
      <label>
        Text size{" "}
        <TextSizeInput
          scale={style?.scale ?? 100}
          label={label}
          onChange={(scale) => setStyle({ scale })}
        />
        <span>%</span>
      </label>
      <button
        type="button"
        onClick={() => setStyle({ scale: 100, hidden: false })}
        aria-label={`Reset ${label} text style`}
      >
        Reset style
      </button>
      {style?.text !== undefined && (
        <div className="editor-field editor-field-wide">
          <label>
            Displayed text override
            <textarea
              value={style.text}
              onChange={(event) =>
                editor.onChange(
                  updateTextStyle(editor.data, id, {
                    text: event.target.value,
                  }),
                )
              }
            />
          </label>
          <button
            type="button"
            onClick={() =>
              editor.onChange(
                updateTextStyle(editor.data, id, { text: undefined }),
              )
            }
          >
            Use original field text
          </button>
        </div>
      )}
    </div>
  );
}

/** Recovery remains available after hiding or clearing the inline target. */
export function TextRecovery() {
  const editor = useContext(EditorTextContext);
  const current = useRef(editor);
  current.current = editor;
  const patch = useCallback(
    (id: string, value: Partial<Omit<TextStyle, "id">>) => {
      const owner = current.current;
      if (owner) owner.onChange(updateTextStyle(owner.data, id, value));
    },
    [],
  );
  const remove = useCallback((id: string) => {
    const owner = current.current;
    if (owner)
      owner.onChange({
        ...owner.data,
        textStyles: owner.data.textStyles?.filter((entry) => entry.id !== id),
      });
  }, []);
  if (!editor) return null;
  const entries = editor.data.textStyles ?? [];
  return (
    <div className="editor-text-recovery">
      <p className="editor-help">
        Restore text that was hidden or replaced with an inline display
        override. Cleared ordinary content can be re-entered in its content
        section.
      </p>
      {!entries.length && <p>No hidden text or custom text styles.</p>}
      {entries.map((entry) => (
        <RecoveryRow
          key={entry.id}
          entry={entry}
          patch={patch}
          remove={remove}
        />
      ))}
    </div>
  );
}

const RecoveryRow = memo(function RecoveryRow({
  entry,
  patch,
  remove,
}: {
  entry: TextStyle;
  patch: (id: string, value: Partial<Omit<TextStyle, "id">>) => void;
  remove: (id: string) => void;
}) {
  const [expanded, setExpanded] = useState(false);
  return (
    <details
      className="editor-object"
      onToggle={(event) => setExpanded(event.currentTarget.open)}
    >
      <summary>
        {entry.unresolvedTarget
          ? "Ambiguous legacy text target"
          : entry.text === ""
            ? "Deleted display text"
            : entry.text?.slice(0, 70) || entry.id.split("--").join(" ? ")}
      </summary>
      {expanded && (
        <div className="editor-object-content">
          <p className="editor-help">
            {(entry.unresolvedTarget ?? entry.id).split("--").join(" ? ")}
          </p>
          {entry.unresolvedTarget && (
            <p className="editor-help">
              This older style matched more than one field. Its text and
              settings are preserved here and do not change the page. Copy them
              to the intended field, then remove this recovery entry.
            </p>
          )}
          {entry.text !== undefined && (
            <label className="editor-field">
              Displayed text
              <textarea
                value={entry.text}
                onChange={(event) =>
                  patch(entry.id, { text: event.target.value })
                }
              />
            </label>
          )}
          <label className="editor-checkbox">
            <input
              type="checkbox"
              checked={!!entry.hidden}
              onChange={(event) =>
                patch(entry.id, { hidden: event.target.checked })
              }
            />
            Hide text
          </label>
          <label className="editor-field">
            Text size (%)
            <TextSizeInput
              label={entry.id}
              scale={entry.scale ?? 100}
              onChange={(scale) => patch(entry.id, { scale })}
            />
          </label>
          <button type="button" onClick={() => remove(entry.id)}>
            {entry.unresolvedTarget
              ? "Remove recovery entry"
              : "Restore original text and style"}
          </button>
        </div>
      )}
    </details>
  );
});
