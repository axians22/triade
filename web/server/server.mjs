// The web container's server (docker-compose*.yaml): serves the built SPA from DIST_DIR and proxies /api to the
// API over the internal network, so the browser talks to one origin (cookies, Origin check). No dependencies:
// plain node:http, run by node:24-alpine as a non-root user.
import { createReadStream } from 'node:fs';
import { readFile, realpath, stat } from 'node:fs/promises';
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
  // youtube-nocookie.com: the video player on the public channel pages (/blog).
  'frame-src https://accounts.google.com/gsi/ https://www.youtube-nocookie.com',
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

const html = (text) => String(text).replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;').replaceAll('"', '&quot;');
const cut = (text, max) => {
  const flat = String(text ?? '').replace(/\s+/g, ' ').trim();
  return flat.length <= max ? flat : `${flat.slice(0, max - 1).trimEnd()}…`;
};

/**
 * The public address a /blog path reads from the API, or null for an address that cannot exist.
 * /blog -> the index, /blog/<slug> -> a channel, /blog/<slug>/<video id> -> a post.
 */
export function blogApiPath(pathname) {
  const m = /^\/blog(?:\/([a-z0-9]+(?:-[a-z0-9]+)*)(?:\/([A-Za-z0-9_-]{6,20}))?)?\/?$/.exec(pathname);
  if (!m) return null;
  return `/api/public/blog${m[1] ? `/${m[1]}` : ''}${m[2] ? `/${m[2]}` : ''}`;
}

/**
 * The <head> tags of a public page (ADR 0019): title, description, canonical address, Open Graph and, for a post,
 * schema.org VideoObject. Search engines and link previews read them without running the app.
 */
export function blogHead(pathname, data, origin) {
  const url = `${origin}${pathname.replace(/\/$/, '') || '/blog'}`;
  const channel = data.channel ?? (data.slug ? data : null);
  const post = data.channel ? data : null;
  const title = post ? `${post.title} · ${channel.title}` : channel ? (channel.identity ? `${channel.title}: ${channel.identity.tagline}` : channel.title) : 'Channels';
  const description = cut(post ? post.description || post.text : channel ? (channel.identity?.about ?? channel.title) : 'Channels and their videos.', 200);
  const image = post ? `https://i.ytimg.com/vi/${encodeURIComponent(post.id)}/hqdefault.jpg` : null;
  const tags = [
    `<title>${html(title)}</title>`,
    `<meta name="description" content="${html(description)}" />`,
    `<link rel="canonical" href="${html(url)}" />`,
    `<meta property="og:type" content="${post ? 'video.other' : 'website'}" />`,
    `<meta property="og:title" content="${html(title)}" />`,
    `<meta property="og:description" content="${html(description)}" />`,
    `<meta property="og:url" content="${html(url)}" />`,
    ...(image ? [`<meta property="og:image" content="${html(image)}" />`, '<meta name="twitter:card" content="summary_large_image" />'] : []),
  ];
  if (post) {
    const ld = {
      '@context': 'https://schema.org',
      '@type': 'VideoObject',
      name: post.title,
      description,
      thumbnailUrl: [image],
      uploadDate: post.publishedAt,
      embedUrl: `https://www.youtube-nocookie.com/embed/${post.id}`,
      contentUrl: `https://www.youtube.com/watch?v=${post.id}`,
      inLanguage: channel.language,
      publisher: { '@type': 'Organization', name: channel.title },
    };
    // A data block, never run; "<" is escaped so no text can close the tag.
    tags.push(`<script type="application/ld+json">${JSON.stringify(ld).replaceAll('<', '\\u003c')}</script>`);
  }
  return { head: tags.join('\n    '), language: channel?.language ?? 'en' };
}

/** index.html with the page's own <head> tags in place of the panel's <title>. */
export function withBlogHead(indexHtml, { head, language }) {
  return indexHtml.replace(/<title>[^<]*<\/title>/, () => head).replace(/<html lang="[^"]*">/, () => `<html lang="${html(language)}">`);
}

export function sitemapXml(origin, paths) {
  const urls = [{ path: '/blog' }, ...paths].map((p) => `  <url><loc>${html(`${origin}${p.path}`)}</loc>${p.updatedAt ? `<lastmod>${html(p.updatedAt.slice(0, 10))}</lastmod>` : ''}</url>`);
  return `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${urls.join('\n')}\n</urlset>\n`;
}

/** Only the public pages are for search engines; the panel is not. */
export function robotsTxt(origin) {
  return `User-agent: *\nAllow: /blog\nDisallow: /\n\nSitemap: ${origin}/sitemap.xml\n`;
}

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

/**
 * The site's own address for canonical links, the sitemap and robots.txt. `publicUrl` (PUBLIC_URL) when it is set:
 * these answers are cached, so they must not depend on a Host header a visitor chooses. Without it (local
 * development) the address the request came to.
 */
export function originOf(req, publicUrl) {
  if (publicUrl) return publicUrl;
  const proto = String(req.headers['x-forwarded-proto'] ?? 'http').split(',')[0].trim() === 'https' ? 'https' : 'http';
  const host = String(req.headers['x-forwarded-host'] ?? req.headers.host ?? 'localhost').split(',')[0].trim();
  return /^[A-Za-z0-9.-]+(?::\d{1,5})?$/.test(host) ? `${proto}://${host}` : `${proto}://localhost`;
}

/** PUBLIC_URL as an origin (scheme and host, no path), or '' when it is unset or not an http(s) URL. */
export function publicOrigin(value) {
  try {
    const u = new URL(String(value ?? ''));
    return u.protocol === 'https:' || u.protocol === 'http:' ? u.origin : '';
  } catch {
    return '';
  }
}

const sendText = (res, status, type, body, cache = 'public, max-age=300') => {
  res.writeHead(status, { ...SECURITY_HEADERS, 'Content-Type': type, 'Content-Length': Buffer.byteLength(body), 'Cache-Control': cache });
  res.end(body);
};

/**
 * The request handler. `apiUrl` is the API's base URL (http://api:3340); `distDir` the Vite build; `publicUrl` the
 * site's public address (PUBLIC_URL), used in the public pages' links.
 */
export function createHandler({ apiUrl, distDir, publicUrl = '' }) {
  const site = publicOrigin(publicUrl);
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

  /** A public read of the API over the internal network: { status, body } or null when it is not answering. */
  const readApi = async (req, apiPath) => {
    try {
      // The visitor's address goes along, so the API's per-IP limit counts the visitor and not this server.
      const remote = req.socket.remoteAddress ?? '';
      const forwarded = req.headers['x-forwarded-for'] ? `${req.headers['x-forwarded-for']}, ${remote}` : remote;
      const r = await fetch(new URL(apiPath, api), { headers: { accept: 'application/json', 'x-forwarded-for': forwarded }, signal: AbortSignal.timeout(4000), redirect: 'error' });
      return { status: r.status, body: r.ok ? await r.json() : null };
    } catch {
      return null;
    }
  };

  /** A public page: index.html with its own <head>; 404 for an address the API does not know. */
  const sendBlog = async (req, res, pathname, search) => {
    const apiPath = blogApiPath(pathname);
    // A channel's later pages (?page=2) have their own address and their own videos.
    const page = /^[1-9]\d{0,5}$/.test(search.get('page') ?? '') ? Number(search.get('page')) : 1;
    const paged = page > 1 && /^\/api\/public\/blog\/[^/]+$/.test(apiPath ?? '');
    const answer = apiPath ? await readApi(req, paged ? `${apiPath}?page=${page}` : apiPath) : { status: 404, body: null };
    const index = await readFile(path.join(root, 'index.html'), 'utf8');
    // Only "this address does not exist" is a 404. When the API is down, busy or limiting this visitor, the page is
    // served as it is and the app in the browser shows what happened.
    if (answer && (answer.status === 404 || answer.status === 400)) return sendText(res, 404, TYPES['.html'], index, 'no-cache');
    if (!answer?.body) return sendText(res, 200, TYPES['.html'], index, 'no-cache');
    const head = blogHead(paged ? `${pathname.replace(/\/$/, '')}?page=${page}` : pathname, answer.body, originOf(req, site));
    return sendText(res, 200, TYPES['.html'], withBlogHead(index, head), 'no-cache');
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
    if (pathname === '/robots.txt') return sendText(res, 200, TYPES['.txt'], robotsTxt(originOf(req, site)));
    if (pathname === '/sitemap.xml') {
      const answer = await readApi(req, '/api/public/blog/sitemap');
      if (!answer || !Array.isArray(answer.body)) return sendText(res, 503, TYPES['.txt'], 'The sitemap is not available now.', 'no-store');
      return sendText(res, 200, 'application/xml; charset=utf-8', sitemapXml(originOf(req, site), answer.body));
    }
    if (pathname === '/blog' || pathname.startsWith('/blog/')) {
      try {
        return await sendBlog(req, res, pathname, url.searchParams);
      } catch {
        // No index.html (a broken build): the fallback below answers.
      }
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
  const server = http.createServer(createHandler({ apiUrl, distDir, publicUrl: process.env.PUBLIC_URL }));
  server.listen(port, '0.0.0.0', () => console.log(JSON.stringify({ level: 'log', message: `Web listening on :${port}, API at ${apiUrl}` })));
  const stop = () => server.close(() => process.exit(0));
  process.on('SIGTERM', stop);
  process.on('SIGINT', stop);
}
