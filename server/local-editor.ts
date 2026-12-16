import { createHash, randomBytes } from "node:crypto";
import { promises as fs } from "node:fs";
import path from "node:path";
import type { IncomingMessage, ServerResponse } from "node:http";
import type { Plugin } from "vite";
import { mapAssetReferences, validatePortfolio } from "../src/editor/schema";
import { FILE_LIMIT } from "../src/assets/validation";

const BODY_LIMIT = 90 * 1024 * 1024;
const DATA_LIMIT = 4 * 1024 * 1024;
const ROUTE = "/__portfolio/";
export { checkAsset, allowedExtensions } from "./asset-validation";
import { checkAsset } from "./asset-validation";

export function within(root: string, target: string) {
  const relative = path.relative(root, target);
  return (
    relative !== "" &&
    !relative.startsWith(`..${path.sep}`) &&
    relative !== ".." &&
    !path.isAbsolute(relative)
  );
}

function decodeBase64(value: unknown): Buffer {
  if (
    typeof value !== "string" ||
    value.length > Math.ceil(FILE_LIMIT / 3) * 4 ||
    !/^[A-Za-z0-9+/]*={0,2}$/.test(value) ||
    value.length % 4 !== 0
  )
    throw new Error("Invalid or oversized file data.");
  return Buffer.from(value, "base64");
}
const hash = (value: Buffer) =>
  createHash("sha256").update(value).digest("hex");

async function readJSON(req: IncomingMessage, limit = BODY_LIMIT) {
  if (!req.headers["content-type"]?.startsWith("application/json"))
    throw new Error("Use application/json.");
  const tooLarge = `Request exceeds the ${Math.ceil(limit / 1024 / 1024)} MB limit for this operation.`;
  if (Number(req.headers["content-length"] ?? 0) > limit)
    throw new Error(tooLarge);
  const chunks: Buffer[] = [];
  let size = 0;
  for await (const part of req) {
    const chunk = Buffer.from(part);
    size += chunk.length;
    if (size > limit) throw new Error(tooLarge);
    chunks.push(chunk);
  }
  let body;
  try {
    body = JSON.parse(Buffer.concat(chunks).toString("utf8"));
  } catch {
    throw new Error("The request must contain valid JSON.");
  }
  if (!body || typeof body !== "object" || Array.isArray(body))
    throw new Error("The request must contain a JSON object.");
  return body as Record<string, unknown>;
}

export function localEditorPlugin(): Plugin {
  return {
    name: "localhost-portfolio-editor",
    apply: "serve",
    async configureServer(server) {
      const projectRoot = await fs.realpath(server.config.root);
      const contentDir = path.join(projectRoot, "src", "content");
      const contentPath = path.join(contentDir, "portfolio.json");
      const assetRoot = path.join(projectRoot, "public", "assets");
      const uploadsDir = path.join(assetRoot, "uploads");
      const token = randomBytes(32).toString("hex");
      const trustedSvg = new Set<string>();
      // Only SVGs already shipped with the repository are allowed back through an archive.
      async function collectSVGs(directory: string): Promise<void> {
        let entries;
        try {
          entries = await fs.readdir(directory, { withFileTypes: true });
        } catch {
          return;
        }
        if (!within(projectRoot, await fs.realpath(directory))) return;
        for (const entry of entries) {
          if (entry.isSymbolicLink()) continue;
          const entryPath = path.join(directory, entry.name);
          if (entry.isDirectory()) await collectSVGs(entryPath);
          else if (entry.name.endsWith(".svg"))
            trustedSvg.add(hash(await fs.readFile(entryPath)));
        }
      }
      await collectSVGs(assetRoot);
      async function safeDirectory(directory: string) {
        if (!within(projectRoot, directory))
          throw new Error("The destination must stay inside this repository.");
        let current = projectRoot;
        // Check each parent before creating children, including Windows directory junctions.
        for (const segment of path
          .relative(projectRoot, directory)
          .split(path.sep)) {
          current = path.join(current, segment);
          try {
            await fs.mkdir(current);
          } catch (error) {
            if ((error as NodeJS.ErrnoException).code !== "EEXIST") throw error;
          }
          const info = await fs.lstat(current);
          if (
            info.isSymbolicLink() ||
            !info.isDirectory() ||
            !within(projectRoot, await fs.realpath(current))
          )
            throw new Error(
              "Content and upload folders must not contain symlinks or junctions.",
            );
        }
        return current;
      }
      async function readAsset(reference: string) {
        const resolved = path.resolve(projectRoot, "public", reference);
        if (!within(assetRoot, resolved))
          throw new Error("Invalid asset path.");
        const actual = await fs.realpath(resolved);
        const assetActual = await fs.realpath(assetRoot);
        if (!within(projectRoot, assetActual) || !within(assetActual, actual))
          throw new Error(
            "Assets cannot point outside the repository assets directory.",
          );
        const info = await fs.stat(actual);
        if (!info.isFile() || info.size > FILE_LIMIT)
          throw new Error("An asset exceeds the 20 MB export limit.");
        return fs.readFile(actual);
      }
      async function writeUpload(
        name: string,
        bytes: Buffer,
        allowTrusted = false,
      ) {
        const extension = checkAsset(
          name,
          bytes,
          allowTrusted && trustedSvg.has(hash(bytes)),
        );
        const folder = await safeDirectory(uploadsDir);
        const assetActual = await fs.realpath(assetRoot);
        if (!within(assetActual, folder))
          throw new Error("Uploads must stay in the assets directory.");
        const filename = `${hash(bytes).slice(0, 24)}${extension}`;
        const destination = path.join(folder, filename);
        // Never follow a pre-existing symlink, or overwrite a file with different bytes.
        try {
          const info = await fs.lstat(destination);
          if (
            info.isSymbolicLink() ||
            !info.isFile() ||
            hash(await fs.readFile(destination)) !== hash(bytes)
          )
            throw new Error("Asset destination is unsafe.");
        } catch (error) {
          if ((error as NodeJS.ErrnoException).code !== "ENOENT") throw error;
          const handle = await fs.open(destination, "wx");
          try {
            await handle.writeFile(bytes);
          } catch (writeError) {
            await handle.close();
            await fs.rm(destination, { force: true });
            throw writeError;
          }
          await handle.close();
        }
        return `assets/uploads/${filename}`;
      }
      async function writeArchive(files: { src: string; bytes: Buffer }[]) {
        const folder = await safeDirectory(uploadsDir);
        if (!within(await fs.realpath(assetRoot), folder))
          throw new Error("Uploads must stay in the assets directory.");
        const pending: { destination: string; bytes: Buffer }[] = [];
        const destinations = new Set<string>();
        // Validate every destination before creating any asset files.
        for (const file of files) {
          const destination = path.join(folder, path.basename(file.src));
          if (destinations.has(destination)) continue;
          destinations.add(destination);
          try {
            const stat = await fs.lstat(destination);
            if (
              stat.isSymbolicLink() ||
              !stat.isFile() ||
              hash(await fs.readFile(destination)) !== hash(file.bytes)
            )
              throw new Error("An archive destination is unsafe.");
          } catch (error) {
            if ((error as NodeJS.ErrnoException).code !== "ENOENT") throw error;
            pending.push({ destination, bytes: file.bytes });
          }
        }
        const created: string[] = [];
        try {
          for (const file of pending) {
            const handle = await fs.open(file.destination, "wx");
            created.push(file.destination);
            try {
              await handle.writeFile(file.bytes);
            } finally {
              await handle.close();
            }
          }
        } catch (error) {
          // Roll back only files created by this import; pre-existing assets stay untouched.
          await Promise.all(
            created.map((destination) => fs.rm(destination, { force: true })),
          );
          throw error;
        }
      }
      async function save(data: unknown) {
        validatePortfolio(data);
        const serialized = `${JSON.stringify(data, null, 2)}\n`;
        if (Buffer.byteLength(serialized) > DATA_LIMIT)
          throw new Error("Portfolio data exceeds 4 MB.");
        const actual = await safeDirectory(contentDir);
        if (actual !== contentDir)
          throw new Error("The content folder must not be a symlink.");
        try {
          if ((await fs.lstat(contentPath)).isSymbolicLink())
            throw new Error("The content file must not be a symlink.");
        } catch (error) {
          if ((error as NodeJS.ErrnoException).code !== "ENOENT") throw error;
        }
        const temporary = path.join(
          actual,
          `.portfolio-${randomBytes(8).toString("hex")}.tmp`,
        );
        try {
          await fs.writeFile(temporary, serialized, { flag: "wx" });
          await fs.rename(temporary, contentPath);
        } finally {
          await fs.rm(temporary, { force: true });
        }
      }
      server.middlewares.use(
        async (req: IncomingMessage, res: ServerResponse, next) => {
          if (!req.url?.startsWith(ROUTE)) return next();
          res.setHeader("Content-Type", "application/json; charset=utf-8");
          res.setHeader("Cache-Control", "no-store");
          res.setHeader("X-Content-Type-Options", "nosniff");
          const send = (code: number, body: unknown) => {
            res.statusCode = code;
            res.end(JSON.stringify(body));
          };
          const host = req.headers.host;
          const remote = req.socket.remoteAddress;
          const loopback =
            remote === "127.0.0.1" ||
            remote === "::1" ||
            remote === "::ffff:127.0.0.1";
          const expectedPort = server.config.server.port;
          if (
            !loopback ||
            ![
              `127.0.0.1:${expectedPort}`,
              `localhost:${expectedPort}`,
              `[::1]:${expectedPort}`,
            ].includes(host ?? "") ||
            req.headers["sec-fetch-site"] === "cross-site"
          )
            return send(403, {
              error: "Local editing is restricted to localhost.",
            });
          if (req.headers.origin && req.headers.origin !== `http://${host}`)
            return send(403, { error: "Cross-origin editing is disabled." });
          const route = req.url.split("?")[0].slice(ROUTE.length);
          if (
            route !== "session" &&
            (req.headers.origin !== `http://${host}` ||
              req.headers["x-portfolio-token"] !== token)
          )
            return send(403, {
              error:
                "Editing session expired. Close and reopen Developer Mode.",
            });
          try {
            if (route === "session" && req.method === "GET") {
              const data = JSON.parse(await fs.readFile(contentPath, "utf8"));
              validatePortfolio(data);
              return send(200, { token, data });
            }
            if (route === "save" && req.method === "PUT") {
              const { data } = await readJSON(req, DATA_LIMIT);
              await save(data);
              return send(200, { saved: true });
            }
            if (route === "upload" && req.method === "POST") {
              const body = await readJSON(
                req,
                Math.ceil(FILE_LIMIT / 3) * 4 + 1024,
              );
              if (typeof body.name !== "string")
                throw new Error("A filename is required.");
              return send(200, {
                src: await writeUpload(body.name, decodeBase64(body.data)),
              });
            }
            if (route === "export" && req.method === "POST") {
              const { data } = await readJSON(req, DATA_LIMIT);
              validatePortfolio(data);
              const references = new Set<string>();
              mapAssetReferences(data, (reference) => {
                references.add(reference);
                return reference;
              });
              const assets: Record<string, string> = {};
              let total = 0;
              for (const reference of references) {
                const bytes = await readAsset(reference);
                total += bytes.length;
                if (total > 60 * 1024 * 1024)
                  throw new Error(
                    "This archive exceeds 60 MB. Keep large videos outside the archive and use HTTPS references.",
                  );
                assets[reference] = bytes.toString("base64");
              }
              return send(200, {
                format: "kevin-yi-portfolio",
                version: 1,
                data,
                assets,
              });
            }
            if (route === "import" && req.method === "POST") {
              const body = await readJSON(req);
              if (
                body.format !== "kevin-yi-portfolio" ||
                body.version !== 1 ||
                !body.assets ||
                typeof body.assets !== "object" ||
                Array.isArray(body.assets)
              )
                throw new Error(
                  "Choose a portfolio archive created by Export portfolio data.",
                );
              validatePortfolio(body.data);
              const remap = new Map<string, string>();
              const references = new Set<string>();
              mapAssetReferences(body.data, (reference) => {
                references.add(reference);
                return reference;
              });
              const entries = Object.entries(body.assets);
              if (entries.length > 1000)
                throw new Error("The archive contains too many assets.");
              let total = 0;
              const files = entries.map(([reference, encoded]) => {
                if (
                  !/^assets\/[a-zA-Z0-9_./ -]+$/.test(reference) ||
                  reference
                    .split("/")
                    .some((part) => !part || part === "." || part === "..")
                )
                  throw new Error(
                    "The archive contains an invalid asset path.",
                  );
                if (!references.has(reference))
                  throw new Error(
                    `Archive contains an unreferenced asset: ${reference}.`,
                  );
                const bytes = decodeBase64(encoded);
                total += bytes.length;
                if (total > 60 * 1024 * 1024)
                  throw new Error("The archive exceeds 60 MB.");
                const extension = checkAsset(
                  path.basename(reference),
                  bytes,
                  trustedSvg.has(hash(bytes)),
                );
                const src = `assets/uploads/${hash(bytes).slice(0, 24)}${extension}`;
                remap.set(reference, src);
                return { src, bytes };
              });
              const imported = mapAssetReferences(body.data, (reference) => {
                const mapped = remap.get(reference);
                if (!mapped)
                  throw new Error(`Archive is missing ${reference}.`);
                return mapped;
              });
              validatePortfolio(imported);
              await writeArchive(files);
              return send(200, { data: imported });
            }
            return send(404, { error: "Unknown local editor endpoint." });
          } catch (error) {
            return send(400, {
              error:
                error instanceof Error
                  ? error.message
                  : "The request could not be completed.",
            });
          }
        },
      );
    },
  };
}
