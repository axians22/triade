import { fitText, type Font, PdfWriter, textWidth, wrapText } from '../pdf/pdf-writer.js';
import { type EbookChapter, type EbookGift, type EbookOutline, ebookText } from './ebook.domain.js';

/** The pages of the book and of its gifts (ADR 0023): A5, one look, drawn with the PDF writer. */

const W = 420;
const H = 595;
const M = 46;
const INK = '#0d0d0f';
const SOFT = '#44464d';
const BLUE = '#1558f0';
const BLUE_SOFT = '#e6edff';
const LINE = '#d9d7cf';
const BODY = 11;
const LEAD = 16.5;
const BOTTOM = H - 58;

interface Meta {
  channelTitle: string;
  language: string;
}

/** Text that flows down the page and onto the next ones. */
class Flow {
  y = M;

  constructor(
    readonly pdf: PdfWriter,
    private readonly footer: string,
  ) {}

  page(): void {
    this.pdf.addPage();
    this.y = M + 14;
    // The cover is page 1 and has no number.
    const n = String(this.pdf.pageCount);
    this.pdf.text(fitText(this.footer, 'regular', 7.5, W - 2 * M - 40), M, H - 28, { size: 7.5, color: SOFT });
    this.pdf.text(n, W - M - textWidth(n, 'regular', 8), H - 28, { size: 8, color: SOFT });
  }

  /** Makes sure `height` more points fit on this page. */
  room(height: number): void {
    if (this.y + height > BOTTOM) this.page();
  }

  lines(lines: string[], opts: { font?: Font; size?: number; color?: string; lead?: number; x?: number } = {}): void {
    const { size = BODY, lead = size * 1.5, x = M } = opts;
    for (const line of lines) {
      this.room(lead);
      this.y += lead;
      this.pdf.text(line, x, this.y - lead * 0.28, { font: opts.font, size, color: opts.color ?? INK });
    }
  }

  paragraph(text: string, opts: { font?: Font; size?: number; color?: string; lead?: number; x?: number; width?: number; after?: number } = {}): void {
    const { font = 'regular', size = BODY, x = M, width = W - 2 * M, after = 9 } = opts;
    this.lines(wrapText(text, font, size, width), { ...opts, font, size, x, lead: opts.lead ?? (size === BODY ? LEAD : size * 1.3) });
    this.y += after;
  }
}

function cover(pdf: PdfWriter, o: { kicker: string; title: string; subtitle: string; number: string | null; channelTitle: string }): void {
  pdf.addPage();
  pdf.rect(0, 0, W, H, INK);
  pdf.text(o.kicker.toUpperCase(), M, 70, { font: 'bold', size: 9, color: '#b9c9ff' });
  let y = 78;
  for (const line of wrapText(o.title, 'bold', 34, W - 2 * M)) {
    y += 38;
    pdf.text(line, M, y, { font: 'bold', size: 34, color: '#ffffff' });
  }
  pdf.rect(M, y + 18, 46, 3, BLUE);
  y += 38;
  for (const line of wrapText(o.subtitle, 'italic', 12, W - 2 * M - 30)) {
    y += 17;
    pdf.text(line, M, y, { font: 'italic', size: 12, color: '#d8d8dc' });
  }
  if (o.number) pdf.text(o.number, M, H - 86, { font: 'bold', size: 110, color: BLUE });
  pdf.text(fitText(o.channelTitle.toUpperCase(), 'bold', 8, W - 2 * M), M, H - 46, { font: 'bold', size: 8, color: '#9a9ca4' });
}

function heading(flow: Flow, eyebrow: string, title: string): void {
  flow.pdf.text(eyebrow.toUpperCase(), M, flow.y + 8, { font: 'bold', size: 8, color: BLUE });
  flow.y += 20;
  flow.lines(wrapText(title, 'bold', 22, W - 2 * M), { font: 'bold', size: 22, lead: 27 });
  flow.pdf.rect(M, flow.y + 8, 36, 2.5, BLUE);
  flow.y += 28;
}

export interface BuiltPdf {
  bytes: Buffer;
  pages: number;
}

/** The book: cover, contents, the opening, one chapter after the other with its exercise, and the closing notice. */
export function buildBookPdf(m: { outline: EbookOutline; chapters: EbookChapter[] }, meta: Meta): BuiltPdf {
  const o = m.outline;
  const t = ebookText(meta.language);
  const pdf = new PdfWriter(W, H, { title: o.title, author: meta.channelTitle });
  cover(pdf, { kicker: `${o.chapters.length} ${o.unit}`, title: o.title, subtitle: o.subtitle, number: String(o.chapters.length), channelTitle: meta.channelTitle });

  const flow = new Flow(pdf, o.title);
  flow.page();
  const contentsPage = pdf.pageCount - 1;

  flow.page();
  heading(flow, t.intro, o.headline);
  for (const p of o.intro) flow.paragraph(p);

  const starts: number[] = [];
  m.chapters.forEach((chapter, i) => {
    flow.page();
    starts.push(pdf.pageCount);
    heading(flow, String(i + 1).padStart(2, '0'), o.chapters[i]!.title);
    flow.paragraph(o.chapters[i]!.summary, { font: 'italic', color: SOFT, after: 12 });
    for (const p of chapter.paragraphs) flow.paragraph(p);
    // The exercise sits in a tinted box that is never split between two pages.
    const inner = W - 2 * M - 28;
    const body = wrapText(chapter.exercise, 'regular', BODY, inner);
    const height = 34 + body.length * LEAD;
    flow.room(height + 8);
    flow.y += 6;
    pdf.rect(M, flow.y, W - 2 * M, height, BLUE_SOFT);
    pdf.rect(M, flow.y, 3, height, BLUE);
    pdf.text(t.exercise.toUpperCase(), M + 14, flow.y + 18, { font: 'bold', size: 8, color: BLUE });
    body.forEach((line, k) => pdf.text(line, M + 14, flow.y + 36 + k * LEAD, { size: BODY, color: INK }));
    flow.y += height + 8;
  });

  flow.page();
  flow.y = H / 2 - 60;
  flow.lines(wrapText(o.closing, 'bold', 20, W - 2 * M), { font: 'bold', size: 20, lead: 25 });
  flow.y += 26;
  flow.paragraph(`${t.notice} ${t.ai}`, { size: 8.5, color: SOFT });
  flow.paragraph(meta.channelTitle, { font: 'bold', size: 8.5, color: SOFT });

  const pages = pdf.pageCount;
  pdf.setPage(contentsPage);
  pdf.text(t.contents.toUpperCase(), M, M + 22, { font: 'bold', size: 8, color: BLUE });
  let y = M + 50;
  o.chapters.forEach((c, i) => {
    const page = String(starts[i]);
    const title = fitText(c.title, 'regular', 11.5, W - 2 * M - 70);
    pdf.text(String(i + 1).padStart(2, '0'), M, y, { font: 'bold', size: 11.5, color: BLUE });
    pdf.text(title, M + 30, y, { size: 11.5, color: INK });
    pdf.text(page, W - M - textWidth(page, 'regular', 11.5), y, { size: 11.5, color: SOFT });
    pdf.line(M, y + 10, W - M, y + 10, LINE);
    y += 30;
  });
  return { bytes: pdf.build(), pages };
}

/** A gift: a page or two with a list to read or a table to fill in by hand. */
export function buildGiftPdf(gift: EbookGift, about: { title: string; description: string; kind: 'list' | 'worksheet'; bookTitle: string }, meta: Meta): BuiltPdf {
  const t = ebookText(meta.language);
  const pdf = new PdfWriter(W, H, { title: about.title, author: meta.channelTitle });
  const flow = new Flow(pdf, `${about.title} · ${about.bookTitle}`);
  flow.page();
  heading(flow, t.gift, about.title);
  flow.paragraph(gift.intro, { color: SOFT, after: 14 });

  if (about.kind === 'worksheet' && gift.columns.length > 0) {
    const cols = gift.columns;
    const colW = (W - 2 * M) / cols.length;
    const rowH = 24;
    // The header grows to hold the longest column title.
    const titles = cols.map((c) => wrapText(c, 'bold', 8.5, colW - 10));
    const headH = 13 + Math.max(...titles.map((l) => l.length)) * 11;
    const header = () => {
      flow.room(headH + rowH * 2);
      pdf.rect(M, flow.y, W - 2 * M, headH, INK);
      titles.forEach((lines, i) => lines.forEach((line, k) => pdf.text(line, M + i * colW + 6, flow.y + 15.5 + k * 11, { font: 'bold', size: 8.5, color: '#ffffff' })));
      flow.y += headH;
    };
    header();
    // Two pages of blank rows at most: it is a sheet to print, not a notebook.
    for (let r = 0; r < 34; r += 1) {
      if (flow.y + rowH > BOTTOM) {
        if (pdf.pageCount >= 2) break;
        flow.page();
        header();
      }
      pdf.line(M, flow.y + rowH, W - M, flow.y + rowH, LINE);
      for (let i = 1; i < cols.length; i += 1) pdf.line(M + i * colW, flow.y, M + i * colW, flow.y + rowH, LINE);
      flow.y += rowH;
    }
  } else {
    gift.items.forEach((item, i) => {
      const body = wrapText(item, 'regular', BODY, W - 2 * M - 34);
      flow.room(body.length * LEAD + 8);
      pdf.text(String(i + 1).padStart(2, '0'), M, flow.y + LEAD * 0.72, { font: 'bold', size: BODY, color: BLUE });
      flow.lines(body, { x: M + 34, lead: LEAD });
      flow.y += 3;
      pdf.line(M, flow.y, W - M, flow.y, LINE);
      flow.y += 5;
    });
  }
  return { bytes: pdf.build(), pages: pdf.pageCount };
}
