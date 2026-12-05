// @vitest-environment node
import { mkdtempSync, mkdirSync, realpathSync, symlinkSync, writeFileSync } from 'node:fs';
import http from 'node:http';
import type { AddressInfo } from 'node:net';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
// @ts-expect-error plain .mjs without types (it runs as is in the container)
import { createHandler, servableFile } from './server.mjs';

let api: http.Server;
let web: http.Server;
let base = '';
let dist = '';
const SENTINEL = 'sentinel-outside-the-build';
const seen: { url?: string; origin?: string; xff?: string; body?: string }[] = [];

function listen(server: http.Server): Promise<number> {
  return new Promise((resolve) => server.listen(0, '127.0.0.1', () => resolve((server.address() as AddressInfo).port)));
}

beforeAll(async () => {
  dist = mkdtempSync(path.join(tmpdir(), 'triade-web-'));
  // A file outside the build, reachable only through a symlink planted in it.
  const outside = mkdtempSync(path.join(tmpdir(), 'triade-web-outside-'));
  writeFileSync(path.join(outside, 'secret.txt'), SENTINEL);
  symlinkSync(path.join(outside, 'secret.txt'), path.join(dist, 'leak.txt'));
  writeFileSync(path.join(dist, 'index.html'), '<!doctype html><title>Tríade</title>');
  mkdirSync(path.join(dist, 'assets'));
  writeFileSync(path.join(dist, 'assets', 'app-123.js'), 'console.log(1)');
  api = http.createServer((req, res) => {
    let body = '';
    req.on('data', (c) => (body += c));
    req.on('end', () => {
      seen.push({ url: req.url, origin: req.headers.origin, xff: String(req.headers['x-forwarded-for']), body });
      res.writeHead(201, { 'Content-Type': 'application/json', 'Set-Cookie': 'sid=1; HttpOnly' });
      res.end(JSON.stringify({ ok: true }));
    });
  });
  const apiPort = await listen(api);
  web = http.createServer(createHandler({ apiUrl: `http://127.0.0.1:${apiPort}`, distDir: dist }));
  base = `http://127.0.0.1:${await listen(web)}`;
});

afterAll(() => {
  web.close();
  api.close();
});

describe('web server', () => {
  it('serves index.html with the security headers, and the SPA fallback for panel routes', async () => {
    for (const p of ['/', '/videos/123']) {
      const res = await fetch(base + p);
      expect(res.status).toBe(200);
      expect(await res.text()).toContain('<title>Tríade</title>');
      expect(res.headers.get('content-security-policy')).toContain('https://accounts.google.com/gsi/client');
      expect(res.headers.get('x-content-type-options')).toBe('nosniff');
      expect(res.headers.get('cache-control')).toBe('no-cache');
    }
  });

  it('caches fingerprinted assets and 404s missing files', async () => {
    const js = await fetch(`${base}/assets/app-123.js`);
    expect(js.headers.get('content-type')).toContain('text/javascript');
    expect(js.headers.get('cache-control')).toContain('immutable');
    expect((await fetch(`${base}/assets/missing.js`)).status).toBe(404);
    // An escape attempt never reads outside the build: it is just another panel route.
    const escape = await fetch(`${base}/..%2f..%2fetc%2fpasswd`);
    expect(await escape.text()).toContain('<title>Tríade</title>');
    // A symlink inside the build that points outside it is never followed.
    const leak = await fetch(`${base}/leak.txt`);
    expect(leak.status).toBe(404);
    expect(await leak.text()).not.toContain(SENTINEL);
  });

  it('servableFile keeps every path inside the build, also after resolving symlinks', async () => {
    expect(await servableFile(dist, '/index.html')).toBe(path.join(realpathSync(dist), 'index.html'));
    expect(await servableFile(dist, '/leak.txt')).toBeNull();
    expect(await servableFile(dist, '/../../etc/passwd')).toBeNull();
    expect(await servableFile(dist, '/assets')).toBeNull();
    expect(await servableFile(dist, '/missing.js')).toBeNull();
  });

  it('proxies /api with the body, the Origin header and cookies, and appends X-Forwarded-For', async () => {
    const res = await fetch(`${base}/api/videos?page=1`, { method: 'POST', headers: { Origin: 'http://panel.test', 'Content-Type': 'application/json' }, body: '{"a":1}' });
    expect(res.status).toBe(201);
    expect(res.headers.get('set-cookie')).toContain('sid=1');
    expect(await res.json()).toEqual({ ok: true });
    expect(seen.at(-1)).toMatchObject({ url: '/api/videos?page=1', origin: 'http://panel.test', body: '{"a":1}' });
    expect(seen.at(-1)?.xff).toContain('127.0.0.1');
  });

  it('ends the request to the API when the visitor goes away mid-answer', async () => {
    let closed: () => void;
    const gone = new Promise<void>((resolve) => (closed = resolve));
    const endless = http.createServer((_req, res) => {
      res.writeHead(200, { 'Content-Type': 'video/mp4' });
      res.write('x');
      res.on('close', () => closed());
    });
    const front = http.createServer(createHandler({ apiUrl: `http://127.0.0.1:${await listen(endless)}`, distDir: tmpdir() }));
    const port = await listen(front);
    const abort = new AbortController();
    const res = await fetch(`http://127.0.0.1:${port}/api/videos/1/file`, { signal: abort.signal });
    await res.body!.getReader().read();
    abort.abort();
    // Resolves only when the API saw its request end.
    await expect(gone).resolves.toBeUndefined();
    endless.closeAllConnections();
    endless.close();
    front.close();
  });

  it('answers 502 in the API error format when the API is down', async () => {
    const down = http.createServer(createHandler({ apiUrl: 'http://127.0.0.1:1', distDir: tmpdir() }));
    const port = await listen(down);
    const res = await fetch(`http://127.0.0.1:${port}/api/health`);
    expect(res.status).toBe(502);
    expect(await res.json()).toMatchObject({ error: 'service_unavailable' });
    down.close();
  });

  it('serves a public page with its own head, robots.txt and a 404 for an impossible address', async () => {
    const page = await fetch(`${base}/blog`, { headers: { 'x-forwarded-host': 'example.com', 'x-forwarded-proto': 'https' } });
    expect(page.status).toBe(200);
    const text = await page.text();
    expect(text).toContain('<link rel="canonical" href="https://example.com/blog" />');
    expect(text).not.toContain('<title>Tríade</title>');
    expect(page.headers.get('content-security-policy')).toContain('https://www.youtube-nocookie.com');
    expect(seen.at(-1)?.url).toBe('/api/public/blog');

    await fetch(`${base}/blog/energia?page=3`);
    expect(seen.at(-1)?.url).toBe('/api/public/blog/energia?page=3');
    await fetch(`${base}/blog/energia?page=abc`);
    expect(seen.at(-1)?.url).toBe('/api/public/blog/energia');

    const calls = seen.length;
    const bad = await fetch(`${base}/blog/..%2Fadmin/x`);
    expect(bad.status).toBe(404);
    expect(seen.length).toBe(calls);

    const robots = await fetch(`${base}/robots.txt`, { headers: { 'x-forwarded-host': 'evil.com/<x>' } });
    expect(await robots.text()).toContain('Disallow: /\n\nSitemap: http://localhost/sitemap.xml');
  });
});
