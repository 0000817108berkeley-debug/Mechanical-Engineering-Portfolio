import type { PortfolioData } from "../types";
import { mapAssetReferences, validatePortfolio } from "./schema";
import type { PortfolioArchive, PortfolioStorage } from "./storage";
import { authRequest, type HostedSession } from "./hosted-auth";
import { FILE_LIMIT, validateAssetBytes } from "../assets/validation";
import { blobAsBase64, decodeBase64 } from "./base64";

function localReferences(data: PortfolioData) {
  const references = new Set<string>();
  mapAssetReferences(data, (reference) => {
    if (reference.startsWith("assets/")) references.add(reference);
    return reference;
  });
  return references;
}
const ARCHIVE_LIMIT = 60 * 1024 * 1024;
const MIME_TYPES: Record<string, readonly string[]> = {
  png: ["image/png"],
  jpg: ["image/jpeg"],
  jpeg: ["image/jpeg"],
  webp: ["image/webp"],
  gif: ["image/gif"],
  svg: ["image/svg+xml"],
  pdf: ["application/pdf"],
  mp3: ["audio/mpeg", "audio/mp3"],
  wav: ["audio/wav", "audio/x-wav", "audio/wave"],
  ogg: ["audio/ogg", "application/ogg"],
  m4a: ["audio/mp4", "audio/x-m4a"],
  mp4: ["video/mp4", "application/mp4"],
  webm: ["video/webm", "audio/webm"],
  pptx: [
    "application/vnd.openxmlformats-officedocument.presentationml.presentation",
    "application/zip",
  ],
  glb: ["model/gltf-binary"],
  gltf: ["model/gltf+json", "application/json", "text/plain"],
  vtt: ["text/vtt", "text/plain"],
};
function extensionOf(reference: string) {
  return reference.slice(reference.lastIndexOf(".") + 1).toLowerCase();
}
function validateAsset(reference: string, bytes: Uint8Array) {
  try {
    validateAssetBytes(
      `.${extensionOf(reference)}`,
      bytes,
      !reference.startsWith("assets/uploads/"),
    );
  } catch (error) {
    throw new Error(
      `${error instanceof Error ? error.message : "Invalid asset."} (${reference})`,
    );
  }
}
async function readAsset(reference: string, remaining = ARCHIVE_LIMIT) {
  const response = await fetch(`/${reference}`, {
    cache: "no-store",
    credentials: "same-origin",
    redirect: "error",
  });
  const extension = extensionOf(reference);
  const mime = response.headers
    .get("content-type")
    ?.split(";")[0]
    .trim()
    .toLowerCase();
  if (
    response.status !== 200 ||
    !mime ||
    (!MIME_TYPES[extension]?.includes(mime) &&
      !(mime === "application/octet-stream" && extension !== "svg"))
  ) {
    await response.body?.cancel();
    throw new Error(
      `Could not read ${reference}. The file is missing or has an unexpected content type.`,
    );
  }
  const limit = Math.min(FILE_LIMIT, remaining);
  const length = Number(response.headers.get("content-length"));
  if (length > limit || !response.body) {
    await response.body?.cancel();
    throw new Error(
      "Portable archives support up to 60 MB of local media, with 20 MB per file.",
    );
  }
  const reader = response.body.getReader();
  const chunks: Uint8Array[] = [];
  let size = 0;
  try {
    while (true) {
      const chunk = await reader.read();
      if (chunk.done) break;
      size += chunk.value.length;
      if (size > limit) {
        await reader.cancel();
        throw new Error(
          "Portable archives support up to 60 MB of local media, with 20 MB per file.",
        );
      }
      chunks.push(chunk.value);
    }
  } finally {
    reader.releaseLock();
  }
  const bytes = new Uint8Array(size);
  let offset = 0;
  for (const chunk of chunks) {
    bytes.set(chunk, offset);
    offset += chunk.length;
  }
  validateAsset(reference, bytes);
  return bytes;
}
function validRevision(value: unknown): value is number {
  return typeof value === "number" && Number.isSafeInteger(value) && value >= 0;
}
export class HostedPortfolioStorage implements PortfolioStorage {
  readonly kind = "hosted" as const;
  private csrfToken = "";
  private revision = 0;
  private async request(path: string, init: RequestInit = {}) {
    const response = await fetch(path, {
      ...init,
      credentials: "same-origin",
      cache: "no-store",
      headers: {
        ...Object.fromEntries(new Headers(init.headers)),
        "X-CSRF-Token": this.csrfToken,
      },
    });
    if (!response.headers.get("content-type")?.includes("application/json"))
      throw new Error(
        "Unable to connect to portfolio storage. Please try again.",
      );
    const result = (await response.json()) as Record<string, unknown>;
    if (!result || typeof result !== "object" || Array.isArray(result))
      throw new Error("Portfolio storage returned an invalid response.");
    if (!response.ok)
      throw new Error(
        typeof result.error === "string"
          ? result.error
          : "The request could not be completed.",
      );
    return result;
  }
  async open() {
    const auth = await authRequest<HostedSession>("session");
    if (!auth.authenticated || !auth.csrfToken)
      throw new Error("Sign in to edit your portfolio.");
    this.csrfToken = auth.csrfToken;
    const result = await this.request("/api/portfolio");
    validatePortfolio(result.data);
    if (!validRevision(result.revision))
      throw new Error(
        "The saved portfolio revision could not be read. Please reopen the editor.",
      );
    this.revision = result.revision;
    return result.data;
  }
  async save(data: PortfolioData) {
    validatePortfolio(data);
    const result = await this.request("/api/portfolio", {
      method: "PUT",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ data, revision: this.revision }),
    });
    if (!validRevision(result.revision) || result.revision <= this.revision)
      throw new Error(
        "The save could not be confirmed. Reopen the editor to check the saved portfolio.",
      );
    this.revision = result.revision;
  }
  async upload(file: File) {
    if (!file.size || file.size > FILE_LIMIT)
      throw new Error("Choose a nonempty file no larger than 20 MB.");
    // Binary upload avoids simultaneous JSON/base64 copies on the server.
    const safeName = file.name.replace(/[^a-zA-Z0-9_. -]/g, "_");
    const result = await this.request("/api/upload", {
      method: "POST",
      headers: {
        "Content-Type": "application/octet-stream",
        "X-File-Name": safeName,
      },
      body: file,
    });
    if (
      typeof result.src !== "string" ||
      !/^assets\/uploads\/[a-zA-Z0-9_-]+\.[a-zA-Z0-9]+$/.test(result.src) ||
      extensionOf(result.src) !== extensionOf(safeName)
    )
      throw new Error(
        "The server did not return a valid uploaded file reference.",
      );
    return result.src;
  }
  async exportData(data: PortfolioData): Promise<PortfolioArchive> {
    validatePortfolio(data);
    const snapshot = structuredClone(data);
    const assets: Record<string, string> = {};
    let total = 0;
    for (const reference of localReferences(snapshot)) {
      const bytes = await readAsset(reference, ARCHIVE_LIMIT - total);
      total += bytes.length;
      assets[reference] = await blobAsBase64(new Blob([bytes]));
    }
    return { format: "kevin-yi-portfolio", version: 1, data: snapshot, assets };
  }
  async importData(value: unknown) {
    if (value && typeof value === "object" && "schemaVersion" in value) {
      validatePortfolio(value);
      return structuredClone(value);
    }
    const bundle = value as PortfolioArchive;
    if (
      !bundle ||
      bundle.format !== "kevin-yi-portfolio" ||
      bundle.version !== 1 ||
      !bundle.assets ||
      typeof bundle.assets !== "object" ||
      Array.isArray(bundle.assets)
    )
      throw new Error("Choose a supported portfolio archive.");
    validatePortfolio(bundle.data);
    const data = structuredClone(bundle.data);
    const references = localReferences(data);
    const decoded = new Map<string, Uint8Array<ArrayBuffer>>();
    let total = 0;
    for (const reference of references) {
      const encoded = bundle.assets[reference];
      if (
        typeof encoded !== "string" ||
        !/^[A-Za-z0-9+/]*={0,2}$/.test(encoded) ||
        encoded.length % 4
      )
        throw new Error(`Missing or invalid archived asset: ${reference}`);
      const size =
        (encoded.length / 4) * 3 -
        (encoded.endsWith("==") ? 2 : encoded.endsWith("=") ? 1 : 0);
      total += size;
      if (!size || size > FILE_LIMIT || total > ARCHIVE_LIMIT)
        throw new Error("The archive exceeds the portable media limits.");
      const bytes = decodeBase64(encoded);
      validateAsset(reference, bytes);
      const name = reference.split("/").pop()!;
      if (
        (!/\.svg$/i.test(reference) ||
          reference.startsWith("assets/uploads/")) &&
        (!/^[a-zA-Z0-9_. -]{1,180}$/.test(name) || name.includes(".."))
      )
        throw new Error(
          `The archived filename cannot be uploaded: ${reference}`,
        );
      decoded.set(reference, bytes);
    }
    const replacements = new Map<string, string>();
    for (const reference of references) {
      const bytes = decoded.get(reference)!;
      if (
        /\.svg$/i.test(reference) &&
        !reference.startsWith("assets/uploads/")
      ) {
        const trusted = await readAsset(reference);
        if (
          trusted.length !== bytes.length ||
          trusted.some((byte, index) => byte !== bytes[index])
        )
          throw new Error(
            "Only the original bundled SVG assets can be restored from an archive.",
          );
        replacements.set(reference, reference);
        decoded.delete(reference);
      }
    }
    // All archive content and trusted SVGs have passed validation before the
    // first write. A transport failure may leave staged uploads; deleting them
    // would be unsafe because content-addressed files can already be in use.
    for (const [reference, bytes] of decoded) {
      if (!replacements.has(reference))
        replacements.set(
          reference,
          await this.upload(new File([bytes], reference.split("/").pop()!)),
        );
      decoded.delete(reference);
    }
    const imported = mapAssetReferences(
      data,
      (reference) => replacements.get(reference) ?? reference,
    );
    validatePortfolio(imported);
    return imported;
  }
}
