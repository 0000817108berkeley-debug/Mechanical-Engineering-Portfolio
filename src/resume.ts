import type { PortfolioData, Resource } from "./types";
import { isPdfReference } from "./media";
import { withTextOrigin } from "./text/textOrigin";

type Profile = PortfolioData["profile"];
const bundledResume =
  /^(?:\.\/|\/)?assets\/resume\/sample-resume\.(?:pdf|png)(?:[?#]|$)/i;
const uploadedResume = /^(?:\.\/|\/)?assets\/uploads\//;

const resumeKind = (
  src: string,
  fallback: Resource["kind"],
): Resource["kind"] =>
  isPdfReference(src)
    ? "pdf"
    : /\.(?:png|jpe?g|webp|gif|svg)(?:[?#]|$)/i.test(src)
      ? "image"
      : fallback;

/** Only changing the document replaces its sample status; an image cover is independent. */
export function replaceResumeReference(
  profile: Profile,
  field: "src" | "preview",
  value: string,
): Profile {
  if (field === "preview" && !isPdfReference(value)) {
    // A legacy PDF cover can be the only reference to the actual document.
    // Preserve that resolved document before replacing or clearing its cover.
    const current = resolveResume(profile).resource;
    return { ...profile, resume: { ...current }, resumePreview: value };
  }
  return {
    ...profile,
    resumePreview: value,
    resume: {
      ...profile.resume,
      src: value,
      kind: resumeKind(value, profile.resume.kind),
      sample:
        value.trim() && !bundledResume.test(value.trim())
          ? false
          : profile.resume.sample,
    },
  };
}

/** A PDF selected as the cover is also the opened document; an image may be a custom cover. */
export function resolveResume(profile: Profile) {
  const previewSrc = profile.resumePreview.trim();
  const src = isPdfReference(previewSrc)
    ? previewSrc
    : profile.resume.src.trim();
  const kind = resumeKind(src, profile.resume.kind);
  const legacyUpload =
    isPdfReference(previewSrc) &&
    uploadedResume.test(previewSrc) &&
    previewSrc !== profile.resume.src.trim() &&
    bundledResume.test(profile.resume.src.trim());
  return {
    previewSrc: previewSrc || src,
    // Earlier uploads changed only resumePreview and left the bundled sample metadata.
    // Resolve that legacy pair at display time without changing saved or imported data.
    resource: withTextOrigin(
      {
        ...profile.resume,
        src,
        kind,
        sample: legacyUpload ? false : profile.resume.sample,
      },
      { path: "profile--resume" },
    ),
  };
}
