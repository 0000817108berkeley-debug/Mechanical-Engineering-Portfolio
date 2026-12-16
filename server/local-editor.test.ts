import assert from 'node:assert/strict';
import { test } from 'node:test';
import { promises as fs } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { createServer, type ViteDevServer } from 'vite';
import { checkAsset, localEditorPlugin, within } from './local-editor';
import { isSafeReference, validatePortfolio } from '../src/editor/schema';
import type { PortfolioData } from '../src/types';

test('reference validation rejects executable URLs, traversal, and unexpected schema fields', async () => {
  assert.equal(isSafeReference('javascript:alert(1)'), false);
  assert.equal(isSafeReference('assets/../private.pdf'), false);
  assert.equal(isSafeReference('assets/%2e%2e/private.pdf'), false);
  assert.equal(isSafeReference('//example.com/file.pdf'), false);
  assert.equal(isSafeReference('https://example.com/file.pdf'), true);
  assert.equal(isSafeReference('assets/projects/2026/cover.png'), true);
  assert.equal(within(path.resolve('public/assets'), path.resolve('public/assets-escape/file')), false);
  assert.throws(() => checkAsset('../evil.png', Buffer.from('not image')), /filename/);
  assert.throws(() => checkAsset('evil.png', Buffer.from('<script>alert(1)</script>')), /contents/);
  assert.throws(() => checkAsset('evil.svg', Buffer.from('<svg/>')), /Unsupported/);
  const source = JSON.parse(await fs.readFile('src/content/portfolio.json', 'utf8'));
  validatePortfolio(source);
  assert.throws(() => validatePortfolio({ ...source, unknown: true }), /unrecognized/);
  assert.throws(() => validatePortfolio({ ...source, projects: [{ ...source.projects[0], cover: 'javascript:alert(1)' }] }), /assets/);
  assert.throws(() => validatePortfolio({ ...source, projects: [source.projects[0], source.projects[0]] }), /unique ID/);
});

test('local API enforces origin/token, validates files, exports/imports assets, and persists across restarts', async () => {
  const fixture = await fs.mkdtemp(path.join(os.tmpdir(), 'portfolio-editor-test-'));
  const content = path.join(fixture, 'src', 'content');
  const assetDir = path.join(fixture, 'public', 'assets');
  await fs.mkdir(content, { recursive: true });
  await fs.mkdir(assetDir, { recursive: true });
  const source = JSON.parse(await fs.readFile('src/content/portfolio.json', 'utf8')) as PortfolioData;
  const png = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+aD9sAAAAASUVORK5CYII=', 'base64');
  await fs.writeFile(path.join(assetDir, 'test.png'), png);
  function replaceAssets(value: unknown): unknown {
    if (typeof value === 'string' && value.startsWith('assets/')) return 'assets/test.png';
    if (Array.isArray(value)) return value.map(replaceAssets);
    if (value && typeof value === 'object') return Object.fromEntries(Object.entries(value).map(([key, entry]) => [key, replaceAssets(entry)]));
    return value;
  }
  const data = replaceAssets(source) as PortfolioData;
  const file = path.join(content, 'portfolio.json');
  await fs.writeFile(file, JSON.stringify(data));
  let server: ViteDevServer | undefined;
  const origin = 'http://127.0.0.1:5198';
  const start = async () => {
    server = await createServer({ configFile: false, root: fixture, plugins: [localEditorPlugin()], server: { host: '127.0.0.1', port: 5198, strictPort: true }, logLevel: 'silent' });
    await server.listen();
  };
  try {
    await start();
    const session = await (await fetch(`${origin}/__portfolio/session`)).json();
    assert.ok(session.token);
    const send = (route: string, body: unknown, headers: Record<string, string> = {}, method = 'POST') => fetch(`${origin}/__portfolio/${route}`, { method, headers: { 'Content-Type': 'application/json', Origin: origin, 'X-Portfolio-Token': session.token, ...headers }, body: JSON.stringify(body) });
    assert.equal((await send('save', { data }, { Origin: 'https://attacker.example' }, 'PUT')).status, 403);
    assert.equal((await send('save', { data }, { 'X-Portfolio-Token': 'wrong' }, 'PUT')).status, 403);
    assert.equal((await send('save', { data: { ...data, schemaVersion: 9 } }, {}, 'PUT')).status, 400);
    assert.equal((await send('upload', { name: 'script.svg', data: Buffer.from('<svg onload="alert(1)"/>').toString('base64') })).status, 400);
    assert.equal((await send('upload', { name: '../../escape.png', data: png.toString('base64') })).status, 400);
    const upload = await (await send('upload', { name: 'test.png', data: png.toString('base64') })).json();
    assert.match(upload.src, /^assets\/uploads\/[a-f0-9]{24}\.png$/);
    assert.deepEqual(await fs.readFile(path.join(fixture, 'public', upload.src)), png);
    data.profile.name = 'Persistence verification';
    data.profile.photo.src = upload.src;
    assert.equal((await send('save', { data }, {}, 'PUT')).status, 200);
    const archive = await (await send('export', { data })).json();
    assert.equal(archive.format, 'kevin-yi-portfolio');
    assert.equal(Object.keys(archive.assets).length, 2);
    const imported = await (await send('import', archive)).json();
    validatePortfolio(imported.data);
    assert.equal(imported.data.profile.name, 'Persistence verification');
    const malicious = { ...archive, assets: { '../escape.png': png.toString('base64') } };
    assert.equal((await send('import', malicious)).status, 400);
    await server!.close();
    await start();
    const reopened = await (await fetch(`${origin}/__portfolio/session`)).json();
    assert.equal(reopened.data.profile.name, 'Persistence verification');
    assert.notEqual(reopened.token, session.token);
    assert.equal(JSON.parse(await fs.readFile(file, 'utf8')).profile.photo.src, upload.src);
  } finally {
    await server?.close();
    // This is the exact directory created by mkdtemp above; no user workspace is removed.
    assert.ok(path.resolve(fixture).startsWith(path.resolve(os.tmpdir()) + path.sep));
    await fs.rm(fixture, { recursive: true, force: true });
  }
});
