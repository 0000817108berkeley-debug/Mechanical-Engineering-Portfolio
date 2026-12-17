import { validateStaticSvg } from "./static-svg";

/** Browser-safe file checks shared by local/hosted uploads and archive preflight. */
export const FILE_LIMIT = 20 * 1024 * 1024;
export const allowedExtensions = new Set([
  ".svg",
  ".png",
  ".jpg",
  ".jpeg",
  ".webp",
  ".gif",
  ".pdf",
  ".mp3",
  ".wav",
  ".ogg",
  ".m4a",
  ".mp4",
  ".webm",
  ".pptx",
  ".glb",
  ".gltf",
  ".vtt",
]);

/** Only original bundled SVGs can bypass static artwork validation. */
export function validateAssetBytes(
  extension: string,
  bytes: Uint8Array,
  trustedSvg = false,
) {
  if (!bytes.length || bytes.length > FILE_LIMIT)
    throw new Error("Each file must be between 1 byte and 20 MB.");
  if (!allowedExtensions.has(extension))
    throw new Error(
      "Unsupported file. Use PNG, JPG, WebP, GIF, PDF, MP3, WAV, OGG, M4A, MP4, WebM, PPTX, GLB, GLTF, or WebVTT. Static SVG logos are also supported.",
    );
  const ascii = String.fromCharCode(...bytes.subarray(0, 16));
  const starts = (...header: number[]) =>
    header.every((byte, index) => bytes[index] === byte);
  const signatures: Record<string, boolean> = {
    ".png": starts(137, 80, 78, 71, 13, 10, 26, 10),
    ".jpg": starts(255, 216, 255),
    ".jpeg": starts(255, 216, 255),
    ".webp": ascii.startsWith("RIFF") && ascii.slice(8, 12) === "WEBP",
    ".gif": ascii.startsWith("GIF87a") || ascii.startsWith("GIF89a"),
    ".pdf": ascii.startsWith("%PDF-"),
    ".wav": ascii.startsWith("RIFF") && ascii.slice(8, 12) === "WAVE",
    ".mp3":
      ascii.startsWith("ID3") || (bytes[0] === 255 && (bytes[1] & 224) === 224),
    ".ogg": ascii.startsWith("OggS"),
    ".mp4": ascii.slice(4, 8) === "ftyp",
    ".m4a": ascii.slice(4, 8) === "ftyp",
    ".webm": starts(26, 69, 223, 163),
    ".pptx": ascii.startsWith("PK\x03\x04"),
    ".glb": ascii.startsWith("glTF"),
  };
  if (extension === ".vtt") {
    try {
      const text = new TextDecoder("utf-8", { fatal: true }).decode(bytes);
      if (!/^WEBVTT(?:[\t ]|\r\n|\r|\n)/.test(text)) throw new Error();
    } catch {
      throw new Error(
        "Invalid WebVTT file. Use UTF-8 text beginning with WEBVTT followed by a space or newline.",
      );
    }
  } else if (extension === ".gltf") {
    try {
      const gltf = JSON.parse(
        new TextDecoder("utf-8", { fatal: true }).decode(bytes),
      );
      if (!gltf.asset?.version) throw new Error();
    } catch {
      throw new Error("Invalid GLTF file.");
    }
  } else if (extension === ".svg") {
    if (!trustedSvg) {
      validateStaticSvg(bytes);
      return extension;
    }
    let valid = false;
    try {
      const text = new TextDecoder("utf-8", { fatal: true }).decode(bytes);
      const root = text.replace(
        /^\s*(?:<\?xml[\s\S]*?\?>\s*)?(?:<!--[\s\S]*?-->\s*)*(?:<!DOCTYPE\s+svg\b[^>]*>\s*)?/i,
        "",
      );
      valid = /^<svg(?:\s|\/?>)/.test(root);
    } catch {
      /* Invalid UTF-8 cannot be a trusted SVG. */
    }
    if (!valid)
      throw new Error("The file contents do not match its extension.");
  } else if (!signatures[extension])
    throw new Error("The file contents do not match its extension.");
  return extension;
}
