/** Read-only content audit. Uses the same schema as Developer Mode without starting a server. */
import { createHash } from "node:crypto";
import { createReadStream, promises as fs } from "node:fs";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import {
  portfolioSchema,
  validatePortfolio,
  type Field,
} from "../src/editor/schema";
import type { PortfolioData } from "../src/types";

export interface AuditIssue {
  severity: "error" | "warning";
  code: string;
  field: string;
  message: string;
}
export interface SampleAsset {
  path: string;
  sha256: string;
  source:
    | "original illustration"
    | "original sample document"
    | "original sample media"
    | "stock photograph"
    | "placeholder wordmark";
}
export interface AuditOptions {
  publicRoot: string;
  sampleAssets?: SampleAsset[];
  forPublish?: boolean;
}
export interface AuditReport {
  issues: AuditIssue[];
  stats: {
    localReferences: number;
    uniqueLocalFiles: number;
    localBytes: number;
    externalReferences: number;
    sampleAssets: number;
    samplesEnabled: boolean;
  };
}
interface AssetReference {
  value: string;
  field: string;
  sample: boolean;
  kind?: string;
}
const imageExtensions = new Set([
  ".png",
  ".jpg",
  ".jpeg",
  ".webp",
  ".gif",
  ".svg",
  ".avif",
]);
const mediaExtensions: Record<string, Set<string>> = {
  image: imageExtensions,
  thumbnail: new Set([...imageExtensions, ".pdf"]),
  pdf: new Set([".pdf"]),
  audio: new Set([".mp3", ".wav", ".ogg", ".oga", ".m4a", ".aac", ".flac"]),
  video: new Set([".mp4", ".webm", ".ogv"]),
  captions: new Set([".vtt"]),
};

/** A lexical check plus a realpath check prevents following a symlink outside public/. */
export function isInside(directory: string, target: string): boolean {
  const relative = path.relative(directory, target);
  return (
    relative !== "" &&
    !path.isAbsolute(relative) &&
    relative !== ".." &&
    !relative.startsWith(`..${path.sep}`)
  );
}

function sampleScope(
  record: Record<string, unknown>,
  inherited: boolean,
  key: string,
): boolean {
  if (inherited || record.sample === true) return true;
  if (key === "cover") return record.coverSample === true;
  if (key === "thumbnail") return record.thumbnailSample === true;
  if (key === "logo") return record.logoSample === true;
  if (key === "universityLogo") return record.universityLogoSample === true;
  if (key === "resumePreview")
    return (
      (record.resume as Record<string, unknown> | undefined)?.sample === true
    );
  return false;
}

/** Walk schema fields instead of treating arbitrary prose beginning with assets/ as a file. */
function assetReferences(data: PortfolioData): AssetReference[] {
  const references: AssetReference[] = [];
  function visit(
    field: Field,
    value: unknown,
    location: string,
    inheritedSample = false,
  ): void {
    if (value === undefined) return;
    if (field.kind === "array") {
      (value as unknown[]).forEach((entry, index) =>
        visit(field.item!, entry, `${location}[${index}]`, inheritedSample),
      );
    } else if (field.kind === "object") {
      const record = value as Record<string, unknown>;
      const scope = inheritedSample || record.sample === true;
      for (const [key, child] of Object.entries(field.fields!)) {
        const childValue = record[key];
        if (child.asset && typeof childValue === "string") {
          let kind: string | undefined = child.assetKind;
          if (key === "src")
            kind =
              typeof record.kind === "string"
                ? record.kind
                : typeof record.type === "string"
                  ? record.type
                  : "alt" in record
                    ? "image"
                    : undefined;
          if (["cover", "logo", "universityLogo"].includes(key)) kind = "image";
          if (["audio", "video"].includes(key)) kind = key;
          references.push({
            value: childValue,
            field: `${location}.${key}`,
            sample: sampleScope(record, scope, key),
            kind,
          });
        } else {
          visit(child, childValue, `${location}.${key}`, scope);
        }
      }
    }
  }
  visit(portfolioSchema, data, "portfolio");
  return references;
}

/** Titles are shown verbatim, unlike placeholder-prefixed description prose. */
function unmarkedSampleLabels(
  value: unknown,
  location = "portfolio",
  inheritedSample = false,
): string[] {
  if (Array.isArray(value))
    return value.flatMap((item, index) =>
      unmarkedSampleLabels(item, `${location}[${index}]`, inheritedSample),
    );
  if (!value || typeof value !== "object") return [];
  const record = value as Record<string, unknown>;
  const sample = inheritedSample || record.sample === true;
  const labels =
    !sample && "id" in record
      ? ["title", "name", "code"]
          .filter(
            (key) =>
              typeof record[key] === "string" &&
              /^(sample|placeholder|illustrative)(?:$|[\s:—–-])/i.test(
                record[key] as string,
              ),
          )
          .map((key) => `${location}.${key}`)
      : [];
  return [
    ...labels,
    ...Object.entries(record).flatMap(([key, child]) =>
      unmarkedSampleLabels(child, `${location}.${key}`, sample),
    ),
  ];
}

export async function auditContent(
  value: unknown,
  options: AuditOptions,
): Promise<AuditReport> {
  const issues: AuditIssue[] = [];
  const stats = {
    localReferences: 0,
    uniqueLocalFiles: 0,
    localBytes: 0,
    externalReferences: 0,
    sampleAssets: 0,
    samplesEnabled: false,
  };
  const issue = (
    severity: AuditIssue["severity"],
    code: string,
    field: string,
    message: string,
  ) => issues.push({ severity, code, field, message });
  try {
    validatePortfolio(value);
  } catch (error) {
    issue(
      "error",
      "SCHEMA",
      "portfolio",
      error instanceof Error ? error.message : String(error),
    );
    return { issues, stats };
  }
  const data = value;
  for (const field of unmarkedSampleLabels(data))
    issue(
      "error",
      "UNMARKED_SAMPLE_LABEL",
      field,
      "This displayed label identifies sample content. Mark its entry as a placeholder or replace the label with verified content.",
    );
  stats.samplesEnabled = data.settings.showPlaceholders;
  if (stats.samplesEnabled)
    issue(
      options.forPublish ? "error" : "warning",
      "SAMPLES_ENABLED",
      "portfolio.settings.showPlaceholders",
      options.forPublish
        ? "Disable placeholder display before the publish-readiness check can pass."
        : "Placeholder display is intentionally enabled. Turn it off when reviewing the finished portfolio.",
    );

  let realPublicRoot: string;
  try {
    realPublicRoot = await fs.realpath(options.publicRoot);
  } catch {
    issue(
      "error",
      "PUBLIC_ROOT",
      options.publicRoot,
      "The public asset directory does not exist.",
    );
    return { issues, stats };
  }
  const samplesByHash = new Map(
    (options.sampleAssets ?? []).map((sample) => [sample.sha256, sample]),
  );
  const files = new Map<string, { bytes: number; sample?: SampleAsset }>();
  const failed = new Map<string, { code: string; message: string }>();
  const references = assetReferences(data);
  for (const reference of references) {
    if (!reference.value) continue; // An empty optional field is valid while authoring.
    if (/^https:\/\//i.test(reference.value)) {
      stats.externalReferences++;
      continue; // The audit is deliberately offline; it cannot validate remote availability.
    }
    stats.localReferences++;
    const destination = path.resolve(options.publicRoot, reference.value);
    if (!isInside(path.resolve(options.publicRoot), destination)) {
      issue(
        "error",
        "PATH_ESCAPE",
        reference.field,
        "The asset path resolves outside public/.",
      );
      continue;
    }
    if (!files.has(destination) && !failed.has(destination)) {
      try {
        const realDestination = await fs.realpath(destination);
        if (!isInside(realPublicRoot, realDestination)) {
          failed.set(destination, {
            code: "PATH_ESCAPE",
            message: "This asset resolves through a symlink outside public/.",
          });
        } else {
          const stat = await fs.stat(realDestination);
          if (!stat.isFile())
            failed.set(destination, {
              code: "NOT_FILE",
              message:
                "The reference points to a directory rather than a file.",
            });
          else if (stat.size === 0)
            failed.set(destination, {
              code: "EMPTY_FILE",
              message: "The referenced file is empty.",
            });
          else {
            const digest = createHash("sha256");
            for await (const chunk of createReadStream(realDestination))
              digest.update(chunk);
            const hash = digest.digest("hex");
            files.set(destination, {
              bytes: stat.size,
              sample: samplesByHash.get(hash),
            });
            if (stat.size > 10 * 1024 * 1024)
              issue(
                "warning",
                "LARGE_ASSET",
                reference.field,
                "This file exceeds 10 MB. Consider a compressed preview for faster viewing.",
              );
          }
        }
      } catch (error) {
        failed.set(destination, {
          code: "MISSING_ASSET",
          message: `Cannot read ${reference.value}: ${(error as NodeJS.ErrnoException).code ?? "unavailable"}.`,
        });
      }
    }
    const failure = failed.get(destination);
    if (failure) {
      issue("error", failure.code, reference.field, failure.message);
      continue;
    }
    const file = files.get(destination)!;
    if (file.sample && !reference.sample)
      issue(
        "error",
        "UNMARKED_SAMPLE",
        reference.field,
        `This file matches the supplied ${file.sample.source}; mark the item or this asset as a placeholder, or replace the file.`,
      );
    const accepted = reference.kind && mediaExtensions[reference.kind];
    if (accepted && !accepted.has(path.extname(reference.value).toLowerCase()))
      issue(
        "error",
        "VIEWER_FORMAT",
        reference.field,
        `The ${reference.kind} viewer does not match the file extension. Use a compatible preview or change the resource kind.`,
      );
  }
  stats.uniqueLocalFiles = files.size;
  for (const file of files.values()) {
    stats.localBytes += file.bytes;
    if (file.sample) stats.sampleAssets++;
  }

  const rootSocial = (url: string) =>
    /^https:\/\/(www\.)?(linkedin\.com|github\.com|youtube\.com)\/?$/i.test(
      url,
    );
  if (
    !data.profile.linksSample &&
    [data.profile.linkedin, data.profile.github].some(rootSocial)
  )
    issue(
      "error",
      "UNMARKED_SAMPLE_LINK",
      "portfolio.profile.linksSample",
      "A social link still points to the service homepage. Mark the links as placeholders or enter your profile URLs.",
    );
  if (
    !data.contact.sample &&
    (/@example\.(com|net|org)$/i.test(data.contact.email) ||
      /\b555\b/.test(data.contact.phone) ||
      [data.contact.linkedin, data.contact.youtube].some(rootSocial))
  )
    issue(
      "error",
      "UNMARKED_SAMPLE_CONTACT",
      "portfolio.contact.sample",
      "Contact details still include an example address, fictional phone number, or service homepage. Mark them as placeholders or replace them.",
    );
  if (stats.externalReferences)
    issue(
      "warning",
      "EXTERNAL_ASSETS",
      "portfolio",
      `${stats.externalReferences} external asset reference(s) were not fetched. Confirm they are publicly accessible before publishing.`,
    );
  return { issues, stats };
}

async function main() {
  const arguments_ = process.argv.slice(2);
  const accepted = new Set(["--for-publish", "--json"]);
  if (arguments_.some((argument) => !accepted.has(argument)))
    throw new Error(
      "Usage: node --import tsx scripts/check-content.ts [--for-publish] [--json]",
    );
  const root = fileURLToPath(new URL("../", import.meta.url));
  const content = JSON.parse(
    await fs.readFile(path.join(root, "src/content/portfolio.json"), "utf8"),
  );
  const manifest = JSON.parse(
    await fs.readFile(path.join(root, "scripts/sample-assets.json"), "utf8"),
  ) as { assets: SampleAsset[] };
  const report = await auditContent(content, {
    publicRoot: path.join(root, "public"),
    sampleAssets: manifest.assets,
    forPublish: arguments_.includes("--for-publish"),
  });
  if (arguments_.includes("--json"))
    console.log(JSON.stringify(report, null, 2));
  else {
    for (const issue of report.issues)
      console.log(
        `${issue.severity.toUpperCase()} [${issue.code}] ${issue.field}: ${issue.message}`,
      );
    const errors = report.issues.filter(
      (issue) => issue.severity === "error",
    ).length;
    console.log(
      `Content audit: ${errors ? "FAILED" : "PASSED"} · ${report.stats.localReferences} local references · ${report.stats.uniqueLocalFiles} files · ${(report.stats.localBytes / 1024 / 1024).toFixed(2)} MB · ${errors} error(s).`,
    );
    console.log(
      "Read-only check. It does not edit files, test external URLs, remove hidden assets, or publish the site.",
    );
  }
  process.exitCode = report.issues.some((issue) => issue.severity === "error")
    ? 1
    : 0;
}
if (
  process.argv[1] &&
  import.meta.url === pathToFileURL(path.resolve(process.argv[1])).href
) {
  main().catch((error) => {
    console.error(error instanceof Error ? error.message : String(error));
    process.exitCode = 1;
  });
}
