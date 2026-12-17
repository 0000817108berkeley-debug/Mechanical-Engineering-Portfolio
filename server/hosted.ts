import { Buffer } from "node:buffer";
import initialData from "../src/content/portfolio.json";
import { isSafeReference, validatePortfolio } from "../src/editor/schema";
import { checkAsset } from "./asset-validation";
import { FILE_LIMIT } from "../src/assets/validation";
import {
  handleAuth,
  requireOwner,
  HttpError,
  json,
  readBody,
  readBytes,
  now,
  digest,
} from "./hosted-auth";
import type { HostedEnv } from "./hosted-types";
import { applyPortfolioDocumentHead } from "../src/page-metadata";

declare const __PORTFOLIO_DOCUMENT__: string;
declare const __PORTFOLIO_ASSET_LENGTHS__: Record<string, number> | undefined;
const productionDocument =
  typeof __PORTFOLIO_DOCUMENT__ === "string"
    ? __PORTFOLIO_DOCUMENT__
    : undefined;
const bundledAssetLengths =
  typeof __PORTFOLIO_ASSET_LENGTHS__ === "object"
    ? __PORTFOLIO_ASSET_LENGTHS__
    : undefined;

const MIME: Record<string, string> = {
  svg: "image/svg+xml",
  png: "image/png",
  jpg: "image/jpeg",
  jpeg: "image/jpeg",
  webp: "image/webp",
  gif: "image/gif",
  pdf: "application/pdf",
  mp3: "audio/mpeg",
  wav: "audio/wav",
  ogg: "audio/ogg",
  m4a: "audio/mp4",
  mp4: "video/mp4",
  webm: "video/webm",
  pptx: "application/vnd.openxmlformats-officedocument.presentationml.presentation",
  glb: "model/gltf-binary",
  gltf: "model/gltf+json",
  vtt: "text/vtt; charset=utf-8",
};
let initialEtag: string | undefined;
const PUBLIC_ASSET_PREFIX = "/api/public-assets/";
const PUBLIC_READ_METHODS = new Set(["GET", "HEAD", "OPTIONS"]);
const PUBLIC_READ_HEADERS = new Set([
  "range",
  "if-range",
  "if-none-match",
  "if-modified-since",
]);

/** GET/HEAD cache validation uses weak comparison (RFC 9110, section 13.1.2). */
function matchesIfNoneMatch(value: string | null, etag: string) {
  if (!value) return false;
  if (value.trim() === "*") return true;
  const current = etag.replace(/^W\//, "");
  // A comma inside an opaque quoted tag is not a list separator. Backslashes
  // are literal ETag characters, not quoted-string escapes.
  const tag = /(?:W\/)?("[\x21\x23-\x7e\x80-\xff]*")/y;
  let position = 0;
  let matched = false;
  while (position < value.length) {
    while (position < value.length && /[ \t,]/.test(value[position]))
      position++;
    if (position === value.length) break;
    tag.lastIndex = position;
    const entry = tag.exec(value);
    if (!entry) return false;
    matched ||= entry[1] === current;
    position = tag.lastIndex;
    while (position < value.length && /[ \t]/.test(value[position])) position++;
    if (position < value.length && value[position] !== ",") return false;
  }
  return matched;
}

function publicReadRoute(url: URL) {
  return (
    url.pathname === "/api/portfolio" ||
    url.pathname.startsWith(PUBLIC_ASSET_PREFIX)
  );
}

function publicReadOrigin(request: Request, env: HostedEnv) {
  const origin = request.headers.get("Origin");
  if (!origin || new URL(request.url).origin !== env.SITE_ORIGIN)
    return undefined;
  try {
    const parsed = new URL(origin);
    // Compare canonical origins exactly. Paths, credentials, aliases and wildcard
    // configuration cannot turn a local preview into a broader read allowance.
    if (parsed.origin !== origin) return undefined;
    if (origin === env.PUBLIC_SITE_ORIGIN && parsed.protocol === "https:")
      return origin;
    if (
      parsed.protocol === "http:" &&
      (parsed.hostname === "127.0.0.1" || parsed.hostname === "localhost") &&
      env.PUBLIC_PREVIEW_ORIGINS?.split(",").some(
        (configured) => configured.trim() === origin,
      )
    )
      return origin;
    return undefined;
  } catch {
    return undefined;
  }
}

function publicReadHeaders(
  request: Request,
  env: HostedEnv,
  response: Response,
) {
  if (
    !PUBLIC_READ_METHODS.has(request.method) ||
    !publicReadRoute(new URL(request.url))
  )
    return response;
  const headers = new Headers(response.headers);
  const vary = new Set(
    (headers.get("Vary") ?? "")
      .split(",")
      .map((value) => value.trim())
      .filter(Boolean),
  );
  vary.add("Origin");
  headers.set("Vary", [...vary].join(", "));
  // The bridge is anonymous even if an upstream static response has CORS headers.
  headers.delete("Access-Control-Allow-Origin");
  headers.delete("Access-Control-Allow-Credentials");
  const origin = publicReadOrigin(request, env);
  if (origin) {
    headers.set("Access-Control-Allow-Origin", origin);
    headers.set(
      "Access-Control-Expose-Headers",
      "Accept-Ranges, Content-Range, ETag, Content-Length, Content-Type, Content-Disposition",
    );
  }
  return new Response(response.body, {
    status: response.status,
    statusText: response.statusText,
    headers,
  });
}

function publicAssetReference(url: URL) {
  let reference: string;
  try {
    reference = decodeURIComponent(
      url.pathname.slice(PUBLIC_ASSET_PREFIX.length),
    );
  } catch {
    throw new HttpError(404, "The requested file was not found.");
  }
  if (
    !reference.startsWith("assets/") ||
    !isSafeReference(reference) ||
    [...url.searchParams].some(
      ([key, value]) => key !== "download" || value !== "1",
    ) ||
    url.searchParams.getAll("download").length > 1
  )
    throw new HttpError(404, "The requested file was not found.");
  return reference;
}

/** Some static bindings ignore Range. Slice their full response without buffering it. */
function bundledRangeResponse(request: Request, response: Response) {
  if (response.status !== 200) return response;
  const range = request.headers.get("Range");
  const length = response.headers.get("Content-Length");
  const encoding = response.headers.get("Content-Encoding");
  if (encoding && encoding !== "identity") return response;
  // This is reached only after the R2 lookup and validated bundled fallback.
  // An explicit upstream header always wins over the deployment's size map.
  const size =
    length === null
      ? bundledAssetLengths?.[decodeURIComponent(new URL(request.url).pathname)]
      : /^\d+$/.test(length)
        ? Number(length)
        : undefined;
  if (size === undefined || !Number.isSafeInteger(size) || size < 0)
    return response;
  const fullResponse = () => {
    if (length !== null && response.headers.get("Accept-Ranges") === "bytes")
      return response;
    const headers = new Headers(response.headers);
    headers.set("Accept-Ranges", "bytes");
    if (length === null) headers.set("Content-Length", String(size));
    // Preserve the original body/known-length stream on complete responses.
    return new Response(response.body, {
      status: response.status,
      statusText: response.statusText,
      headers,
    });
  };
  if (!range) return fullResponse();
  const match = /^bytes=(\d*)-(\d*)$/.exec(range.trim());
  if (!match) return fullResponse(); // Unsupported/multipart ranges may be ignored.
  const ifRange = request.headers.get("If-Range");
  if (ifRange) {
    const modified = Date.parse(response.headers.get("Last-Modified") ?? "");
    const date = Date.parse(ifRange);
    const matches = ifRange.startsWith('"')
      ? ifRange === response.headers.get("ETag")
      : !ifRange.startsWith("W/") &&
        Number.isFinite(modified) &&
        Number.isFinite(date) &&
        modified <= date;
    if (!matches) return fullResponse();
  }
  const start = match[1]
    ? Number(match[1])
    : Math.max(0, size - Number(match[2]));
  const end =
    match[1] && match[2] ? Math.min(Number(match[2]), size - 1) : size - 1;
  const headers = new Headers(response.headers);
  headers.set("Accept-Ranges", "bytes");
  if (
    (!match[1] && !match[2]) ||
    !Number.isSafeInteger(start) ||
    !Number.isSafeInteger(end) ||
    start > end ||
    start >= size
  ) {
    void response.body?.cancel().catch(() => undefined);
    headers.set("Content-Range", `bytes */${size}`);
    headers.set("Content-Length", "0");
    return new Response(null, { status: 416, headers });
  }
  const count = end - start + 1;
  headers.set("Content-Range", `bytes ${start}-${end}/${size}`);
  headers.set("Content-Length", String(count));
  if (request.method === "HEAD") {
    void response.body?.cancel().catch(() => undefined);
    return new Response(null, { status: 206, headers });
  }
  if (!response.body) return response;
  const reader = response.body.getReader();
  let offset = 0;
  let finished = false;
  const cancelReader = async (reason?: unknown) => {
    if (finished) return;
    finished = true;
    try {
      await reader.cancel(reason);
    } finally {
      reader.releaseLock();
    }
  };
  const body = new ReadableStream<Uint8Array>({
    async pull(controller) {
      try {
        while (true) {
          const { done, value } = await reader.read();
          if (finished) return;
          if (done)
            throw new Error(
              "The requested file ended before its declared byte range.",
            );
          const from = Math.max(0, start - offset);
          const to = Math.min(value.length, end + 1 - offset);
          offset += value.length;
          if (to > from) controller.enqueue(value.subarray(from, to));
          if (offset > end) {
            controller.close();
            await cancelReader().catch(() => undefined);
            return;
          }
          if (to > from) return;
        }
      } catch (error) {
        if (!finished) {
          controller.error(error);
          await cancelReader(error).catch(() => undefined);
        }
      }
    },
    cancel: cancelReader,
  });
  // Workerd derives Content-Length from the stream, ignoring manually supplied
  // lengths on generic streams. Keep this optional for standard Fetch runtimes.
  const FixedLength = (
    globalThis as typeof globalThis & {
      FixedLengthStream?: new (length: number) => {
        readable: ReadableStream<Uint8Array>;
        writable: WritableStream<Uint8Array>;
      };
    }
  ).FixedLengthStream;
  if (FixedLength) {
    const fixed = new FixedLength(count);
    void body.pipeTo(fixed.writable).catch(() => undefined);
    return new Response(fixed.readable, { status: 206, headers });
  }
  return new Response(body, { status: 206, headers });
}

type PortfolioRow = { json: string; revision: number };
function readPortfolioRow(env: HostedEnv) {
  return env.DB.prepare(
    "SELECT json,revision FROM portfolio_data WHERE id=1",
  ).first<PortfolioRow>();
}
async function readPortfolio(env: HostedEnv, saved?: PortfolioRow | null) {
  const row = saved === undefined ? await readPortfolioRow(env) : saved;
  let data = row ? JSON.parse(row.json) : initialData;
  if (data && typeof data.__portfolioBlob === "string") {
    const object = await env.BUCKET.get(data.__portfolioBlob);
    if (!object) throw new Error("Saved portfolio data is unavailable.");
    data = JSON.parse(await new Response(object.body).text());
  }
  return { data, revision: row?.revision ?? 0 };
}

/** Bounded, best-effort housekeeping must never change a committed save result. */
export async function cleanupPortfolioBlobs(env: HostedEnv) {
  try {
    const due = await env.DB.prepare(
      "SELECT object_key FROM portfolio_blob_cleanup WHERE delete_after<=unixepoch() AND object_key<>COALESCE((SELECT json_extract(json,'$.__portfolioBlob') FROM portfolio_data WHERE id=1),'') ORDER BY delete_after,object_key LIMIT 4",
    ).all<{ object_key: string }>();
    for (const { object_key: key } of due.results) {
      // Only unique private portfolio snapshots belong to this queue. Never
      // delete content-addressed uploads or any other bucket namespace.
      if (
        !/^portfolio-data\/[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}\.json$/.test(
          key,
        )
      )
        continue;
      try {
        const current = await env.DB.prepare(
          "SELECT json_extract(json,'$.__portfolioBlob') AS object_key FROM portfolio_data WHERE id=1",
        ).first<{ object_key: string | null }>();
        if (current?.object_key === key) continue;
        // Saved blob keys are freshly generated and are never reused, so an
        // old key cannot become current through a concurrent ordinary save.
        await env.BUCKET.delete(key);
        await env.DB.prepare(
          "DELETE FROM portfolio_blob_cleanup WHERE object_key=? AND delete_after<=unixepoch()",
        )
          .bind(key)
          .run();
      } catch {
        // Retain the job on storage/database failure; retry on a later save.
      }
    }
  } catch {
    // Cleanup is optional if migration deployment or storage is interrupted.
  }
}
function protectedHeaders(response: Response) {
  const headers = new Headers(response.headers);
  headers.set("X-Content-Type-Options", "nosniff");
  headers.set("Referrer-Policy", "strict-origin-when-cross-origin");
  headers.set("Permissions-Policy", "camera=(), microphone=(), geolocation=()");
  return new Response(response.body, {
    status: response.status,
    statusText: response.statusText,
    headers,
  });
}

export async function handleRequest(
  request: Request,
  env: HostedEnv,
  documentHtml = productionDocument,
  publicAssetRead = false,
): Promise<Response> {
  const url = new URL(request.url);
  if (request.method === "OPTIONS" && publicReadRoute(url)) {
    if (url.pathname.startsWith(PUBLIC_ASSET_PREFIX)) publicAssetReference(url);
    if (!publicReadOrigin(request, env))
      throw new HttpError(403, "This public read origin is not allowed.");
    const method = request.headers.get("Access-Control-Request-Method");
    const headers = (
      request.headers.get("Access-Control-Request-Headers") ?? ""
    )
      .split(",")
      .map((value) => value.trim().toLowerCase())
      .filter(Boolean);
    if (
      (method !== "GET" && method !== "HEAD") ||
      headers.some((value) => !PUBLIC_READ_HEADERS.has(value))
    )
      throw new HttpError(403, "Only anonymous public reads are allowed.");
    return new Response(null, {
      status: 204,
      headers: {
        "Access-Control-Allow-Methods": "GET, HEAD, OPTIONS",
        "Access-Control-Allow-Headers":
          "Range, If-Range, If-None-Match, If-Modified-Since",
        "Access-Control-Max-Age": "600",
        Vary: "Origin, Access-Control-Request-Method, Access-Control-Request-Headers",
      },
    });
  }
  if (url.pathname.startsWith(PUBLIC_ASSET_PREFIX)) {
    if (request.method !== "GET" && request.method !== "HEAD")
      throw new HttpError(405, "Method not allowed.");
    if (url.origin !== env.SITE_ORIGIN) throw new HttpError(404, "Not found.");
    const reference = publicAssetReference(url);
    const assetUrl = new URL(`/${reference}`, env.SITE_ORIGIN);
    const headers = new Headers();
    for (const name of [
      "Range",
      "If-Range",
      "If-None-Match",
      "If-Modified-Since",
    ])
      if (request.headers.has(name))
        headers.set(name, request.headers.get(name)!);
    // Reuse the R2 range/conditional response and bundled-ASSETS fallback. The
    // validated prefix cannot enter owner APIs or private portfolio-data blobs.
    const response = await handleRequest(
      new Request(assetUrl, { method: request.method, headers }),
      env,
      documentHtml,
      true,
    );
    if (
      url.searchParams.get("download") !== "1" ||
      (!response.ok && response.status !== 304)
    )
      return response;
    const downloadHeaders = new Headers(response.headers);
    downloadHeaders.set(
      "Content-Disposition",
      `attachment; filename="${reference.split("/").at(-1)}"`,
    );
    return new Response(response.body, {
      status: response.status,
      statusText: response.statusText,
      headers: downloadHeaders,
    });
  }
  if (url.pathname.startsWith("/api/auth/"))
    return handleAuth(request, env, url.pathname.slice("/api/auth/".length));
  if (url.pathname === "/api/portfolio") {
    if (request.method === "GET" || request.method === "HEAD") {
      const row = await readPortfolioRow(env);
      // Revision zero is bundled content, which can change with a deployment.
      const etag = row?.revision
        ? `"portfolio-${row.revision}"`
        : (initialEtag ??= `"portfolio-initial-${await digest(JSON.stringify(initialData))}"`);
      if (matchesIfNoneMatch(request.headers.get("If-None-Match"), etag))
        return new Response(null, {
          status: 304,
          headers: { ETag: etag, "Cache-Control": "no-cache" },
        });
      const response = json(await readPortfolio(env, row), 200, {
        ETag: etag,
        "Cache-Control": "public, no-cache",
      });
      return request.method === "HEAD"
        ? new Response(null, {
            status: response.status,
            headers: response.headers,
          })
        : response;
    }
    if (request.method !== "PUT")
      throw new HttpError(405, "Method not allowed.");
    await requireOwner(request, env);
    const body = await readBody(request, 4 * 1024 * 1024);
    validatePortfolio(body.data);
    const revision = body.revision;
    if (!Number.isSafeInteger(revision) || Number(revision) < 0)
      throw new HttpError(409, "Refresh your saved portfolio before saving.");
    const serialized = JSON.stringify(body.data);
    // D1 limits individual rows to 2 MB. Keep larger valid portfolios in R2
    // while the small D1 pointer retains atomic, revision-checked saves.
    let stored = serialized;
    let stagedKey: string | undefined;
    const contentBytes = new TextEncoder().encode(serialized);
    if (contentBytes.length > 1_800_000) {
      const key = `portfolio-data/${crypto.randomUUID()}.json`;
      stagedKey = key;
      await env.BUCKET.put(key, contentBytes.buffer, {
        httpMetadata: {
          contentType: "application/json",
          cacheControl: "private, no-store",
        },
      });
      stored = JSON.stringify({ __portfolioBlob: key });
    }
    const result =
      revision === 0
        ? await env.DB.prepare(
            "INSERT INTO portfolio_data(id,json,revision,updated_at) VALUES(1,?,1,?) ON CONFLICT(id) DO NOTHING",
          )
            .bind(stored, now())
            .run()
        : await env.DB.prepare(
            "UPDATE portfolio_data SET json=?,revision=revision+1,updated_at=? WHERE id=1 AND revision=?",
          )
            .bind(stored, now(), revision)
            .run();
    if (!result.meta.changes) {
      // A definite rejected save cannot reference this unique staged object.
      // Preserve it after ambiguous database errors, which may have committed.
      if (stagedKey) await env.BUCKET.delete(stagedKey).catch(() => undefined);
      throw new HttpError(
        409,
        "The portfolio was saved from another tab. Export your draft, then reload to review the latest version.",
      );
    }
    await cleanupPortfolioBlobs(env);
    return json({ revision: Number(revision) + 1 });
  }
  if (url.pathname === "/api/upload") {
    if (request.method !== "POST")
      throw new HttpError(405, "Method not allowed.");
    await requireOwner(request, env);
    const name = request.headers.get("X-File-Name") ?? "";
    const bytes = await readBytes(request, FILE_LIMIT);
    const extension = checkAsset(name, Buffer.from(bytes)).slice(1);
    const hash = Array.from(
      new Uint8Array(await crypto.subtle.digest("SHA-256", bytes)),
    )
      .map((byte) => byte.toString(16).padStart(2, "0"))
      .join("")
      .slice(0, 24);
    const filename = `${hash}.${extension}`;
    await env.BUCKET.put(`uploads/${filename}`, bytes.buffer, {
      httpMetadata: {
        contentType: MIME[extension] ?? "application/octet-stream",
        cacheControl: "public, max-age=31536000, immutable",
      },
    });
    return json({ src: `assets/uploads/${filename}` });
  }
  if (
    url.pathname.startsWith("/api/") ||
    url.pathname.startsWith("/__portfolio/")
  )
    throw new HttpError(404, "Not found.");
  if (request.method !== "GET" && request.method !== "HEAD")
    throw new HttpError(405, "Method not allowed.");
  const upload = /^\/assets\/uploads\/([a-f0-9]{24}\.[a-z0-9]+)$/.exec(
    url.pathname,
  );
  if (upload) {
    const objectKey = `uploads/${upload[1]}`;
    let requestedRange: { offset: number; length: number } | undefined;
    const rangeHeader =
      request.method === "GET" ? request.headers.get("Range") : null;
    if (rangeHeader) {
      const metadata = await env.BUCKET.head(objectKey);
      // Cache preconditions precede Range, including an unsatisfiable range.
      // Reuse its metadata read instead of fetching an unused object body.
      if (
        metadata &&
        matchesIfNoneMatch(
          request.headers.get("If-None-Match"),
          metadata.httpEtag ?? "",
        )
      ) {
        const headers = new Headers({
          "Cache-Control": "public, max-age=31536000, immutable",
          "Content-Length": String(metadata.size),
        });
        if (metadata.httpEtag) headers.set("ETag", metadata.httpEtag);
        return new Response(null, { status: 304, headers });
      }
      const match = /^bytes=(\d*)-(\d*)$/.exec(rangeHeader.trim());
      const ifRange = request.headers.get("If-Range");
      if (metadata && match && (!ifRange || ifRange === metadata.httpEtag)) {
        const start = match[1]
          ? Number(match[1])
          : Math.max(0, metadata.size - Number(match[2]));
        const end =
          match[1] && match[2]
            ? Math.min(Number(match[2]), metadata.size - 1)
            : metadata.size - 1;
        if (
          (!match[1] && !match[2]) ||
          !Number.isSafeInteger(start) ||
          !Number.isSafeInteger(end) ||
          start > end ||
          start >= metadata.size
        )
          return new Response(null, {
            status: 416,
            headers: { "Content-Range": `bytes */${metadata.size}` },
          });
        requestedRange = { offset: start, length: end - start + 1 };
      }
    }
    const object = await env.BUCKET.get(
      objectKey,
      requestedRange ? { range: requestedRange } : undefined,
    );
    if (object) {
      const headers = new Headers({
        "Content-Type":
          object.httpMetadata?.contentType ?? "application/octet-stream",
        "Content-Length": String(object.size),
        "Cache-Control": "public, max-age=31536000, immutable",
        ETag: object.httpEtag,
      });
      if (
        matchesIfNoneMatch(
          request.headers.get("If-None-Match"),
          object.httpEtag,
        )
      ) {
        void object.body.cancel().catch(() => undefined);
        return new Response(null, { status: 304, headers });
      }
      if (upload[1].endsWith(".svg"))
        headers.set(
          "Content-Security-Policy",
          "sandbox; default-src 'none'; style-src 'unsafe-inline'",
        );
      headers.set("Accept-Ranges", "bytes");
      if (requestedRange) {
        headers.set(
          "Content-Range",
          `bytes ${requestedRange.offset}-${requestedRange.offset + requestedRange.length - 1}/${object.size}`,
        );
        headers.set("Content-Length", String(requestedRange.length));
      }
      return new Response(request.method === "HEAD" ? null : object.body, {
        status: requestedRange ? 206 : 200,
        headers,
      });
    }
    // Initial local uploads are bundled assets until replaced online.
  }
  const documentRoute =
    url.pathname === "/index.html" ||
    (!url.pathname.startsWith("/assets/") && !/\.[^/]+$/.test(url.pathname));
  const response =
    documentHtml && documentRoute
      ? new Response(request.method === "HEAD" ? null : documentHtml, {
          headers: {
            "Content-Type": "text/html; charset=utf-8",
            "Cache-Control": "no-cache",
          },
        })
      : await env.ASSETS.fetch(request);
  if (
    url.pathname.startsWith("/assets/") &&
    response.headers.get("Content-Type")?.includes("text/html")
  )
    throw new HttpError(404, "The requested file was not found.");
  if (
    request.method === "GET" &&
    response.ok &&
    response.headers.get("Content-Type")?.includes("text/html")
  ) {
    const current = await readPortfolio(env);
    const bootstrap = JSON.stringify(current)
      .replaceAll("<", "\\u003c")
      .replaceAll("\u2028", "\\u2028")
      .replaceAll("\u2029", "\\u2029");
    const html = applyPortfolioDocumentHead(
      await response.text(),
      current.data,
      "/",
    ).replace(
      "</head>",
      `<script type="application/json" id="portfolio-bootstrap">${bootstrap}</script></head>`,
    );
    const headers = new Headers(response.headers);
    headers.delete("Content-Length");
    headers.delete("ETag");
    headers.set("Cache-Control", "no-cache");
    return new Response(html, { status: response.status, headers });
  }
  return publicAssetRead ? bundledRangeResponse(request, response) : response;
}

export default {
  async fetch(request: Request, env: HostedEnv) {
    const finish = (response: Response) => {
      const result = protectedHeaders(
        publicReadHeaders(request, env, response),
      );
      return request.method === "HEAD"
        ? new Response(null, {
            status: result.status,
            statusText: result.statusText,
            headers: result.headers,
          })
        : result;
    };
    try {
      return finish(await handleRequest(request, env));
    } catch (error) {
      if (error instanceof HttpError)
        return finish(json({ error: error.message }, error.status));
      if (
        error instanceof Error &&
        /^(Portfolio\.|Use a simple|Each file|Unsupported file|The file contents|Invalid WebVTT|Invalid GLTF)/.test(
          error.message,
        )
      )
        return finish(json({ error: error.message }, 400));
      console.error(
        "Portfolio request failed",
        error instanceof Error ? error.name : "Unknown error",
      );
      return finish(
        json(
          { error: "The request could not be completed. Please try again." },
          500,
        ),
      );
    }
  },
};
