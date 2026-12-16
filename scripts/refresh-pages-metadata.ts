import { appendFile, readFile, writeFile } from "node:fs/promises";
import { pathToFileURL } from "node:url";
import { applyPortfolioDocumentHead } from "../src/page-metadata";
import { validatePortfolio } from "../src/editor/schema";

/** Update only the built document; saved content and repository JSON stay untouched. */
export async function refreshPagesMetadata({
  origin,
  indexFile = "dist/index.html",
  summaryFile,
  fetchImpl = fetch,
}: {
  origin: string;
  indexFile?: string;
  summaryFile?: string;
  fetchImpl?: typeof fetch;
}) {
  const url = new URL(origin);
  if (url.protocol !== "https:" || url.username || url.password) {
    throw new Error(
      "The public portfolio origin must be an HTTPS address without credentials.",
    );
  }
  const publicOrigin = url.origin;
  const response = await fetchImpl(`${publicOrigin}/api/portfolio`, {
    credentials: "omit",
    signal: AbortSignal.timeout(30_000),
    headers: { Accept: "application/json" },
  });
  if (!response.ok) {
    throw new Error(`Public portfolio request failed (${response.status}).`);
  }
  const snapshot = await response.json();
  if (!snapshot || typeof snapshot !== "object") {
    throw new Error("Public portfolio response is invalid.");
  }
  validatePortfolio(snapshot.data);
  if (!Number.isSafeInteger(snapshot.revision) || snapshot.revision < 0) {
    throw new Error("Public portfolio revision is invalid.");
  }
  const html = await readFile(indexFile, "utf8");
  if (!/<\/head\s*>/i.test(html)) {
    throw new Error(
      "The built portfolio document is missing its head element.",
    );
  }
  const metadata = applyPortfolioDocumentHead(
    html,
    snapshot.data,
    `${publicOrigin}/api/public-assets/`,
  );
  // JSON/media requests share this public origin; no credentials are requested.
  const output = metadata.replace(
    /<\/head\s*>/i,
    `<link data-portfolio-head rel="preconnect" href="${publicOrigin}" crossorigin>\n</head>`,
  );
  await writeFile(indexFile, output);
  if (summaryFile) {
    await appendFile(
      summaryFile,
      `Public metadata generated from saved portfolio revision ${snapshot.revision}.\n`,
    );
  }
  return { revision: snapshot.revision as number };
}

if (
  process.argv[1] &&
  import.meta.url === pathToFileURL(process.argv[1]).href
) {
  const origin = process.env.VITE_PUBLIC_PORTFOLIO_ORIGIN;
  if (!origin) throw new Error("VITE_PUBLIC_PORTFOLIO_ORIGIN is required.");
  await refreshPagesMetadata({
    origin,
    summaryFile: process.env.GITHUB_STEP_SUMMARY,
  });
}
