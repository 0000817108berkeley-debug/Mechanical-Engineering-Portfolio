import { createHash, randomBytes } from 'node:crypto';
import { promises as fs } from 'node:fs';
import path from 'node:path';
import type { IncomingMessage, ServerResponse } from 'node:http';
import type { Plugin } from 'vite';
import { validatePortfolio } from '../src/editor/schema';
import type { PortfolioData } from '../src/types';

const FILE_LIMIT = 20 * 1024 * 1024;
const BODY_LIMIT = 90 * 1024 * 1024;
const DATA_LIMIT = 4 * 1024 * 1024;
const ROUTE = '/__portfolio/';
export const allowedExtensions = new Set(['.png', '.jpg', '.jpeg', '.webp', '.gif', '.pdf', '.mp3', '.wav', '.ogg', '.m4a', '.mp4', '.webm', '.pptx', '.glb', '.gltf']);

export function within(root: string, target: string) {
  const relative = path.relative(root, target);
  return relative !== '' && !relative.startsWith(`..${path.sep}`) && relative !== '..' && !path.isAbsolute(relative);
}

export function checkAsset(name: string, bytes: Buffer, trustedSvg = false) {
  if (!/^[a-zA-Z0-9_. -]{1,180}$/.test(name) || name.includes('..')) throw new Error('Use a simple filename without directories or traversal characters.');
  const extension = path.extname(name).toLowerCase();
  if (!bytes.length || bytes.length > FILE_LIMIT) throw new Error('Each file must be between 1 byte and 20 MB.');
  if (extension === '.svg' && trustedSvg) return extension;
  if (!allowedExtensions.has(extension)) throw new Error('Unsupported file. Use PNG, JPG, WebP, GIF, PDF, MP3, WAV, OGG, M4A, MP4, WebM, PPTX, GLB, or GLTF. SVG uploads are disabled.');
  const header = bytes.subarray(0, 16);
  const ascii = header.toString('latin1');
  const signatures: Record<string, boolean> = {
    '.png': bytes.subarray(0, 8).equals(Buffer.from([137, 80, 78, 71, 13, 10, 26, 10])),
    '.jpg': header[0] === 255 && header[1] === 216 && header[2] === 255,
    '.jpeg': header[0] === 255 && header[1] === 216 && header[2] === 255,
    '.webp': ascii.startsWith('RIFF') && ascii.slice(8, 12) === 'WEBP',
    '.gif': ascii.startsWith('GIF87a') || ascii.startsWith('GIF89a'),
    '.pdf': ascii.startsWith('%PDF-'), '.wav': ascii.startsWith('RIFF') && ascii.slice(8, 12) === 'WAVE',
    '.mp3': ascii.startsWith('ID3') || header[0] === 255 && (header[1] & 224) === 224,
    '.ogg': ascii.startsWith('OggS'), '.mp4': ascii.slice(4, 8) === 'ftyp', '.m4a': ascii.slice(4, 8) === 'ftyp',
    '.webm': header.subarray(0, 4).equals(Buffer.from([26, 69, 223, 163])),
    '.pptx': ascii.startsWith('PK\x03\x04'), '.glb': ascii.startsWith('glTF'),
  };
  if (extension === '.gltf') {
    try { const gltf = JSON.parse(bytes.toString('utf8')); if (!gltf.asset?.version) throw new Error(); } catch { throw new Error('Invalid GLTF file.'); }
  } else if (!signatures[extension]) throw new Error('The file contents do not match its extension.');
  return extension;
}

function decodeBase64(value: unknown): Buffer {
  if (typeof value !== 'string' || value.length > Math.ceil(FILE_LIMIT / 3) * 4 || !/^[A-Za-z0-9+/]*={0,2}$/.test(value) || value.length % 4 !== 0) throw new Error('Invalid or oversized file data.');
  return Buffer.from(value, 'base64');
}
const hash = (value: Buffer) => createHash('sha256').update(value).digest('hex');

async function readJSON(req: IncomingMessage) {
  if (!req.headers['content-type']?.startsWith('application/json')) throw new Error('Use application/json.');
  if (Number(req.headers['content-length'] ?? 0) > BODY_LIMIT) throw new Error('Request exceeds 90 MB.');
  const chunks: Buffer[] = [];
  let size = 0;
  for await (const part of req) {
    const chunk = Buffer.from(part); size += chunk.length;
    if (size > BODY_LIMIT) throw new Error('Request exceeds 90 MB.');
    chunks.push(chunk);
  }
  return JSON.parse(Buffer.concat(chunks).toString('utf8')) as Record<string, unknown>;
}

export function localEditorPlugin(): Plugin {
  return {
    name: 'localhost-portfolio-editor',
    apply: 'serve',
    async configureServer(server) {
      const projectRoot = await fs.realpath(server.config.root);
      const contentDir = path.join(projectRoot, 'src', 'content');
      const contentPath = path.join(contentDir, 'portfolio.json');
      const assetRoot = path.join(projectRoot, 'public', 'assets');
      const uploadsDir = path.join(assetRoot, 'uploads');
      const token = randomBytes(32).toString('hex');
      const trustedSvg = new Set<string>();
      // Only SVGs already shipped with the repository are allowed back through an archive.
      async function collectSVGs(directory: string): Promise<void> {
        let entries; try { entries = await fs.readdir(directory, { withFileTypes: true }); } catch { return; }
        for (const entry of entries) {
          if (entry.isSymbolicLink()) continue;
          const entryPath = path.join(directory, entry.name);
          if (entry.isDirectory()) await collectSVGs(entryPath);
          else if (entry.name.endsWith('.svg')) trustedSvg.add(hash(await fs.readFile(entryPath)));
        }
      }
      await collectSVGs(assetRoot);
      async function safeDirectory(directory: string) {
        await fs.mkdir(directory, { recursive: true });
        const actual = await fs.realpath(directory);
        if (!within(projectRoot, actual)) throw new Error('The destination must stay inside this repository.');
        return actual;
      }
      async function readAsset(reference: string) {
        const resolved = path.resolve(projectRoot, 'public', reference);
        if (!within(assetRoot, resolved)) throw new Error('Invalid asset path.');
        const actual = await fs.realpath(resolved);
        if (!within(await fs.realpath(assetRoot), actual)) throw new Error('Assets cannot point outside the assets directory.');
        const info = await fs.stat(actual);
        if (!info.isFile() || info.size > FILE_LIMIT) throw new Error('An asset exceeds the 20 MB export limit.');
        return fs.readFile(actual);
      }
      async function writeUpload(name: string, bytes: Buffer, allowTrusted = false) {
        const extension = checkAsset(name, bytes, allowTrusted && trustedSvg.has(hash(bytes)));
        const folder = await safeDirectory(uploadsDir);
        const assetActual = await fs.realpath(assetRoot);
        if (!within(assetActual, folder)) throw new Error('Uploads must stay in the assets directory.');
        const filename = `${hash(bytes).slice(0, 24)}${extension}`;
        const destination = path.join(folder, filename);
        // Never follow a pre-existing symlink, or overwrite a file with different bytes.
        try { const info = await fs.lstat(destination); if (info.isSymbolicLink() || !info.isFile() || hash(await fs.readFile(destination)) !== hash(bytes)) throw new Error('Asset destination is unsafe.'); }
        catch (error) { if ((error as NodeJS.ErrnoException).code === 'ENOENT') await fs.writeFile(destination, bytes, { flag: 'wx' }); else throw error; }
        return `assets/uploads/${filename}`;
      }
      async function save(data: unknown) {
        validatePortfolio(data);
        const serialized = `${JSON.stringify(data, null, 2)}\n`;
        if (Buffer.byteLength(serialized) > DATA_LIMIT) throw new Error('Portfolio data exceeds 4 MB.');
        const actual = await safeDirectory(contentDir);
        if (actual !== contentDir) throw new Error('The content folder must not be a symlink.');
        try { if ((await fs.lstat(contentPath)).isSymbolicLink()) throw new Error('The content file must not be a symlink.'); } catch (error) { if ((error as NodeJS.ErrnoException).code !== 'ENOENT') throw error; }
        const temporary = path.join(actual, `.portfolio-${randomBytes(8).toString('hex')}.tmp`);
        try { await fs.writeFile(temporary, serialized, { flag: 'wx' }); await fs.rename(temporary, contentPath); }
        finally { await fs.rm(temporary, { force: true }); }
      }
      server.middlewares.use(async (req: IncomingMessage, res: ServerResponse, next) => {
        if (!req.url?.startsWith(ROUTE)) return next();
        res.setHeader('Content-Type', 'application/json; charset=utf-8');
        res.setHeader('Cache-Control', 'no-store');
        res.setHeader('X-Content-Type-Options', 'nosniff');
        const send = (code: number, body: unknown) => { res.statusCode = code; res.end(JSON.stringify(body)); };
        const host = req.headers.host;
        const remote = req.socket.remoteAddress;
        const loopback = remote === '127.0.0.1' || remote === '::1' || remote === '::ffff:127.0.0.1';
        const expectedPort = server.config.server.port;
        if (!loopback || ![ `127.0.0.1:${expectedPort}`, `localhost:${expectedPort}`, `[::1]:${expectedPort}` ].includes(host ?? '') || req.headers['sec-fetch-site'] === 'cross-site') return send(403, { error: 'Local editing is restricted to localhost.' });
        if (req.headers.origin && req.headers.origin !== `http://${host}`) return send(403, { error: 'Cross-origin editing is disabled.' });
        const route = req.url.split('?')[0].slice(ROUTE.length);
        if (route !== 'session' && (req.headers.origin !== `http://${host}` || req.headers['x-portfolio-token'] !== token)) return send(403, { error: 'Editing session expired. Close and reopen Developer Mode.' });
        try {
          if (route === 'session' && req.method === 'GET') {
            const data = JSON.parse(await fs.readFile(contentPath, 'utf8'));
            validatePortfolio(data);
            return send(200, { token, data });
          }
          if (route === 'save' && req.method === 'PUT') {
            const { data } = await readJSON(req); await save(data);
            return send(200, { saved: true });
          }
          if (route === 'upload' && req.method === 'POST') {
            const body = await readJSON(req);
            if (typeof body.name !== 'string') throw new Error('A filename is required.');
            return send(200, { src: await writeUpload(body.name, decodeBase64(body.data)) });
          }
          if (route === 'export' && req.method === 'POST') {
            const { data } = await readJSON(req); validatePortfolio(data);
            const references = new Set<string>();
            function collect(value: unknown) { if (typeof value === 'string' && value.startsWith('assets/')) references.add(value); else if (value && typeof value === 'object') Object.values(value).forEach(collect); }
            collect(data);
            const assets: Record<string, string> = {}; let total = 0;
            for (const reference of references) {
              const bytes = await readAsset(reference); total += bytes.length;
              if (total > 60 * 1024 * 1024) throw new Error('This archive exceeds 60 MB. Keep large videos outside the archive and use HTTPS references.');
              assets[reference] = bytes.toString('base64');
            }
            return send(200, { format: 'kevin-yi-portfolio', version: 1, data, assets });
          }
          if (route === 'import' && req.method === 'POST') {
            const body = await readJSON(req);
            if (body.format !== 'kevin-yi-portfolio' || body.version !== 1 || !body.assets || typeof body.assets !== 'object' || Array.isArray(body.assets)) throw new Error('Choose a portfolio archive created by Export portfolio data.');
            validatePortfolio(body.data);
            const remap = new Map<string, string>();
            const entries = Object.entries(body.assets);
            if (entries.length > 1000) throw new Error('The archive contains too many assets.');
            let total = 0;
            const files = entries.map(([reference, encoded]) => {
              if (!/^assets\/[a-zA-Z0-9_./ -]+$/.test(reference) || reference.split('/').some(part => !part || part === '.' || part === '..')) throw new Error('The archive contains an invalid asset path.');
              const bytes = decodeBase64(encoded); total += bytes.length;
              if (total > 60 * 1024 * 1024) throw new Error('The archive exceeds 60 MB.');
              checkAsset(path.basename(reference), bytes, trustedSvg.has(hash(bytes)));
              return { reference, bytes };
            });
            for (const file of files) remap.set(file.reference, await writeUpload(path.basename(file.reference), file.bytes, true));
            function replace(value: unknown): unknown {
              if (typeof value === 'string' && value.startsWith('assets/')) { if (!remap.has(value)) throw new Error(`Archive is missing ${value}.`); return remap.get(value); }
              if (Array.isArray(value)) return value.map(replace);
              if (value && typeof value === 'object') return Object.fromEntries(Object.entries(value).map(([key, entry]) => [key, replace(entry)]));
              return value;
            }
            const imported = replace(body.data) as PortfolioData; validatePortfolio(imported);
            return send(200, { data: imported });
          }
          return send(404, { error: 'Unknown local editor endpoint.' });
        } catch (error) { return send(400, { error: error instanceof Error ? error.message : 'The request could not be completed.' }); }
      });
    },
  };
}
