import type { PortfolioData } from "../types";
import { copyDefaults } from "../text/copy";

/** Shared by the development-only editor and local server. No privileged code lives here. */
export type AssetKind =
  | "image"
  | "pdf"
  | "audio"
  | "video"
  | "presentation"
  | "model"
  | "captions"
  | "thumbnail";
export const assetExtensions: Record<AssetKind, readonly string[]> = {
  image: [".png", ".jpg", ".jpeg", ".webp", ".gif", ".svg"],
  thumbnail: [".pdf", ".png", ".jpg", ".jpeg", ".webp", ".gif", ".svg"],
  pdf: [".pdf"],
  audio: [".mp3", ".wav", ".ogg", ".m4a"],
  video: [".mp4", ".webm"],
  presentation: [".pptx", ".pdf"],
  model: [".glb", ".gltf"],
  captions: [".vtt"],
};
export type Field = {
  kind: "string" | "number" | "boolean" | "object" | "array";
  label?: string;
  optional?: boolean;
  multiline?: boolean;
  asset?: boolean;
  assetKind?: AssetKind;
  hint?: string;
  url?: boolean;
  options?: string[];
  choicesStyle?: "checkbox";
  dynamicOptions?: "work" | "course";
  fields?: Record<string, Field>;
  item?: Field;
  default?: unknown;
  min?: number;
  max?: number;
  step?: number;
  maxItems?: number;
};
const str = (label?: string, extra: Partial<Field> = {}): Field => ({
  kind: "string",
  label,
  ...extra,
});
const text = (label?: string): Field => str(label, { multiline: true });
const optional = (field: Field): Field => ({ ...field, optional: true });
const asset = (label?: string, assetKind?: AssetKind): Field =>
  str(label, { asset: true, assetKind });
const url = (label?: string): Field => str(label, { url: true });
const obj = (fields: Record<string, Field>, label?: string): Field => ({
  kind: "object",
  fields,
  label,
});
const array = (item: Field, label?: string): Field => ({
  kind: "array",
  item,
  label,
});
const item = {
  id: str("Stable ID"),
  hidden: optional({
    kind: "boolean",
    label: "Hide from public view",
    default: false,
  }),
  sample: optional({
    kind: "boolean",
    label: "Placeholder content",
    default: false,
  }),
};
const accessibilityFields = {
  captions: optional({
    ...asset("Video captions (WebVTT)", "captions"),
    hint: "Attach a .vtt caption track for spoken video. Captions are supplied by you; they are not generated automatically.",
  }),
  transcript: optional({
    ...text("Transcript"),
    hint: "Add a plain-text transcript of the audio or video. Include speaker names and relevant sounds when appropriate.",
  }),
};
export const photoSchema = obj({
  ...item,
  src: asset("Image", "image"),
  alt: str("Image description (accessibility)"),
  caption: optional(str()),
  location: optional(str()),
  date: optional(str()),
  position: optional(str("Crop position", { default: "50% 50%" })),
});
export const resourceSchema = obj({
  ...item,
  title: str(),
  category: str("Document category"),
  kind: str("Preview format", {
    options: ["pdf", "image", "video", "audio"],
    default: "pdf",
  }),
  src: asset("Preview file"),
  original: optional({
    ...asset("Original PowerPoint / download", "presentation"),
    hint: "Use a PDF as the preview above, then attach the original PowerPoint here for download.",
  }),
  ...accessibilityFields,
});
export const blockSchema = obj({
  ...item,
  type: str("Block type", {
    options: [
      "text",
      "list",
      "image",
      "gallery",
      "document",
      "video",
      "audio",
      "equation",
      "model",
    ],
    default: "text",
  }),
  title: str(),
  text: optional(text("Content")),
  items: optional(array(str("Bullet text"), "List items")),
  src: optional(asset("Image, audio, or video")),
  images: optional(array(photoSchema, "Image gallery")),
  resource: optional(resourceSchema),
  ...accessibilityFields,
});
export const projectSchema = obj({
  ...item,
  doNotExpand: optional({ kind: "boolean", label: "Do Not Expand" }),
  title: str(),
  year: { kind: "number", default: 2026 },
  category: str(),
  date: str(),
  course: optional(str()),
  association: optional(
    obj(
      {
        type: str("Done in / for", {
          options: ["work", "course", "manual"],
          default: "manual",
        }),
        referenceId: optional(str("Linked internship or class")),
        text: optional(str("Manual association")),
      },
      "Project association",
    ),
  ),
  team: optional(str()),
  contributions: optional(text("My contributions")),
  cover: asset("Cover image", "image"),
  coverSample: optional({
    kind: "boolean",
    label: "Cover image is a placeholder",
  }),
  overview: text(),
  blocks: array(blockSchema, "Content blocks"),
  github: optional(url("GitHub repository")),
});
const courseSchema = obj({
  ...item,
  doNotExpand: optional({ kind: "boolean", label: "Do Not Expand" }),
  grade: optional(
    str("Grade", {
      options: [
        "",
        "A+",
        "A",
        "A-",
        "B+",
        "B",
        "B-",
        "C+",
        "C",
        "C-",
        "D+",
        "D",
        "D-",
        "F",
        "P",
        "NP",
      ],
      choicesStyle: "checkbox",
    }),
  ),
  hideGrade: optional({
    kind: "boolean",
    label: "Do not indicate grade",
    default: true,
  }),
  code: str("Course number"),
  title: str(),
  status: str("Course status", {
    options: ["planned", "in progress", "completed"],
    default: "planned",
  }),
  categories: optional(
    obj(
      {
        humanities: optional({ kind: "boolean", label: "Humanities" }),
        coreTechnical: optional({ kind: "boolean", label: "Core Technical" }),
        technicalElective: optional({
          kind: "boolean",
          label: "Technical Elective",
        }),
      },
      "Course categories",
    ),
  ),
  description: text(),
  instructor: optional(str()),
  resources: array(resourceSchema, "Documents and resources"),
});
const gallerySchema = obj({
  title: str(),
  description: text(),
  photos: array(photoSchema, "Photographs"),
});
export const customEntrySchema = obj({
  ...item,
  doNotExpand: optional({ kind: "boolean", label: "Do Not Expand" }),
  title: str("Entry title"),
  thumbnail: asset("Square thumbnail", "image"),
  thumbnailSample: optional({
    kind: "boolean",
    label: "Thumbnail is a placeholder",
  }),
  description: text("Description"),
  acquiredHow: text("How it was acquired / learned"),
  images: array(photoSchema, "Images"),
  resources: array(resourceSchema, "Supporting materials"),
  blocks: array(blockSchema, "Additional content blocks"),
});
export const customSectionSchema = obj({
  ...item,
  title: str("Section title"),
  description: text("Section description"),
  entries: array(customEntrySchema, "Entries"),
});
export const portfolioSchema = obj({
  schemaVersion: { kind: "number", default: 1 },
  textStyleVersion: optional({ kind: "number", min: 2, max: 2 }),
  sectionOrder: optional({
    ...array(str("Section anchor"), "Section order"),
    maxItems: 506,
  }),
  appearance: optional(
    obj(
      {
        introIconScale: {
          kind: "number",
          label: "Cal and social icon scale",
          default: 1.7,
          min: 0.5,
          max: 3,
          step: 0.1,
          hint: "1 is the original size. 1.7 makes the Cal, LinkedIn, and GitHub marks 70% larger.",
        },
      },
      "Appearance",
    ),
  ),
  copy: optional(
    obj(
      Object.fromEntries(
        Object.entries(copyDefaults).map(([key, value]) => [
          key,
          {
            ...str(value),
            optional: true,
            default: value,
            hint: /\{/.test(value)
              ? "Keep tokens in braces to include the current name, date, count, or other live value."
              : undefined,
          },
        ]),
      ),
      "Website text",
    ),
  ),
  textStyles: optional({
    ...array(
      obj({
        id: str(),
        unresolvedTarget: optional(str()),
        scale: optional({ kind: "number", min: 25, max: 400 }),
        hidden: optional({ kind: "boolean" }),
        text: optional(text("Display text override")),
      }),
    ),
    maxItems: 5000,
  }),
  settings: obj(
    {
      showPlaceholders: {
        kind: "boolean",
        default: true,
        label: "Show placeholder content",
      },
    },
    "Publishing settings",
  ),
  profile: obj(
    {
      name: str(),
      discipline: str(),
      university: str(),
      graduation: str(),
      introduction: text(),
      location: str(),
      photo: photoSchema,
      resume: resourceSchema,
      resumePreview: {
        ...asset("Resume preview (PDF or image)", "thumbnail"),
        hint: "A PDF automatically displays its first page. Leave blank to use the resume PDF below.",
      },
      universityLogo: asset("University logo", "image"),
      universityLogoSample: optional({
        kind: "boolean",
        label: "University logo is a placeholder",
      }),
      linkedin: url("LinkedIn URL"),
      github: url("GitHub URL"),
      linkedinLogo: optional(asset("LinkedIn logo", "image")),
      githubLogo: optional(asset("GitHub logo", "image")),
      linksSample: optional({
        kind: "boolean",
        label: "Social links are placeholders",
      }),
    },
    "Summary",
  ),
  certifications: array(
    obj({
      ...item,
      name: str(),
      organization: str(),
      date: str(),
      resource: optional(resourceSchema),
      url: optional(url("Supporting link")),
    }),
    "Certifications & Awards",
  ),
  work: array(
    obj({
      ...item,
      doNotExpand: optional({ kind: "boolean", label: "Do Not Expand" }),
      organization: str(),
      role: str(),
      location: str(),
      dates: str(),
      logo: asset("Organization logo", "image"),
      logoSample: optional({
        kind: "boolean",
        label: "Organization logo is a placeholder",
      }),
      description: text(),
      bullets: array(str("Accomplishment / responsibility"), "Bullet points"),
      resources: array(resourceSchema, "Supporting materials"),
    }),
    "Work History",
  ),
  projects: array(projectSchema, "University Projects"),
  semesters: array(
    obj({
      ...item,
      label: str("Semester"),
      level: str("Year level"),
      courses: array(courseSchema, "Courses"),
    }),
    "Coursework",
  ),
  customSections: optional(
    array(customSectionSchema, "Skills & custom sections"),
  ),
  afrotc: { ...gallerySchema, label: "Air Force ROTC" },
  nature: { ...gallerySchema, label: "Nature & Photography" },
  veterans: { ...projectSchema, label: "Veterans History Project" },
  piano: obj(
    {
      cover: asset("Cover image", "image"),
      coverSample: optional({
        kind: "boolean",
        label: "Cover image is a placeholder",
      }),
      description: text(),
      performances: array(
        obj({
          ...item,
          title: str("Piece title"),
          composer: str(),
          date: str("Performance date"),
          description: text(),
          audio: optional(asset("Audio recording", "audio")),
          video: optional(asset("Video recording", "video")),
          ...accessibilityFields,
        }),
        "Performances",
      ),
    },
    "Piano Portfolio",
  ),
  contact: obj(
    {
      email: str("Email address"),
      phone: str("Phone number"),
      linkedin: url("LinkedIn URL"),
      youtube: url("YouTube URL"),
      sample: {
        kind: "boolean",
        label: "Contact information is a placeholder",
      },
    },
    "Contact",
  ),
});

/** File fields derive their allowed format from the selected resource/block type. */
export function contextualField(
  parent: Field,
  key: string,
  values: Record<string, unknown>,
): Field {
  const field = parent.fields![key];
  if (
    parent.fields === projectSchema.fields!.association.fields &&
    key === "referenceId" &&
    (values.type === "work" || values.type === "course")
  )
    return {
      ...field,
      dynamicOptions: values.type,
      label: values.type === "work" ? "Internship / work entry" : "Class",
    };
  if (key !== "src") return field;
  if (
    parent.fields === resourceSchema.fields &&
    ["pdf", "image", "audio", "video"].includes(String(values.kind))
  )
    return { ...field, assetKind: values.kind as AssetKind };
  if (
    parent.fields === blockSchema.fields &&
    ["image", "audio", "video", "model"].includes(String(values.type))
  )
    return {
      ...field,
      assetKind: values.type as AssetKind,
      label: `${titleCase(String(values.type))} file`,
    };
  return field;
}

export function relevantBlockField(key: string, type: unknown) {
  if (key === "items") return type === "list";
  if (key === "images") return type === "gallery";
  if (key === "resource") return type === "document";
  if (key === "src")
    return ["image", "audio", "video", "model"].includes(String(type));
  if (key === "captions") return type === "video";
  if (key === "transcript") return type === "audio" || type === "video";
  return true;
}

export function relevantObjectField(
  parent: Field,
  key: string,
  values: Record<string, unknown>,
) {
  if (parent.fields === projectSchema.fields!.association.fields) {
    if (key === "referenceId")
      return values.type === "work" || values.type === "course";
    if (key === "text") return values.type === "manual";
  }
  if (parent.fields === blockSchema.fields)
    return relevantBlockField(key, values.type);
  if (parent.fields === resourceSchema.fields) {
    if (key === "captions") return values.kind === "video";
    if (key === "transcript")
      return values.kind === "audio" || values.kind === "video";
  }
  return true;
}

export function fieldValueError(
  field: Field,
  value: unknown,
): string | undefined {
  if (!value || typeof value !== "string") return;
  if ((field.asset || field.url) && !isSafeReference(value, field.url))
    return field.url
      ? "Use a full HTTPS URL, such as https://example.com/profile."
      : "Use a relative assets/ path or a full HTTPS URL. Parent paths and executable URLs are not allowed.";
  if (field.assetKind && value.startsWith("assets/")) {
    const extension = value.slice(value.lastIndexOf(".")).toLowerCase();
    if (!assetExtensions[field.assetKind].includes(extension))
      return `Choose a ${field.assetKind} file: ${assetExtensions[field.assetKind].join(", ")}.`;
  }
}

/** Traverse only declared asset fields, leaving prose that mentions "assets/..." unchanged. */
export function mapAssetReferences(
  data: PortfolioData,
  map: (reference: string) => string,
): PortfolioData {
  function visit(field: Field, current: unknown): unknown {
    if (current === undefined) return undefined;
    if (field.asset && typeof current === "string")
      return current.startsWith("assets/") ? map(current) : current;
    if (field.kind === "array")
      return (current as unknown[]).map((value) => visit(field.item!, value));
    if (field.kind === "object")
      return Object.fromEntries(
        Object.entries(current as Record<string, unknown>).map(
          ([key, value]) => [key, visit(field.fields![key], value)],
        ),
      );
    return current;
  }
  return visit(portfolioSchema, data) as PortfolioData;
}

export function isSafeReference(value: string, externalOnly = false): boolean {
  if (!value) return true;
  if (/^https:\/\//i.test(value)) {
    try {
      const parsed = new URL(value);
      return (
        parsed.protocol === "https:" && !parsed.username && !parsed.password
      );
    } catch {
      return false;
    }
  }
  return (
    !externalOnly &&
    /^assets\/[a-zA-Z0-9_./ -]+$/.test(value) &&
    !value.split("/").some((part) => part === ".." || part === "." || !part) &&
    !value.includes("\\")
  );
}

export function validatePortfolio(
  value: unknown,
): asserts value is PortfolioData {
  const check = (field: Field, current: unknown, path: string, depth = 0) => {
    if (current === undefined && field.optional) return;
    if (depth > 16) throw new Error(`${path}: nesting is too deep.`);
    if (field.kind === "array") {
      if (!Array.isArray(current) || current.length > (field.maxItems ?? 500))
        throw new Error(
          `${path}: use an array with no more than ${field.maxItems ?? 500} entries.`,
        );
      const ids = new Set<string>();
      current.forEach((entry, index) => {
        check(field.item!, entry, `${path}[${index + 1}]`, depth + 1);
        if (entry && typeof entry === "object" && "id" in entry) {
          if (ids.has(entry.id))
            throw new Error(`${path}: each entry must have a unique ID.`);
          ids.add(entry.id);
        }
      });
    } else if (field.kind === "object") {
      if (!current || typeof current !== "object" || Array.isArray(current))
        throw new Error(`${path}: expected an object.`);
      const record = current as Record<string, unknown>;
      for (const key of Object.keys(record))
        if (
          !Object.hasOwn(field.fields!, key) ||
          ["__proto__", "constructor", "prototype"].includes(key)
        )
          throw new Error(`${path}.${key}: unrecognized field.`);
      for (const key of Object.keys(field.fields!))
        check(
          contextualField(field, key, record),
          record[key],
          `${path}.${key}`,
          depth + 1,
        );
    } else {
      if (typeof current !== field.kind)
        throw new Error(`${path}: expected ${field.kind}.`);
      if (
        typeof current === "number" &&
        (!Number.isFinite(current) ||
          current < (field.min ?? 0) ||
          current > (field.max ?? 9999))
      )
        throw new Error(
          `${path}: use a number between ${field.min ?? 0} and ${field.max ?? 9999}.`,
        );
      if (typeof current === "string") {
        if (current.length > 30_000)
          throw new Error(`${path}: text is too long.`);
        if (
          path.endsWith(".id") &&
          !(
            path.startsWith("Portfolio.textStyles[")
              ? /^[a-zA-Z0-9_-]{1,2000}$/
              : /^[a-zA-Z0-9_-]{1,100}$/
          ).test(current)
        )
          throw new Error(
            `${path}: IDs use letters, numbers, dashes, or underscores.`,
          );
        if (field.options && !field.options.includes(current))
          throw new Error(`${path}: select a supported option.`);
        const message = fieldValueError(field, current);
        if (message) throw new Error(`${path}: ${message}`);
      }
    }
  };
  check(portfolioSchema, value, "Portfolio");
  const order = (value as PortfolioData).sectionOrder;
  if (order) {
    const safeAnchor =
      /^(?:summary|work-history|university-projects|coursework|fun-facts|contact|custom-section-[a-zA-Z0-9_-]{1,100})$/;
    if (order.some((id) => !safeAnchor.test(id)))
      throw new Error("Portfolio.sectionOrder: use valid section anchors.");
    if (new Set(order).size !== order.length)
      throw new Error(
        "Portfolio.sectionOrder: each section may appear only once.",
      );
  }
  if ((value as PortfolioData).schemaVersion !== 1)
    throw new Error(
      "This portfolio format is not supported. Expected schema version 1.",
    );
}

export function createValue(field: Field): unknown {
  if (field.default !== undefined) return field.default;
  if (field.kind === "object")
    return Object.fromEntries(
      Object.entries(field.fields!)
        .filter(([, child]) => !child.optional)
        .map(([key, child]) => [
          key,
          key === "id" ? crypto.randomUUID() : createValue(child),
        ]),
    );
  if (field.kind === "array") return [];
  if (field.kind === "boolean") return false;
  if (field.kind === "number") return 0;
  return field.options?.[0] ?? "";
}

export function titleCase(key: string) {
  return key
    .replace(/([A-Z])/g, " $1")
    .replace(/^./, (first) => first.toUpperCase());
}
