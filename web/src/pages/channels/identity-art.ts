import type { ChannelIdentity } from '../../lib/types.ts';

/** The avatar and the banner of a channel, drawn as SVG from its identity (ADR 0018). Sizes are YouTube's own. */
export const AVATAR_SIZE = 800;
export const BANNER = { width: 2560, height: 1440, safeWidth: 1546 } as const;

const FONT = "system-ui, -apple-system, 'Segoe UI', Roboto, Helvetica, Arial, sans-serif";

function xml(text: string): string {
  return text.replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;').replaceAll('"', '&quot;');
}

const HEX = /^#[0-9a-fA-F]{6}$/;
/** The colour when it is a plain #rrggbb, else a neutral one: nothing else goes into the SVG. */
const plainHex = (color: string, fallback: string) => (HEX.test(color) ? color : fallback);
const safe = (c: ChannelIdentity['colors']) => ({ background: plainHex(c.background, '#14161a'), primary: plainHex(c.primary, '#ffffff'), accent: plainHex(c.accent, '#5b5ff0') });

/** Up to two letters: the first letter of the first two words of the title. */
export function initials(title: string): string {
  const words = title.split(/[^\p{L}\p{N}]+/u).filter(Boolean);
  const letters = words.slice(0, 2).map((w) => [...w][0]!.toUpperCase());
  return letters.join('') || '?';
}

/** Black or white, whichever reads better on the colour. */
export function inkOn(hex: string): '#000000' | '#ffffff' {
  const [r, g, b] = [1, 3, 5].map((i) => {
    const c = Number.parseInt(hex.slice(i, i + 2), 16) / 255;
    return c <= 0.039_28 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
  }) as [number, number, number];
  return 0.2126 * r + 0.7152 * g + 0.0722 * b > 0.4 ? '#000000' : '#ffffff';
}

/** A font size that keeps the text inside the width (an estimate: the glyphs are about `ratio` of the size wide). */
function fit(text: string, width: number, max: number, ratio: number): number {
  return Math.round(Math.min(max, width / Math.max(1, [...text].length * ratio)));
}

/** Only a JPEG or PNG data URL goes into the SVG (an SVG drawn as an image loads nothing from outside). */
const PHOTO = /^data:image\/(jpeg|png);base64,[A-Za-z0-9+/=]+$/;
/** The background: the photo under a veil of the background colour, so the text still reads; else the colour alone. */
function backdrop(width: number, height: number, colour: string, veil: number, photo?: string): string {
  const solid = `<rect width="${width}" height="${height}" fill="${colour}"`;
  if (!photo || !PHOTO.test(photo)) return `${solid}/>`;
  return `<image href="${photo}" width="${width}" height="${height}" preserveAspectRatio="xMidYMid slice"/>${solid} fill-opacity="${veil}"/>`;
}

/** Square, with everything inside the circle YouTube cuts. */
export function avatarSvg(title: string, identity: Pick<ChannelIdentity, 'colors'>, photo?: string): string {
  const { background, primary, accent } = safe(identity.colors);
  const s = AVATAR_SIZE;
  const text = initials(title);
  return [
    `<svg xmlns="http://www.w3.org/2000/svg" width="${s}" height="${s}" viewBox="0 0 ${s} ${s}">`,
    backdrop(s, s, background, 0.45, photo),
    `<circle cx="${s / 2}" cy="${s / 2}" r="${s * 0.4}" fill="none" stroke="${accent}" stroke-width="${s * 0.03}"/>`,
    `<text x="${s / 2}" y="${s / 2}" fill="${primary}" font-family="${FONT}" font-weight="800" font-size="${text.length > 1 ? s * 0.36 : s * 0.46}" text-anchor="middle" dominant-baseline="central">${xml(text)}</text>`,
    '</svg>',
  ].join('');
}

/** 2560x1440, with the name and the tagline inside the middle strip every device shows. */
export function bannerSvg(title: string, identity: Pick<ChannelIdentity, 'colors' | 'tagline'>, photo?: string): string {
  const { background, primary, accent } = safe(identity.colors);
  const { width: w, height: h, safeWidth } = BANNER;
  const room = safeWidth - 120;
  const nameSize = fit(title, room, 150, 0.6);
  const tagSize = fit(identity.tagline, room, 60, 0.52);
  return [
    `<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}" viewBox="0 0 ${w} ${h}">`,
    backdrop(w, h, background, 0.58, photo),
    `<rect x="0" y="${h - 36}" width="${w}" height="36" fill="${accent}"/>`,
    `<text x="${w / 2}" y="${h / 2 - 30}" fill="${primary}" font-family="${FONT}" font-weight="800" font-size="${nameSize}" text-anchor="middle" dominant-baseline="central">${xml(title)}</text>`,
    `<rect x="${w / 2 - 90}" y="${h / 2 + 55}" width="180" height="10" rx="5" fill="${accent}"/>`,
    `<text x="${w / 2}" y="${h / 2 + 125}" fill="${inkOn(background)}" fill-opacity="0.88" font-family="${FONT}" font-weight="500" font-size="${tagSize}" text-anchor="middle" dominant-baseline="central">${xml(identity.tagline)}</text>`,
    '</svg>',
  ].join('');
}

export function svgDataUrl(svg: string): string {
  return `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`;
}

/**
 * Draws the SVG on a canvas and saves it as an image file for YouTube Studio: PNG, or JPEG for a name ending in .jpg
 * (art with a photo, which as a PNG can pass the 6 MB YouTube takes for a banner).
 */
export async function downloadImage(svg: string, width: number, height: number, fileName: string): Promise<void> {
  const img = new Image();
  img.src = svgDataUrl(svg);
  await img.decode();
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('This browser cannot draw the image.');
  ctx.drawImage(img, 0, 0, width, height);
  const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, fileName.endsWith('.jpg') ? 'image/jpeg' : 'image/png', 0.92));
  if (!blob) throw new Error('This browser cannot save the image.');
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = fileName;
  a.click();
  URL.revokeObjectURL(url);
}
