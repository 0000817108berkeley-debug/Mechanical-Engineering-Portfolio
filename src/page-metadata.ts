import type { PortfolioData } from "./types";
import { shouldUseImagePlaceholder } from "./media";
import { resolveResume } from "./resume";

const escapeHtml = (value: string) =>
  value.replace(
    /[&<>"']/g,
    (character) =>
      ({
        "&": "&amp;",
        "<": "&lt;",
        ">": "&gt;",
        '"': "&quot;",
        "'": "&#39;",
      })[character]!,
  );

/** Shared by static builds and hosted responses; uses only currently visible media. */
export function portfolioPriorityImages(data: PortfolioData, base = "./") {
  const href = (reference: string) =>
    /^https:\/\//i.test(reference)
      ? reference
      : `${base.endsWith("/") ? base : `${base}/`}${reference.replace(/^\/+/, "")}`;
  const images: { href: string; media?: string; fetchpriority?: string }[] = [];
  const { photo } = data.profile;
  const { resource: resume, previewSrc: preview } = resolveResume(data.profile);
  if (
    !resume.hidden &&
    (data.settings.showPlaceholders || !resume.sample) &&
    !/\.pdf(?:[?#]|$)/i.test(preview) &&
    !shouldUseImagePlaceholder(preview, !!resume.sample)
  ) {
    images.push({ href: href(preview), fetchpriority: "high" });
  }
  if (
    !photo.hidden &&
    (data.settings.showPlaceholders || !photo.sample) &&
    !shouldUseImagePlaceholder(photo.src, !!photo.sample)
  ) {
    images.push({ href: href(photo.src), media: "(min-width: 601px)" });
  }
  return images;
}

/** Replace only portfolio-owned metadata; leave scripts, styles, and font hints intact. */
export function applyPortfolioDocumentHead(
  html: string,
  data: PortfolioData,
  base = "./",
) {
  const title = `${data.profile.name} | ${data.profile.discipline}`;
  const description = `${data.profile.name} — ${data.profile.discipline} at ${data.profile.university}. Projects, work experience, and more.`;
  const tags = [
    `<title data-portfolio-head>${escapeHtml(title)}</title>`,
    `<meta data-portfolio-head name="description" content="${escapeHtml(description)}">`,
    `<meta data-portfolio-head property="og:type" content="website">`,
    `<meta data-portfolio-head property="og:title" content="${escapeHtml(title)}">`,
    `<meta data-portfolio-head property="og:description" content="${escapeHtml(description)}">`,
    ...portfolioPriorityImages(data, base).map(
      (image) =>
        `<link data-portfolio-head rel="preload" as="image" href="${escapeHtml(image.href)}"${image.fetchpriority ? ` fetchpriority="${image.fetchpriority}"` : ""}${image.media ? ` media="${image.media}"` : ""}>`,
    ),
  ].join("\n");
  const clean = html
    .replace(/<title\b[^>]*>[\s\S]*?<\/title\s*>/gi, "")
    .replace(/<(?:meta|link)\b[^>]*>/gi, (tag) => {
      const owned = /\bdata-portfolio-head(?:\s|=|\/?>)/i.test(tag);
      const descriptionMeta =
        /^<meta\b/i.test(tag) && /\bname\s*=\s*(["'])description\1/i.test(tag);
      const openGraphMeta =
        /^<meta\b/i.test(tag) &&
        /\bproperty\s*=\s*(["'])og:(?:type|title|description)\1/i.test(tag);
      return owned || descriptionMeta || openGraphMeta ? "" : tag;
    });
  return clean.replace(/<\/head\s*>/i, () => `${tags}\n</head>`);
}
