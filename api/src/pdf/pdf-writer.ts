import { deflateSync } from 'node:zlib';

/**
 * A small PDF writer (ADR 0023): text, rectangles and lines on pages, with the three Helvetica faces every PDF
 * reader has built in, so no font file is embedded and no package is needed. It covers the Latin alphabets
 * (Windows-1252: Portuguese, English, Spanish and their neighbours); any other character is dropped.
 *
 * Coordinates are in points from the TOP-left corner of the page; text is placed by its baseline.
 */

export type Font = 'regular' | 'bold' | 'italic';
const FONT_NAME: Record<Font, string> = { regular: 'F1', bold: 'F2', italic: 'F3' };
const BASE_FONT: Record<Font, string> = { regular: 'Helvetica', bold: 'Helvetica-Bold', italic: 'Helvetica-Oblique' };

/** Advance widths (per 1000 units of font size) of the characters 32 to 126, from the Adobe font metrics. */
// prettier-ignore
const REGULAR = [278,278,355,556,556,889,667,191,333,333,389,584,278,333,278,278,556,556,556,556,556,556,556,556,556,556,278,278,584,584,584,556,1015,667,667,722,722,667,611,778,722,278,500,667,556,833,722,778,667,778,722,667,611,722,667,944,667,667,611,278,278,278,469,556,333,556,556,500,556,556,278,556,556,222,222,500,222,833,556,556,556,556,333,500,278,556,500,722,500,500,500,334,260,334,584];
// prettier-ignore
const BOLD = [278,333,474,556,556,889,722,238,333,333,389,584,278,333,278,278,556,556,556,556,556,556,556,556,556,556,333,333,584,584,584,611,975,722,722,722,722,667,611,778,722,278,556,722,611,833,722,778,667,778,722,667,611,722,667,944,667,667,611,333,278,333,584,556,333,556,611,556,611,556,333,611,611,278,278,556,278,889,611,611,611,611,389,556,333,611,556,778,556,556,500,389,280,389,584];

/** Characters of Windows-1252 that are not in Latin-1, by their byte. */
const CP1252: Record<string, number> = {
  '€': 0x80, '‚': 0x82, 'ƒ': 0x83, '„': 0x84, '…': 0x85, '†': 0x86, '‡': 0x87, 'ˆ': 0x88, '‰': 0x89, 'Š': 0x8a, '‹': 0x8b, 'Œ': 0x8c, 'Ž': 0x8e,
  '‘': 0x91, '’': 0x92, '“': 0x93, '”': 0x94, '•': 0x95, '–': 0x96, '—': 0x97, '˜': 0x98, '™': 0x99, 'š': 0x9a, '›': 0x9b, 'œ': 0x9c, 'ž': 0x9e, 'Ÿ': 0x9f,
};
/** Widths of the characters that are not a plain or an accented letter: [regular, bold]. */
const SPECIAL: Record<string, [number, number]> = {
  '€': [556, 556], '…': [1000, 1000], '‘': [222, 278], '’': [222, 278], '‚': [222, 278], '“': [333, 500], '”': [333, 500], '„': [333, 500], '•': [350, 350], '–': [556, 556], '—': [1000, 1000],
  '™': [1000, 1000], '‹': [333, 333], '›': [333, 333], '«': [556, 556], '»': [556, 556], '¡': [333, 333], '¿': [611, 611], 'ª': [370, 370], 'º': [365, 365], '°': [400, 400], '§': [556, 556],
  '©': [737, 737], '®': [737, 737], '·': [278, 278], '¢': [556, 556], '£': [556, 556], '¥': [556, 556], '±': [584, 584], '×': [584, 584], '÷': [584, 584], '½': [834, 834], '¼': [834, 834],
  '¾': [834, 834], 'ß': [611, 611], 'Æ': [1000, 1000], 'æ': [889, 889], 'Œ': [1000, 1000], 'œ': [944, 944], 'Ø': [778, 778], 'ø': [611, 611], '¹': [333, 333], '²': [333, 333], '³': [333, 333],
  '\u00a0': [278, 278], '‰': [1000, 1000], '†': [556, 556], '‡': [556, 556], 'ƒ': [556, 556], 'ˆ': [333, 333], '˜': [333, 333], '´': [333, 333], '¨': [333, 333], '¸': [333, 333], '¯': [333, 333],
  '¦': [260, 280], '¬': [584, 584], 'µ': [556, 611], '¶': [537, 556], '¤': [556, 556], 'Ð': [722, 722], 'ð': [556, 611], 'Þ': [667, 667], 'þ': [556, 611],
};
/** What models like to write that Windows-1252 does not have. */
const REPLACE: Record<string, string> = { '→': '->', '←': '<-', '✓': '-', '✔': '-', '✕': 'x', '✗': 'x', '−': '-', '\u2010': '-', '\u2011': '-', '\u2012': '-', '\u2015': '—', '≤': '<=', '≥': '>=', '≠': '!=', '≈': '~', '\u2009': ' ', '\u202f': ' ', '\t': ' ' };

/** The Windows-1252 byte of a character, or null when the alphabet does not have it. */
function byteOf(ch: string): number | null {
  const code = ch.codePointAt(0)!;
  if (code >= 32 && code <= 126) return code;
  if (code >= 160 && code <= 255) return code;
  return CP1252[ch] ?? null;
}

/** The text as this writer can draw it: known replacements made, everything else outside the alphabet dropped. */
export function printable(text: string): string {
  let out = '';
  for (const ch of text.normalize('NFC')) {
    const rep = REPLACE[ch];
    if (rep !== undefined) out += rep;
    else if (byteOf(ch) !== null) out += ch;
  }
  return out;
}

function charWidth(ch: string, font: Font): number {
  const table = font === 'bold' ? BOLD : REGULAR;
  const code = ch.codePointAt(0)!;
  if (code >= 32 && code <= 126) return table[code - 32]!;
  const special = SPECIAL[ch];
  if (special) return special[font === 'bold' ? 1 : 0];
  // An accented letter is as wide as the letter under the accent.
  const base = ch.normalize('NFD').codePointAt(0)!;
  return base >= 32 && base <= 126 ? table[base - 32]! : 556;
}

/** The width of a line of text, in points. */
export function textWidth(text: string, font: Font, size: number): number {
  let units = 0;
  for (const ch of printable(text)) units += charWidth(ch, font);
  return (units * size) / 1000;
}

/** The text on one line no wider than `maxWidth`, ending in an ellipsis when it had to be cut. */
export function fitText(text: string, font: Font, size: number, maxWidth: number): string {
  const clean = printable(text);
  if (textWidth(clean, font, size) <= maxWidth) return clean;
  const first = wrapText(clean, font, size, maxWidth - textWidth('…', font, size))[0] ?? '';
  return `${first.trimEnd()}…`;
}

/** The text broken into lines no wider than `maxWidth`; a word longer than a line is cut. */
export function wrapText(text: string, font: Font, size: number, maxWidth: number): string[] {
  const lines: string[] = [];
  for (const paragraph of text.split('\n')) {
    let line = '';
    for (const word of printable(paragraph).split(' ').filter(Boolean)) {
      let rest = word;
      // A single word wider than a whole line: it starts on its own line and is cut where the line ends.
      while (textWidth(rest, font, size) > maxWidth) {
        if (line) {
          lines.push(line);
          line = '';
        }
        // One forward pass over the widths: measuring each shorter prefix again would cost the cube of the length.
        let cut = 0;
        let units = 0;
        while (cut < rest.length - 1) {
          units += charWidth(rest[cut]!, font);
          if (cut > 0 && (units * size) / 1000 > maxWidth) break;
          cut += 1;
        }
        lines.push(rest.slice(0, cut));
        rest = rest.slice(cut);
      }
      const next = line ? `${line} ${rest}` : rest;
      if (line && textWidth(next, font, size) > maxWidth) {
        lines.push(line);
        line = rest;
      } else {
        line = next;
      }
    }
    lines.push(line);
  }
  return lines;
}

const num = (n: number) => String(Math.round(n * 100) / 100);

/** "#1558f0" as the three numbers PDF wants (0 to 1). */
function rgb(hex: string): string {
  const m = /^#([0-9a-f]{2})([0-9a-f]{2})([0-9a-f]{2})$/i.exec(hex);
  if (!m) return '0 0 0';
  return m.slice(1).map((h) => num(Number.parseInt(h, 16) / 255)).join(' ');
}

function hexString(text: string): string {
  let out = '';
  for (const ch of printable(text)) out += byteOf(ch)!.toString(16).padStart(2, '0');
  return `<${out}>`;
}

/** A text for the document information, where any Unicode character is fine (UTF-16 with a byte order mark). */
function infoString(text: string): string {
  let out = 'feff';
  for (let i = 0; i < text.length; i += 1) out += text.charCodeAt(i).toString(16).padStart(4, '0');
  return `<${out}>`;
}

export interface TextOptions {
  font?: Font;
  size?: number;
  color?: string;
}

export class PdfWriter {
  private readonly pages: string[][] = [];
  private current = -1;

  constructor(
    readonly width: number,
    readonly height: number,
    private readonly info: { title: string; author: string },
  ) {}

  get pageCount(): number {
    return this.pages.length;
  }

  /** Adds a page and makes it the one being drawn; returns its index (0 for the first). */
  addPage(): number {
    this.pages.push([]);
    this.current = this.pages.length - 1;
    return this.current;
  }

  /** Goes back to a page added earlier (to fill a table of contents once the page numbers are known). */
  setPage(index: number): void {
    if (index < 0 || index >= this.pages.length) throw new RangeError('no such page');
    this.current = index;
  }

  private op(code: string): void {
    if (this.current < 0) this.addPage();
    this.pages[this.current]!.push(code);
  }

  rect(x: number, y: number, w: number, h: number, color: string): void {
    this.op(`${rgb(color)} rg ${num(x)} ${num(this.height - y - h)} ${num(w)} ${num(h)} re f`);
  }

  line(x1: number, y1: number, x2: number, y2: number, color: string, width = 0.5): void {
    this.op(`${rgb(color)} RG ${num(width)} w ${num(x1)} ${num(this.height - y1)} m ${num(x2)} ${num(this.height - y2)} l S`);
  }

  /** One line of text with its baseline at `y`. */
  text(text: string, x: number, y: number, { font = 'regular', size = 11, color = '#000000' }: TextOptions = {}): void {
    if (printable(text) === '') return;
    this.op(`BT ${rgb(color)} rg /${FONT_NAME[font]} ${num(size)} Tf ${num(x)} ${num(this.height - y)} Td ${hexString(text)} Tj ET`);
  }

  /** The file. Every page keeps the order in which it was added. */
  build(): Buffer {
    if (this.pages.length === 0) this.addPage();
    const objects: Buffer[] = [];
    const add = (body: string | Buffer) => objects.push(Buffer.isBuffer(body) ? body : Buffer.from(body, 'latin1'));
    const fonts = Object.keys(BASE_FONT) as Font[];
    const firstPage = 3 + fonts.length;
    const kids = this.pages.map((_, i) => `${firstPage + i * 2} 0 R`).join(' ');
    add('<< /Type /Catalog /Pages 2 0 R >>');
    add(`<< /Type /Pages /Kids [${kids}] /Count ${this.pages.length} >>`);
    for (const f of fonts) add(`<< /Type /Font /Subtype /Type1 /BaseFont /${BASE_FONT[f]} /Encoding /WinAnsiEncoding >>`);
    const resources = `<< /Font << ${fonts.map((f, i) => `/${FONT_NAME[f]} ${3 + i} 0 R`).join(' ')} >> >>`;
    this.pages.forEach((ops, i) => {
      const stream = deflateSync(Buffer.from(ops.join('\n'), 'latin1'));
      add(`<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${num(this.width)} ${num(this.height)}] /Resources ${resources} /Contents ${firstPage + i * 2 + 1} 0 R >>`);
      add(Buffer.concat([Buffer.from(`<< /Length ${stream.length} /Filter /FlateDecode >>\nstream\n`, 'latin1'), stream, Buffer.from('\nendstream', 'latin1')]));
    });
    const infoId = objects.length + 1;
    add(`<< /Title ${infoString(this.info.title)} /Author ${infoString(this.info.author)} /Producer ${infoString('Tríade')} >>`);

    // The second line holds four bytes above 127, the usual sign that the file is binary.
    const parts: Buffer[] = [Buffer.from('%PDF-1.4\n%\xe2\xe3\xcf\xd3\n', 'latin1')];
    const offsets: number[] = [];
    let at = parts[0]!.length;
    objects.forEach((body, i) => {
      offsets.push(at);
      const obj = Buffer.concat([Buffer.from(`${i + 1} 0 obj\n`, 'latin1'), body, Buffer.from('\nendobj\n', 'latin1')]);
      parts.push(obj);
      at += obj.length;
    });
    const xref = [`xref\n0 ${objects.length + 1}\n0000000000 65535 f \n`, ...offsets.map((o) => `${String(o).padStart(10, '0')} 00000 n \n`)].join('');
    parts.push(Buffer.from(`${xref}trailer\n<< /Size ${objects.length + 1} /Root 1 0 R /Info ${infoId} 0 R >>\nstartxref\n${at}\n%%EOF\n`, 'latin1'));
    return Buffer.concat(parts);
  }
}
