/** Pages only reads public content; owner authentication stays on its own origin. */
export const PAGES_PUBLIC =
  import.meta.env.PROD &&
  import.meta.env.VITE_HOSTED_EDITOR !== "true" &&
  !!import.meta.env.VITE_PUBLIC_PORTFOLIO_ORIGIN;
export const PUBLIC_PORTFOLIO_ORIGIN = PAGES_PUBLIC
  ? (import.meta.env.VITE_PUBLIC_PORTFOLIO_ORIGIN || "").replace(/\/+$/, "")
  : "";
export const OWNER_EDITOR_URL = PAGES_PUBLIC
  ? import.meta.env.VITE_OWNER_EDITOR_URL ||
    `${PUBLIC_PORTFOLIO_ORIGIN}/?edit=1`
  : "";
