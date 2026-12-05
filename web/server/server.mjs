// The web container's server (docker-compose*.yaml): serves the built SPA from DIST_DIR and proxies /api to the
// API over the internal network, so the browser talks to one origin (cookies, Origin check). No dependencies:
// plain node:http, run by node:24-alpine as a non-root user.
import { createReadStream } from 'node:fs';
import { realpath, stat } from 'node:fs/promises';
import http from 'node:http';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.ico': 'image/x-icon',
  '.webp': 'image/webp',
  '.webm': 'video/webm',
  '.woff2': 'font/woff2',
  '.txt': 'text/plain; charset=utf-8',
};

/**
 * Content Security Policy: only this origin, plus Google Identity Services for "Sign in with Google"
 * (its script, button iframe and styles). Avatars come from Google's image hosts.
 */
export const CSP = [
  "default-src 'self'",
  "script-src 'self' https://accounts.google.com/gsi/client",
  "style-src 'self' 'unsafe-inline' https://accounts.google.com/gsi/style",
  'frame-src https://accounts.google.com/gsi/',
  "connect-src 'self' https://accounts.google.com/gsi/",
  // i.ytimg.com: the thumbnails of the outlier videos; Pexels and Pixabay: the photos offered for a channel identity.
  "img-src 'self' data: https://*.googleusercontent.com https://i.ytimg.com https://images.pexels.com https://pixabay.com https://cdn.pixabay.com",
  "font-src 'self'",
  "object-src 'none'",
  "base-uri 'self'",
  "form-action 'self'",
  "frame-ancestors 'none'",
].join('; ');

export const SECURITY_HEADERS = {
  'Content-Security-Policy': CSP,
  'X-Content-Type-Options': 'nosniff',
  'Referrer-Policy': 'strict-origin-when-cross-origin',
  // GIS opens its pop-up with window.opener: same-origin-allow-popups keeps that working.
  'Cross-Origin-Opener-Policy': 'same-origin-allow-popups',
  'Permissions-Policy': 'camera=(), microphone=(), geolocation=()',
  'X-Frame-Options': 'DENY',
};

/** Request headers never forwarded to the API (hop-by-hop). */
const HOP_BY_HOP = new Set(['connection', 'keep-alive', 'proxy-connection', 'transfer-encoding', 'upgrade', 'te', 'trailer']);

async function sendFile(res, file, cache) {
  const info = await stat(file);
  res.writeHead(200, {
    ...SECURITY_HEADERS,
    'Content-Type': TYPES[path.extname(file)] ?? 'application/octet-stream',
    'Content-Length': info.size,
    'Cache-Control': cache,
  });
  createReadStream(file).pipe(res);
}

/**
 * The regular file a decoded URL path names inside `root`, or null. Checked twice: the normalized path must stay in
 * `root`, and so must its real path once symlinks are resolved (a link in the build never leads outside it).
 */
export async function servableFile(root, pathname) {
  const base = path.resolve(root);
  const file = path.resolve(base, `.${path.posix.normalize(pathname)}`);
  if (!file.startsWith(base + path.sep)) return null;
  try {
    const [real, realBase] = await Promise.all([realpath(file), realpath(base)]);
    if (!real.startsWith(realBase + path.sep)) return null;
    return (await stat(real)).isFile() ? real : null;
  } catch {
    return null;
  }
}

/** The request handler. `apiUrl` is the API's base URL (http://api:3340); `distDir` the Vite build. */
export function createHandler({ apiUrl, distDir }) {
  const api = new URL(apiUrl);
  const root = path.resolve(distDir);

  const proxy = (req, res) => {
    const headers = {};
    for (const [k, v] of Object.entries(req.headers)) if (!HOP_BY_HOP.has(k) && v !== undefined) headers[k] = v;
    const remote = req.socket.remoteAddress ?? '';
    headers['x-forwarded-for'] = req.headers['x-forwarded-for'] ? `${req.headers['x-forwarded-for']}, ${remote}` : remote;
    headers['x-forwarded-proto'] = req.headers['x-forwarded-proto'] ?? 'http';
    headers['x-forwarded-host'] = req.headers['x-forwarded-host'] ?? req.headers.host ?? '';
    const upstream = http.request(
      { protocol: api.protocol, hostname: api.hostname, port: api.port, method: req.method, path: req.url, headers, timeout: 120_000 },
      (up) => {
        res.writeHead(up.statusCode ?? 502, up.headers);
        up.pipe(res);
      },
    );
    // A visitor who goes away (a video player does on every seek) ends the request to the API too.
    res.on('close', () => {
      if (!res.writableFinished) upstream.destroy();
    });
    upstream.on('timeout', () => upstream.destroy(new Error('upstream timeout')));
    upstream.on('error', () => {
      if (res.headersSent) return res.destroy();
      res.writeHead(502, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({ error: 'service_unavailable', message: 'The API is not answering' }));
    });
    req.pipe(upstream);
  };

  return async (req, res) => {
    const url = new URL(req.url ?? '/', 'http://local');
    if (url.pathname === '/api' || url.pathname.startsWith('/api/')) return proxy(req, res);
    if (req.method !== 'GET' && req.method !== 'HEAD') {
      res.writeHead(405, { ...SECURITY_HEADERS, Allow: 'GET, HEAD' });
      return res.end();
    }
    if (url.pathname === '/healthz') {
      res.writeHead(200, { 'Content-Type': 'text/plain' });
      return res.end('ok');
    }
    let pathname;
    try {
      pathname = decodeURIComponent(url.pathname);
    } catch {
      res.writeHead(400, SECURITY_HEADERS);
      return res.end();
    }
    const file = await servableFile(root, pathname);
    if (file) {
      // Vite fingerprints everything under /assets: cache those for a year; the rest is revalidated.
      const cache = pathname.startsWith('/assets/') ? 'public, max-age=31536000, immutable' : 'no-cache';
      try {
        return await sendFile(res, file, cache);
      } catch {
        // Gone since the check: the fallback below.
      }
    }
    if (path.extname(pathname) && pathname !== '/') {
      res.writeHead(404, SECURITY_HEADERS);
      return res.end();
    }
    // A panel route (/videos/123): the SPA's index.html, never cached.
    return sendFile(res, path.join(root, 'index.html'), 'no-cache');
  };
}

const isMain = process.argv[1] && fileURLToPath(import.meta.url) === path.resolve(process.argv[1]);
if (isMain) {
  const port = Number(process.env.PORT ?? 8080);
  const apiUrl = process.env.API_URL ?? 'http://api:3340';
  const distDir = process.env.DIST_DIR ?? path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'dist');
  const server = http.createServer(createHandler({ apiUrl, distDir }));
  server.listen(port, '0.0.0.0', () => console.log(JSON.stringify({ level: 'log', message: `Web listening on :${port}, API at ${apiUrl}` })));
  const stop = () => server.close(() => process.exit(0));
  process.on('SIGTERM', stop);
  process.on('SIGINT', stop);
}
