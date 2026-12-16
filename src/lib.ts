import type { Item } from "./types";
import { PUBLIC_PORTFOLIO_ORIGIN } from "./public-config";

/** Public asset paths are relative so a repository subdirectory works on GitHub Pages. */
export const asset = (path: string) => {
  if (/^(https?:|blob:)/i.test(path)) return path;
  const relative = path.replace(/^\/+/, "");
  // Rendering support belongs to this build. Portfolio media comes from the
  // public API so new uploads appear without rebuilding the Pages frontend.
  if (
    PUBLIC_PORTFOLIO_ORIGIN &&
    relative.startsWith("assets/") &&
    !/^assets\/(?:pdfjs|system)\//.test(relative)
  ) {
    return `${PUBLIC_PORTFOLIO_ORIGIN}/api/public-assets/${relative}`;
  }
  return `${import.meta.env.BASE_URL}${relative}`;
};

/** Cross-origin anchors need the backend's attachment response to download. */
export const downloadAsset = (path: string) => {
  const reference = asset(path);
  if (
    PUBLIC_PORTFOLIO_ORIGIN &&
    reference.startsWith(`${PUBLIC_PORTFOLIO_ORIGIN}/api/public-assets/assets/`)
  ) {
    const url = new URL(reference);
    url.searchParams.set("download", "1");
    return url.href;
  }
  return reference;
};
export const visible = <T extends Item>(items: T[], showSamples: boolean) =>
  items.filter((item) => !item.hidden && (showSamples || !item.sample));
export const isPlaceholder = (text: string) =>
  /^(sample|placeholder|illustrative)[:\s—–-]/i.test(text);
export const readable = (text: string, showSamples: boolean) =>
  showSamples || !isPlaceholder(text) ? text : "";
