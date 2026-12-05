import { z } from 'zod';

/**
 * The two stock photo sites whose keys the panel already holds. Only a photo id ever comes from the browser: the
 * address of the file is the one the site answers, and it is fetched only from the site's own hosts.
 */

export const PHOTO_PROVIDERS = ['pexels', 'pixabay'] as const;
export type PhotoProvider = (typeof PHOTO_PROVIDERS)[number];

export interface StockPhoto {
  id: string;
  /** A small version, shown while choosing. */
  thumbnail: string;
  /** The file to keep. */
  download: string;
  author: string;
  /** The photo's page on the site, for the credit. */
  pageUrl: string;
}

export const MAX_PHOTO_BYTES = 8 * 1024 * 1024;
const TIMEOUT_MS = 15_000;
const HOSTS: Record<PhotoProvider, readonly string[]> = { pexels: ['images.pexels.com'], pixabay: ['pixabay.com', 'cdn.pixabay.com'] };

export class StockPhotoError extends Error {}

const pexelsPhoto = z.object({ id: z.number().int(), url: z.string().max(500), photographer: z.string(), src: z.object({ original: z.string(), medium: z.string() }) });
const pexelsPage = z.object({ total_results: z.number().int().min(0), photos: z.array(pexelsPhoto) });
const pixabayHit = z.object({ id: z.number().int(), pageURL: z.string().max(500), user: z.string(), webformatURL: z.string(), largeImageURL: z.string() });
const pixabayPage = z.object({ totalHits: z.number().int().min(0), hits: z.array(pixabayHit) });

/** The photo's page for the credit link: an https address, else the site itself. It becomes a link in the panel. */
const credit = (provider: PhotoProvider, url: string) => (url.startsWith('https://') && URL.canParse(url) ? url : `https://${provider}.com/`);

const fromPexels = (p: z.output<typeof pexelsPhoto>): StockPhoto => ({
  id: String(p.id),
  thumbnail: p.src.medium,
  // Wide enough for the banner (2560 px).
  download: `${p.src.original.split('?')[0]}?auto=compress&cs=tinysrgb&w=2560`,
  author: p.photographer.slice(0, 200),
  pageUrl: credit('pexels', p.url),
});

const fromPixabay = (h: z.output<typeof pixabayHit>): StockPhoto => ({ id: String(h.id), thumbnail: h.webformatURL, download: h.largeImageURL, author: h.user.slice(0, 200), pageUrl: credit('pixabay', h.pageURL) });

/** An https address on one of the site's own hosts, else null. */
export function ownUrl(provider: PhotoProvider, value: string): URL | null {
  const url = URL.canParse(value) ? new URL(value) : null;
  return url && url.protocol === 'https:' && HOSTS[provider].includes(url.hostname) && !url.port && !url.username ? url : null;
}

async function getJson<T>(url: string, headers: Record<string, string>, schema: z.ZodType<T>): Promise<T> {
  // The URL may carry the key (Pixabay): it never goes into an error or a log.
  let res: Response;
  try {
    res = await fetch(url, { headers, signal: AbortSignal.timeout(TIMEOUT_MS), redirect: 'error' });
  } catch {
    throw new StockPhotoError('no answer');
  }
  if (!res.ok) throw new StockPhotoError(`HTTP ${res.status}`);
  const parsed = schema.safeParse(await res.json().catch(() => null));
  if (!parsed.success) throw new StockPhotoError('unexpected answer');
  return parsed.data;
}

export async function searchPhotos(provider: PhotoProvider, key: string, query: string, page: number, pageSize: number): Promise<{ items: StockPhoto[]; total: number }> {
  const q = encodeURIComponent(query);
  if (provider === 'pexels') {
    const res = await getJson(`https://api.pexels.com/v1/search?query=${q}&orientation=landscape&page=${page}&per_page=${pageSize}`, { Authorization: key }, pexelsPage);
    return { items: res.photos.map(fromPexels), total: res.total_results };
  }
  const res = await getJson(`https://pixabay.com/api/?key=${encodeURIComponent(key)}&q=${q}&image_type=photo&orientation=horizontal&safesearch=true&page=${page}&per_page=${pageSize}`, {}, pixabayPage);
  return { items: res.hits.map(fromPixabay), total: res.totalHits };
}

export async function getPhoto(provider: PhotoProvider, key: string, id: string): Promise<StockPhoto> {
  if (provider === 'pexels') return fromPexels(await getJson(`https://api.pexels.com/v1/photos/${encodeURIComponent(id)}`, { Authorization: key }, pexelsPhoto));
  const res = await getJson(`https://pixabay.com/api/?key=${encodeURIComponent(key)}&id=${encodeURIComponent(id)}`, {}, pixabayPage);
  if (!res.hits[0]) throw new StockPhotoError('photo not found');
  return fromPixabay(res.hits[0]);
}

/** The file itself: JPEG or PNG by its first bytes, at most MAX_PHOTO_BYTES, never from a redirect. */
export async function downloadPhoto(provider: PhotoProvider, address: string): Promise<{ bytes: Uint8Array<ArrayBuffer>; mime: 'image/jpeg' | 'image/png' }> {
  const url = ownUrl(provider, address);
  if (!url) throw new StockPhotoError('address outside the photo site');
  const chunks: Uint8Array[] = [];
  let size = 0;
  try {
    const res = await fetch(url, { signal: AbortSignal.timeout(TIMEOUT_MS), redirect: 'error' });
    if (!res.ok || !res.body) throw new StockPhotoError(`HTTP ${res.status}`);
    for await (const chunk of res.body) {
      size += chunk.byteLength;
      if (size > MAX_PHOTO_BYTES) throw new StockPhotoError('the file is too large');
      chunks.push(chunk);
    }
  } catch (err) {
    throw err instanceof StockPhotoError ? err : new StockPhotoError('download failed');
  }
  const bytes = new Uint8Array(Buffer.concat(chunks));
  const jpeg = bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff;
  const png = bytes[0] === 0x89 && bytes[1] === 0x50 && bytes[2] === 0x4e && bytes[3] === 0x47;
  if (!jpeg && !png) throw new StockPhotoError('not a JPEG or PNG');
  return { bytes, mime: jpeg ? 'image/jpeg' : 'image/png' };
}
