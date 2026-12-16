import type { PortfolioData } from '../types';

/** Shared by the development-only editor and local server. No privileged code lives here. */
export type Field = { kind: 'string' | 'number' | 'boolean' | 'object' | 'array'; label?: string; optional?: boolean; multiline?: boolean; asset?: boolean; url?: boolean; options?: string[]; fields?: Record<string, Field>; item?: Field; default?: unknown };
const str = (label?: string, extra: Partial<Field> = {}): Field => ({ kind: 'string', label, ...extra });
const text = (label?: string): Field => str(label, { multiline: true });
const optional = (field: Field): Field => ({ ...field, optional: true });
const asset = (label?: string): Field => str(label, { asset: true });
const url = (label?: string): Field => str(label, { url: true });
const obj = (fields: Record<string, Field>, label?: string): Field => ({ kind: 'object', fields, label });
const array = (item: Field, label?: string): Field => ({ kind: 'array', item, label });
const item = { id: str('Stable ID'), hidden: optional({ kind: 'boolean', label: 'Hide from public view', default: false }), sample: optional({ kind: 'boolean', label: 'Placeholder content', default: false }) };
export const photoSchema = obj({ ...item, src: asset('Image'), alt: str('Image description (accessibility)'), caption: optional(str()), location: optional(str()), date: optional(str()), position: optional(str('Crop position', { default: '50% 50%' })) });
export const resourceSchema = obj({ ...item, title: str(), category: str('Document category'), kind: str('Preview format', { options: ['pdf', 'image', 'video', 'audio'], default: 'pdf' }), src: asset('Preview file'), original: optional(asset('Original PowerPoint / download')) });
export const blockSchema = obj({ ...item, type: str('Block type', { options: ['text', 'list', 'image', 'gallery', 'document', 'video', 'audio', 'equation', 'model'], default: 'text' }), title: str(), text: optional(text('Content')), items: optional(array(str('Bullet text'), 'List items')), src: optional(asset('Image, audio, or video')), images: optional(array(photoSchema, 'Image gallery')), resource: optional(resourceSchema) });
export const projectSchema = obj({ ...item, title: str(), year: { kind: 'number', default: 2026 }, category: str(), date: str(), course: optional(str()), team: optional(str()), contributions: optional(text('My contributions')), cover: asset('Cover image'), overview: text(), blocks: array(blockSchema, 'Content blocks'), github: optional(url('GitHub repository')) });
const courseSchema = obj({ ...item, code: str('Course number'), title: str(), status: str('Course status', { options: ['planned', 'in progress', 'completed'], default: 'planned' }), description: text(), instructor: optional(str()), resources: array(resourceSchema, 'Documents and resources') });
const gallerySchema = obj({ title: str(), description: text(), photos: array(photoSchema, 'Photographs') });
export const portfolioSchema = obj({
  schemaVersion: { kind: 'number', default: 1 },
  settings: obj({ showPlaceholders: { kind: 'boolean', default: true, label: 'Show placeholder content' } }, 'Publishing settings'),
  profile: obj({ name: str(), discipline: str(), university: str(), graduation: str(), introduction: text(), location: str(), photo: photoSchema, resume: resourceSchema, resumePreview: asset('Resume thumbnail'), universityLogo: asset('University logo'), linkedin: url('LinkedIn URL'), github: url('GitHub URL') }, 'Summary'),
  certifications: array(obj({ ...item, name: str(), organization: str(), date: str(), resource: optional(resourceSchema), url: optional(url('Supporting link')) }), 'Certifications & Awards'),
  work: array(obj({ ...item, organization: str(), role: str(), location: str(), dates: str(), logo: asset('Organization logo'), description: text(), bullets: array(str('Accomplishment / responsibility'), 'Bullet points'), resources: array(resourceSchema, 'Supporting materials') }), 'Work History'),
  projects: array(projectSchema, 'University Projects'),
  semesters: array(obj({ ...item, label: str('Semester'), level: str('Year level'), courses: array(courseSchema, 'Courses') }), 'Coursework'),
  afrotc: { ...gallerySchema, label: 'Air Force ROTC' },
  nature: { ...gallerySchema, label: 'Nature & Photography' },
  veterans: { ...projectSchema, label: 'Veterans History Project' },
  piano: obj({ cover: asset('Cover image'), description: text(), performances: array(obj({ ...item, title: str('Piece title'), composer: str(), date: str('Performance date'), description: text(), audio: optional(asset('Audio recording')), video: optional(asset('Video recording')) }), 'Performances') }, 'Piano Portfolio'),
  contact: obj({ email: str('Email address'), phone: str('Phone number'), linkedin: url('LinkedIn URL'), youtube: url('YouTube URL'), sample: { kind: 'boolean', label: 'Contact information is a placeholder' } }, 'Contact'),
});

export function isSafeReference(value: string, externalOnly = false): boolean {
  if (!value) return true;
  if (/^https:\/\//i.test(value)) {
    try { const parsed = new URL(value); return parsed.protocol === 'https:' && !parsed.username && !parsed.password; } catch { return false; }
  }
  return !externalOnly && /^assets\/[a-zA-Z0-9_./ -]+$/.test(value) && !value.split('/').some(part => part === '..' || part === '.' || !part) && !value.includes('\\');
}

export function validatePortfolio(value: unknown): asserts value is PortfolioData {
  const check = (field: Field, current: unknown, path: string, depth = 0) => {
    if (current === undefined && field.optional) return;
    if (depth > 16) throw new Error(`${path}: nesting is too deep.`);
    if (field.kind === 'array') {
      if (!Array.isArray(current) || current.length > 500) throw new Error(`${path}: use an array with no more than 500 entries.`);
      const ids = new Set<string>();
      current.forEach((entry, index) => {
        check(field.item!, entry, `${path}[${index + 1}]`, depth + 1);
        if (entry && typeof entry === 'object' && 'id' in entry) {
          if (ids.has(entry.id)) throw new Error(`${path}: each entry must have a unique ID.`);
          ids.add(entry.id);
        }
      });
    } else if (field.kind === 'object') {
      if (!current || typeof current !== 'object' || Array.isArray(current)) throw new Error(`${path}: expected an object.`);
      const record = current as Record<string, unknown>;
      for (const key of Object.keys(record)) if (!Object.hasOwn(field.fields!, key) || ['__proto__', 'constructor', 'prototype'].includes(key)) throw new Error(`${path}.${key}: unrecognized field.`);
      for (const [key, child] of Object.entries(field.fields!)) check(child, record[key], `${path}.${key}`, depth + 1);
    } else {
      if (typeof current !== field.kind) throw new Error(`${path}: expected ${field.kind}.`);
      if (typeof current === 'number' && (!Number.isFinite(current) || current < 0 || current > 9999)) throw new Error(`${path}: use a number between 0 and 9999.`);
      if (typeof current === 'string') {
        if (current.length > 30_000) throw new Error(`${path}: text is too long.`);
        if (path.endsWith('.id') && !/^[a-zA-Z0-9_-]{1,100}$/.test(current)) throw new Error(`${path}: IDs use letters, numbers, dashes, or underscores.`);
        if (field.options && !field.options.includes(current)) throw new Error(`${path}: select a supported option.`);
        if ((field.asset || field.url) && !isSafeReference(current, field.url)) throw new Error(`${path}: use an assets/ path or HTTPS URL.`);
      }
    }
  };
  check(portfolioSchema, value, 'Portfolio');
  if ((value as PortfolioData).schemaVersion !== 1) throw new Error('This portfolio format is not supported. Expected schema version 1.');
}

export function createValue(field: Field): unknown {
  if (field.default !== undefined) return field.default;
  if (field.kind === 'object') return Object.fromEntries(Object.entries(field.fields!).filter(([, child]) => !child.optional).map(([key, child]) => [key, key === 'id' ? crypto.randomUUID() : createValue(child)]));
  if (field.kind === 'array') return [];
  if (field.kind === 'boolean') return false;
  if (field.kind === 'number') return 0;
  return field.options?.[0] ?? '';
}

export function titleCase(key: string) { return key.replace(/([A-Z])/g, ' $1').replace(/^./, first => first.toUpperCase()); }
