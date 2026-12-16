import { readFile, readdir, realpath } from "node:fs/promises";
import { createRequire } from "node:module";
import path from "node:path";
import type { Plugin } from "vite";

const require = createRequire(import.meta.url);
const route = "assets/pdfjs/";
const decoderFiles = new Set([
  "openjpeg.wasm",
  "openjpeg_nowasm_fallback.js",
  "jbig2.wasm",
  "jbig2_nowasm_fallback.js",
  "qcms_bg.wasm",
]);
const accepted: Record<string, (name: string) => boolean> = {
  cmaps: (name) => name.endsWith(".bcmap"),
  standard_fonts: (name) => /\.(?:pfb|ttf)$/.test(name),
  wasm: (name) => decoderFiles.has(name),
  iccs: (name) => name.endsWith(".icc"),
};
const contentTypes: Record<string, string> = {
  ".wasm": "application/wasm",
  ".js": "text/javascript; charset=utf-8",
  ".ttf": "font/ttf",
};

/** Serve only packaged rendering resources and emit them at stable, base-relative URLs.
 * No resources are imported into the page bundle or downloaded until PDF.js requests them.
 * PDF scripting/QuickJS assets are deliberately excluded: the viewer does not run PDF scripts.
 */
export function pdfAssets(): Plugin {
  const allowed = new Map<string, string>();
  let prefix = `/${route}`;
  return {
    name: "portfolio-pdf-rendering-assets",
    async configResolved(config) {
      const packageRoot = await realpath(
        path.dirname(require.resolve("pdfjs-dist/package.json")),
      );
      const base = config.base.startsWith("/") ? config.base : "/";
      prefix = `${base.replace(/\/$/, "")}/${route}`;
      for (const [folder, accepts] of Object.entries(accepted)) {
        for (const entry of await readdir(path.join(packageRoot, folder), {
          withFileTypes: true,
        })) {
          if (!entry.isFile() || !accepts(entry.name)) continue;
          const actual = await realpath(
            path.join(packageRoot, folder, entry.name),
          );
          const relative = path.relative(packageRoot, actual);
          if (relative.startsWith("..") || path.isAbsolute(relative))
            throw new Error(
              "PDF rendering asset escaped its installed package.",
            );
          allowed.set(`${folder}/${entry.name}`, actual);
        }
      }
    },
    configureServer(server) {
      server.middlewares.use(async (request, response, next) => {
        const rawPath = request.url?.split("?")[0] ?? "";
        if (!rawPath.startsWith(prefix)) return next();
        response.setHeader("X-Content-Type-Options", "nosniff");
        if (request.method !== "GET" && request.method !== "HEAD") {
          response.writeHead(405, { Allow: "GET, HEAD" });
          response.end();
          return;
        }
        let reference: string;
        try {
          reference = decodeURIComponent(rawPath.slice(prefix.length));
        } catch {
          response.writeHead(400);
          response.end("Invalid asset path");
          return;
        }
        const file = allowed.get(reference);
        if (!file) {
          response.writeHead(404);
          response.end("PDF rendering asset not found");
          return;
        }
        try {
          const bytes = await readFile(file);
          response.writeHead(200, {
            "Content-Type":
              contentTypes[path.extname(file)] ?? "application/octet-stream",
            "Content-Length": bytes.length,
            "Cache-Control": "no-cache",
          });
          response.end(request.method === "HEAD" ? undefined : bytes);
        } catch {
          response.writeHead(404);
          response.end("PDF rendering asset not found");
        }
      });
    },
    async generateBundle() {
      for (const [reference, file] of allowed) {
        this.emitFile({
          type: "asset",
          fileName: `${route}${reference}`,
          source: await readFile(file),
        });
      }
    },
  };
}
