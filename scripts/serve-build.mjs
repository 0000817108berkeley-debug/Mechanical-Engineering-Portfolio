import { createServer } from "node:http";
import { readFile, stat } from "node:fs/promises";
import path from "node:path";
import { gzipSync } from "node:zlib";

// A small loopback-only test host reproduces GitHub Pages' repository subdirectory.
const root = path.resolve("dist");
const prefix = "/Mechanical-Engineering-Portfolio/";
const types = {
  ".html": "text/html",
  ".js": "text/javascript",
  ".mjs": "text/javascript",
  ".css": "text/css",
  ".json": "application/json",
  ".svg": "image/svg+xml",
  ".png": "image/png",
  ".jpg": "image/jpeg",
  ".jpeg": "image/jpeg",
  ".webp": "image/webp",
  ".pdf": "application/pdf",
  ".woff": "font/woff",
  ".woff2": "font/woff2",
  ".wasm": "application/wasm",
  ".mp4": "video/mp4",
  ".wav": "audio/wav",
};
createServer(async (request, response) => {
  try {
    const pathname = decodeURIComponent(
      new URL(request.url, "http://127.0.0.1").pathname,
    );
    if (
      !pathname.startsWith(prefix) ||
      !["GET", "HEAD"].includes(request.method)
    )
      throw new Error("Not found");
    const relative = pathname.slice(prefix.length) || "index.html";
    const file = path.resolve(root, relative);
    const within = path.relative(root, file);
    if (
      within.startsWith("..") ||
      path.isAbsolute(within) ||
      !(await stat(file)).isFile()
    )
      throw new Error("Not found");
    const content = await readFile(file);
    const compress =
      /\bgzip\b/.test(request.headers["accept-encoding"] || "") &&
      /\.(?:html|m?js|css|json|svg)$/.test(file) &&
      content.length > 1024;
    response.writeHead(200, {
      "Content-Type": types[path.extname(file)] || "application/octet-stream",
      "Cache-Control": "no-store",
      ...(compress
        ? { "Content-Encoding": "gzip", Vary: "Accept-Encoding" }
        : {}),
    });
    response.end(
      request.method === "HEAD"
        ? undefined
        : compress
          ? gzipSync(content)
          : content,
    );
  } catch {
    response.writeHead(404, { "Content-Type": "text/plain" });
    response.end("Not found");
  }
}).listen(4174, "127.0.0.1", () =>
  console.log(
    `Production subdirectory preview: http://127.0.0.1:4174${prefix}`,
  ),
);
