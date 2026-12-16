import type { Buffer } from "node:buffer";
import path from "node:path";
import { validateAssetBytes } from "../src/assets/validation";
export { allowedExtensions } from "../src/assets/validation";

export function checkAsset(name: string, bytes: Buffer, trustedSvg = false) {
  if (!/^[a-zA-Z0-9_. -]{1,180}$/.test(name) || name.includes(".."))
    throw new Error(
      "Use a simple filename without directories or traversal characters.",
    );
  return validateAssetBytes(
    path.extname(name).toLowerCase(),
    bytes,
    trustedSvg,
  );
}
