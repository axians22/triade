// @vitest-environment node
import { describe, expect, it } from 'vitest';
// @ts-expect-error plain .mjs without types (it runs as is in the container)
import { blogApiPath, blogHead, originOf, publicOrigin, robotsTxt, sitemapXml, withBlogHead } from './server.mjs';

const channel = { slug: 'energia', title: 'Energia <Instantânea>', language: 'pt-BR', identity: { tagline: 'Um minuto "de" foco', about: 'Todo dia, um minuto de foco.', colors: {} }, posts: 1, youtubeChannelId: 'UC1' };
const post = { id: 'VwSCg49tqDo', title: 'Foco </script><script>alert(1)</script>', description: '', text: 'Respire fundo. '.repeat(40), publishedAt: '2026-12-01T10:00:00.000Z', aspect: '9:16', tags: [], more: [], channel };

describe('public page head', () => {
  it('maps /blog addresses to the public API and refuses anything else', () => {
    expect(blogApiPath('/blog')).toBe('/api/public/blog');
    expect(blogApiPath('/blog/')).toBe('/api/public/blog');
    expect(blogApiPath('/blog/energia-instantanea')).toBe('/api/public/blog/energia-instantanea');
    expect(blogApiPath('/blog/energia/VwSCg49tqDo')).toBe('/api/public/blog/energia/VwSCg49tqDo');
    for (const bad of ['/blog/../admin/settings', '/blog/Energia', '/blog/a/b/c', '/blog/energia/x?y', '/blogx']) expect(blogApiPath(bad)).toBeNull();
  });

  it('writes the title, description and canonical address of a channel, escaped', () => {
    const { head, language } = blogHead('/blog/energia/', channel, 'https://example.com');
    expect(language).toBe('pt-BR');
    expect(head).toContain('<title>Energia &lt;Instantânea&gt;: Um minuto &quot;de&quot; foco</title>');
    expect(head).toContain('<meta name="description" content="Todo dia, um minuto de foco." />');
    expect(head).toContain('<link rel="canonical" href="https://example.com/blog/energia" />');
    expect(head).not.toContain('ld+json');
  });

  it('describes a post as a video, and no text can close the data block', () => {
    const { head } = blogHead('/blog/energia/VwSCg49tqDo', post, 'https://example.com');
    expect(head).toContain('<meta property="og:image" content="https://i.ytimg.com/vi/VwSCg49tqDo/hqdefault.jpg" />');
    expect(head).toContain('"@type":"VideoObject"');
    expect(head).toContain('"uploadDate":"2026-12-01T10:00:00.000Z"');
    expect(head.match(/<\/script>/g)).toHaveLength(1);
    expect(head).not.toContain('<script>alert');
    expect(/<meta name="description" content="([^"]*)"/.exec(head)![1]!.length).toBeLessThanOrEqual(200);
  });

  it('puts the head in index.html and sets the page language', () => {
    const out = withBlogHead('<!doctype html><html lang="en"><head><title>Tríade</title></head>', { head: '<title>$& X</title>', language: 'pt-BR' });
    expect(out).toBe('<!doctype html><html lang="pt-BR"><head><title>$& X</title></head>');
  });

  it('lists the public addresses for search engines and keeps the panel out', () => {
    const xml = sitemapXml('https://example.com', [{ path: '/blog/energia', updatedAt: '2026-12-01T10:00:00.000Z' }]);
    expect(xml).toContain('<url><loc>https://example.com/blog</loc></url>');
    expect(xml).toContain('<url><loc>https://example.com/blog/energia</loc><lastmod>2026-12-01</lastmod></url>');
    expect(robotsTxt('https://example.com')).toBe('User-agent: *\nAllow: /blog\nDisallow: /\n\nSitemap: https://example.com/sitemap.xml\n');
  });

  it('uses the configured public address, never a Host header, once PUBLIC_URL is set', () => {
    const forged = { headers: { host: 'evil.example', 'x-forwarded-host': 'evil.example', 'x-forwarded-proto': 'https' } };
    expect(publicOrigin('https://canais.example.com/painel/')).toBe('https://canais.example.com');
    expect(originOf(forged, publicOrigin('https://canais.example.com'))).toBe('https://canais.example.com');
    expect(publicOrigin('javascript:alert(1)')).toBe('');
    expect(publicOrigin(undefined)).toBe('');
    // Local development, no PUBLIC_URL: the address the request came to, when it is a plain host.
    expect(originOf(forged, '')).toBe('https://evil.example');
    expect(originOf({ headers: { host: 'a/<b>' } }, '')).toBe('http://localhost');
  });
});
