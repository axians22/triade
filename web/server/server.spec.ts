// @vitest-environment node
import { mkdtempSync, mkdirSync, writeFileSync } from 'node:fs';
import http from 'node:http';
import type { AddressInfo } from 'node:net';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
// @ts-expect-error plain .mjs without types (it runs as is in the container)
import { createHandler } from './server.mjs';

let api: http.Server;
let web: http.Server;
let base = '';
const seen: { url?: string; origin?: string; xff?: string; body?: string }[] = [];

function listen(server: http.Server): Promise<number> {
  return new Promise((resolve) => server.listen(0, '127.0.0.1', () => resolve((server.address() as AddressInfo).port)));
}

beforeAll(async () => {
  const dist = mkdtempSync(path.join(tmpdir(), 'triade-web-'));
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
  });

  it('proxies /api with the body, the Origin header and cookies, and appends X-Forwarded-For', async () => {
    const res = await fetch(`${base}/api/videos?page=1`, { method: 'POST', headers: { Origin: 'http://panel.test', 'Content-Type': 'application/json' }, body: '{"a":1}' });
    expect(res.status).toBe(201);
    expect(res.headers.get('set-cookie')).toContain('sid=1');
    expect(await res.json()).toEqual({ ok: true });
    expect(seen.at(-1)).toMatchObject({ url: '/api/videos?page=1', origin: 'http://panel.test', body: '{"a":1}' });
    expect(seen.at(-1)?.xff).toContain('127.0.0.1');
  });

  it('answers 502 in the API error format when the API is down', async () => {
    const down = http.createServer(createHandler({ apiUrl: 'http://127.0.0.1:1', distDir: tmpdir() }));
    const port = await listen(down);
    const res = await fetch(`http://127.0.0.1:${port}/api/health`);
    expect(res.status).toBe(502);
    expect(await res.json()).toMatchObject({ error: 'service_unavailable' });
    down.close();
  });
});
