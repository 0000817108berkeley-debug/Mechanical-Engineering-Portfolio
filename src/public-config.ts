/** Configured viewers only read public content; editing stays on the owner origin. */
export const PAGES_PUBLIC =
  import.meta.env.VITE_HOSTED_EDITOR !== "true" &&
  !!import.meta.env.VITE_PUBLIC_PORTFOLIO_ORIGIN;
export const LOCAL_SHARED_VIEW = import.meta.env.DEV && PAGES_PUBLIC;
export const PUBLIC_PORTFOLIO_ORIGIN = PAGES_PUBLIC
  ? (import.meta.env.VITE_PUBLIC_PORTFOLIO_ORIGIN || "").replace(/\/+$/, "")
  : "";
export const OWNER_EDITOR_URL = PAGES_PUBLIC
  ? import.meta.env.VITE_OWNER_EDITOR_URL ||
    `${PUBLIC_PORTFOLIO_ORIGIN}/?edit=1`
  : "";
export const PUBLIC_SITE_URL = import.meta.env.VITE_PUBLIC_SITE_URL || "";
export const LOCAL_PREVIEW_URL = import.meta.env.VITE_LOCAL_PREVIEW_URL || "";
