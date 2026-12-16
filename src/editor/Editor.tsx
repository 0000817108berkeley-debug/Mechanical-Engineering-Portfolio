import { useEffect, useRef, useState } from 'react';
import { ArrowDown, ArrowUp, Check, Download, Eye, FileUp, ImagePlus, Plus, Save, Trash2, Undo2, X } from 'lucide-react';
import type { PortfolioData } from '../types';
import { createValue, portfolioSchema, titleCase, validatePortfolio } from './schema';
import type { Field } from './schema';
import './editor.css';

type Json = string | number | boolean | undefined | Json[] | { [key: string]: Json };
type Path = (string | number)[];
interface EditorProps { data: PortfolioData; onChange: (data: PortfolioData) => void; onExit: () => void; onPreview: () => void; section?: string }
const sections = Object.entries(portfolioSchema.fields!).filter(([key]) => key !== 'schemaVersion');
const sectionAliases: Record<string, string> = { summary: 'profile', 'work-history': 'work', 'university-projects': 'projects', coursework: 'semesters', 'fun-facts': 'afrotc', contact: 'contact' };
const ACCEPT = '.png,.jpg,.jpeg,.webp,.gif,.pdf,.mp3,.wav,.ogg,.m4a,.mp4,.webm,.pptx,.glb,.gltf';

function asBase64(file: File) { return new Promise<string>((resolve, reject) => { const reader = new FileReader(); reader.onerror = () => reject(new Error('Could not read this file.')); reader.onload = () => resolve(String(reader.result).split(',')[1]); reader.readAsDataURL(file); }); }
function setAt(root: Json, path: Path, value: Json): Json {
  if (!path.length) return value;
  const [head, ...tail] = path;
  if (Array.isArray(root)) return root.map((entry, index) => index === head ? setAt(entry, tail, value) : entry);
  const current = (root ?? {}) as Record<string, Json>;
  const copy = { ...current, [head]: setAt(current[head], tail, value) };
  if (value === undefined && !tail.length) delete copy[head];
  return copy;
}
function titleFor(value: Json, index: number) {
  if (value && typeof value === 'object' && !Array.isArray(value)) return String(value.title || value.name || value.organization || value.label || value.caption || value.code || `Entry ${index + 1}`);
  return `Entry ${index + 1}`;
}

interface FormProps { schema: Field; value: Json; path: Path; label: string; change: (path: Path, value: Json) => void; upload: (file: File, path: Path) => Promise<void> }
function FormField({ schema, value, path, label, change, upload }: FormProps) {
  const id = `editor-${path.join('-')}`;
  const key = String(path.at(-1));
  if (schema.kind === 'array') {
    const entries = (value ?? []) as Json[];
    const move = (from: number, to: number) => { const reordered = [...entries]; const [entry] = reordered.splice(from, 1); reordered.splice(to, 0, entry); change(path, reordered); };
    return <div className="editor-array">
      <div className="editor-group-heading"><h3>{label}</h3><span>{entries.length} {entries.length === 1 ? 'entry' : 'entries'}</span></div>
      {entries.length === 0 && <p className="editor-empty">No entries yet. Add one below.</p>}
      {entries.map((entry, index) => <details className="editor-entry" key={typeof entry === 'object' && entry && !Array.isArray(entry) ? String(entry.id ?? index) : index} open={schema.item!.kind !== 'object' ? true : undefined}>
        <summary><span className="editor-entry-number">{String(index + 1).padStart(2, '0')}</span><span>{titleFor(entry, index)}</span>{entry && typeof entry === 'object' && !Array.isArray(entry) && entry.hidden && <small>Hidden</small>}</summary>
        <div className="editor-entry-body"><div className="editor-entry-actions">
          <button type="button" disabled={!index} onClick={() => move(index, index - 1)} aria-label={`Move ${titleFor(entry, index)} up`}><ArrowUp size={14} /> Move up</button>
          <button type="button" disabled={index === entries.length - 1} onClick={() => move(index, index + 1)} aria-label={`Move ${titleFor(entry, index)} down`}><ArrowDown size={14} /> Move down</button>
          <button type="button" className="editor-danger" onClick={() => change(path, entries.filter((_, at) => at !== index))} aria-label={`Remove ${titleFor(entry, index)}`}><Trash2 size={14} /> Remove</button>
        </div><FormField schema={schema.item!} value={entry} path={[...path, index]} label={schema.item!.label ?? 'Entry'} change={change} upload={upload} /></div>
      </details>)}
      <button type="button" className="editor-add" onClick={() => change(path, [...entries, createValue(schema.item!) as Json])}><Plus size={15} /> Add {label.toLowerCase().replace(/ies$/, 'y').replace(/s$/, '')}</button>
    </div>;
  }
  if (schema.kind === 'object') {
    if (value === undefined && schema.optional) return <div className="editor-optional"><span>{label}</span><button type="button" onClick={() => change(path, createValue(schema) as Json)}><Plus size={14} /> Add {label.toLowerCase()}</button></div>;
    const current = (value ?? {}) as Record<string, Json>;
    const content = <div className="editor-fields">{Object.entries(schema.fields!).map(([fieldKey, field]) => <FormField key={fieldKey} schema={field} value={current[fieldKey]} path={[...path, fieldKey]} label={field.label ?? titleCase(fieldKey)} change={change} upload={upload} />)}</div>;
    if (path.length <= 1 || typeof path.at(-1) === 'number') return content;
    return <details className="editor-object"><summary>{label}</summary><div className="editor-object-content">{schema.optional && <button type="button" className="editor-danger editor-remove-optional" onClick={() => change(path, undefined)}><Trash2 size={14} /> Remove {label.toLowerCase()}</button>}{content}</div></details>;
  }
  if (schema.kind === 'boolean') return <label className="editor-checkbox" htmlFor={id}><input id={id} type="checkbox" checked={Boolean(value ?? schema.default)} onChange={event => change(path, event.target.checked)} /><span>{label}</span></label>;
  const imagePreview = schema.asset && typeof value === 'string' && /\.(png|jpe?g|webp|gif|svg)$/i.test(value);
  return <div className={`editor-field ${schema.multiline || schema.asset ? 'editor-field-wide' : ''}`}>
    <label htmlFor={id}>{label}{schema.optional && <span>Optional</span>}</label>
    {schema.options ? <select id={id} value={String(value ?? schema.default ?? '')} onChange={event => change(path, event.target.value)}>{schema.options.map(option => <option key={option}>{option}</option>)}</select>
      : schema.multiline ? <textarea id={id} rows={4} value={String(value ?? '')} onChange={event => change(path, event.target.value)} />
      : <input id={id} type={schema.kind === 'number' ? 'number' : schema.url ? 'url' : 'text'} value={String(value ?? '')} readOnly={key === 'id'} min={schema.kind === 'number' ? 0 : undefined} max={schema.kind === 'number' ? 9999 : undefined} onChange={event => change(path, schema.kind === 'number' ? Number(event.target.value) : event.target.value)} placeholder={schema.asset ? 'assets/category/filename.pdf or https://…' : schema.url ? 'https://…' : undefined} />}
    {key === 'id' && <small>Created automatically; stays unchanged when you rearrange this entry.</small>}
    {key === 'position' && <small>Use CSS object-position, for example 50% 35% to move the crop upward.</small>}
    {schema.asset && <div className="editor-asset"><label className="editor-upload"><ImagePlus size={15} /> Upload replacement<input type="file" accept={ACCEPT} onChange={event => { const file = event.target.files?.[0]; if (file) void upload(file, path); event.target.value = ''; }} /></label><small>Up to 20 MB · images, documents, audio, video, or models</small>{imagePreview && <img src={String(value).startsWith('assets/') ? `${import.meta.env.BASE_URL}${value}` : String(value)} alt="Selected asset preview" loading="lazy" />}</div>}
  </div>;
}

export default function Editor({ data, onChange, onExit, onPreview, section }: EditorProps) {
  const [active, setActive] = useState(sectionAliases[section ?? ''] ?? section ?? 'profile');
  const [token, setToken] = useState('');
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState('Connecting to the local content files…');
  const [error, setError] = useState(false);
  const [baseline, setBaseline] = useState(data);
  const [confirmDiscard, setConfirmDiscard] = useState(false);
  const importInput = useRef<HTMLInputElement>(null);
  const dirty = JSON.stringify(data) !== JSON.stringify(baseline);
  const selected = portfolioSchema.fields![active] ?? portfolioSchema.fields!.profile;
  useEffect(() => {
    let alive = true;
    fetch('/__portfolio/session', { cache: 'no-store' }).then(async response => {
      const body = await response.json();
      if (!response.ok) throw new Error(body.error ?? 'Could not open a local editing session.');
      validatePortfolio(body.data);
      if (alive) { setToken(body.token); setBaseline(body.data); setMessage('Local editing is ready. Changes are saved to your repository.'); }
    }).catch(reason => { if (alive) { setError(true); setMessage(String(reason.message)); } });
    return () => { alive = false; };
  }, []);
  useEffect(() => {
    const warn = (event: BeforeUnloadEvent) => { if (dirty) { event.preventDefault(); event.returnValue = ''; } };
    window.addEventListener('beforeunload', warn); return () => window.removeEventListener('beforeunload', warn);
  }, [dirty]);
  async function request(route: string, payload: unknown, method = 'POST') {
    const response = await fetch(`/__portfolio/${route}`, { method, headers: { 'Content-Type': 'application/json', 'X-Portfolio-Token': token }, body: JSON.stringify(payload) });
    const result = await response.json(); if (!response.ok) throw new Error(result.error ?? 'Request failed.'); return result;
  }
  async function perform(action: () => Promise<void>) {
    setBusy(true); setError(false); setConfirmDiscard(false);
    try { await action(); } catch (reason) { setError(true); setMessage(reason instanceof Error ? reason.message : 'The change could not be completed.'); } finally { setBusy(false); }
  }
  const change = (path: Path, value: Json) => { onChange(setAt(data as unknown as Json, path, value) as unknown as PortfolioData); setConfirmDiscard(false); setMessage('Unsaved changes. Preview them, then save when ready.'); setError(false); };
  const upload = async (file: File, path: Path) => perform(async () => {
    if (file.size > 20 * 1024 * 1024) throw new Error('Choose a file smaller than 20 MB.');
    const result = await request('upload', { name: file.name, data: await asBase64(file) }); change(path, result.src); setMessage('File uploaded locally. Save changes to keep the new reference.');
  });
  const save = () => perform(async () => { validatePortfolio(data); await request('save', { data }, 'PUT'); setBaseline(structuredClone(data)); setMessage('Saved to src/content/portfolio.json. Your changes will survive a server restart.'); });
  const exportData = () => perform(async () => {
    validatePortfolio(data); setMessage('Collecting portfolio data and local assets…');
    const bundle = await request('export', { data });
    const href = URL.createObjectURL(new Blob([JSON.stringify(bundle)], { type: 'application/json' }));
    const link = document.createElement('a'); link.href = href; link.download = `kevin-yi-portfolio-${new Date().toISOString().slice(0, 10)}.json`; link.click(); window.setTimeout(() => URL.revokeObjectURL(href), 1000);
    setMessage('Exported your current content and associated local assets.');
  });
  const importData = (file: File) => perform(async () => {
    if (file.size > 90 * 1024 * 1024) throw new Error('Choose an archive smaller than 90 MB.');
    const bundle = JSON.parse(await file.text());
    if (bundle.schemaVersion === 1) { validatePortfolio(bundle); onChange(bundle); }
    else { const result = await request('import', bundle); validatePortfolio(result.data); onChange(result.data); }
    setMessage('Imported into your draft. Preview and save changes to apply it.');
  });
  return <div className="portfolio-editor">
    <div className="editor-intro"><span className="editor-status-dot" /><strong>Local Developer Mode</strong><span>Repository files · no online account required</span></div>
    <div className="editor-toolbar" aria-label="Content editing actions">
      <button type="button" className="editor-primary" onClick={() => void save()} disabled={busy || !token}><Save size={15} /> Save changes</button>
      <button type="button" onClick={() => setConfirmDiscard(true)} disabled={busy || !dirty}><Undo2 size={15} /> Discard changes</button>
      <button type="button" onClick={onPreview} disabled={busy}><Eye size={15} /> Preview public view</button>
      <button type="button" onClick={() => void exportData()} disabled={busy || !token}><Download size={15} /> Export portfolio data</button>
      <button type="button" onClick={() => importInput.current?.click()} disabled={busy || !token}><FileUp size={15} /> Import portfolio data</button>
      <button type="button" onClick={onExit} disabled={busy}><X size={15} /> Exit Developer Mode</button>
      <input ref={importInput} type="file" accept=".json,application/json" hidden onChange={event => { const file = event.target.files?.[0]; if (file) void importData(file); event.target.value = ''; }} />
    </div>
    <div className={`editor-feedback ${error ? 'editor-feedback-error' : ''}`} role={error ? 'alert' : 'status'} aria-live="polite">{busy ? 'Working… ' : !dirty && !error && token ? <Check size={14} /> : null}{message}</div>
    {confirmDiscard && <div className="editor-confirm"><span>Restore the last saved portfolio? Unsaved text and ordering will be discarded.</span><button type="button" onClick={() => { onChange(structuredClone(baseline)); setConfirmDiscard(false); setMessage('Restored the last saved content.'); setError(false); }}>Discard unsaved changes</button><button type="button" onClick={() => setConfirmDiscard(false)}>Keep editing</button></div>}
    <div className="editor-layout"><nav className="editor-tabs" aria-label="Editable sections">{sections.map(([key, schema]) => <button type="button" key={key} aria-current={active === key ? 'page' : undefined} onClick={() => setActive(key)}>{schema.label ?? titleCase(key)}</button>)}</nav>
      <fieldset disabled={busy || !token} className="editor-form"><legend>{selected.label ?? titleCase(active)}</legend><p className="editor-help">Changes appear in your preview immediately. Expand an entry to edit its fields, move it, or remove it.</p><FormField schema={selected} value={(data as unknown as Record<string, Json>)[active]} path={[active]} label={selected.label ?? titleCase(active)} change={change} upload={upload} /></fieldset>
    </div>
  </div>;
}
