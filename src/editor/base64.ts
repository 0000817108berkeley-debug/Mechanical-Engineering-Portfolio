/** Decode directly into the final buffer, without Array.from's intermediate array. */
export function decodeBase64(encoded: string): Uint8Array<ArrayBuffer> {
  const binary = atob(encoded);
  const bytes = new Uint8Array(binary.length);
  for (let index = 0; index < binary.length; index++)
    bytes[index] = binary.charCodeAt(index);
  return bytes;
}

/** Native FileReader avoids large temporary JavaScript strings during browser exports. */
export async function blobAsBase64(blob: Blob): Promise<string> {
  if (typeof FileReader === "undefined") {
    // Portable fallback for non-DOM storage tests and environments without FileReader.
    const bytes = new Uint8Array(await blob.arrayBuffer());
    const chunks: string[] = [];
    for (let offset = 0; offset < bytes.length; offset += 32768)
      chunks.push(
        String.fromCharCode(...bytes.subarray(offset, offset + 32768)),
      );
    return btoa(chunks.join(""));
  }
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      const result = reader.result;
      if (typeof result !== "string" || !result.includes(","))
        reject(new Error("Could not read this file."));
      else resolve(result.slice(result.indexOf(",") + 1));
    };
    reader.onerror = () => reject(new Error("Could not read this file."));
    reader.onabort = () => reject(new Error("File reading was cancelled."));
    reader.readAsDataURL(blob);
  });
}
