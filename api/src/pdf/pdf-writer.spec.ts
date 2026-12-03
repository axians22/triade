import { inflateSync } from 'node:zlib';
import { describe, expect, it } from 'vitest';
import { fitText, PdfWriter, printable, textWidth, wrapText } from './pdf-writer.js';

/** The page contents of a file, inflated, in page order. */
function streams(pdf: Buffer): string[] {
  const out: string[] = [];
  let from = 0;
  for (;;) {
    const start = pdf.indexOf('>>\nstream\n', from, 'latin1');
    if (start === -1) return out;
    const end = pdf.indexOf('\nendstream', start, 'latin1');
    out.push(inflateSync(pdf.subarray(start + 10, end)).toString('latin1'));
    from = end;
  }
}

describe('pdf writer', () => {
  it('keeps the Latin alphabets and drops what it cannot draw', () => {
    expect(printable('Ação — “não” é coração…')).toBe('Ação — “não” é coração…');
    expect(printable('a → b ✓ 🚀 日本')).toBe('a -> b -  ');
    expect(printable('tab\there')).toBe('tab here');
  });

  it('measures text with the font metrics', () => {
    expect(textWidth('Hello', 'regular', 10)).toBeCloseTo(22.78);
    expect(textWidth('Hello', 'bold', 10)).toBeCloseTo(24.45);
    // An accented letter is as wide as its letter.
    expect(textWidth('ação', 'regular', 10)).toBeCloseTo(textWidth('acao', 'regular', 10));
    expect(textWidth('', 'regular', 10)).toBe(0);
  });

  it('wraps at words, keeps blank lines and cuts a word longer than the line', () => {
    const lines = wrapText('um dois tres quatro cinco seis', 'regular', 10, 60);
    expect(lines.length).toBeGreaterThan(1);
    for (const l of lines) expect(textWidth(l, 'regular', 10)).toBeLessThanOrEqual(60);
    expect(lines.join(' ')).toBe('um dois tres quatro cinco seis');
    expect(wrapText('a\n\nb', 'regular', 10, 60)).toEqual(['a', '', 'b']);
    const cut = wrapText(`x ${'m'.repeat(40)}`, 'regular', 10, 60);
    for (const l of cut) expect(textWidth(l, 'regular', 10)).toBeLessThanOrEqual(60);
    expect(cut.join('').replaceAll(' ', '')).toBe(`x${'m'.repeat(40)}`);
  });

  it('cuts a very long word in one pass and fits a title on one line', () => {
    const started = performance.now();
    const lines = wrapText('a'.repeat(20_000), 'regular', 11, 300);
    expect(performance.now() - started).toBeLessThan(1000);
    expect(lines.join('')).toHaveLength(20_000);
    for (const l of lines) expect(textWidth(l, 'regular', 11)).toBeLessThanOrEqual(300);
    expect(fitText('curto', 'regular', 10, 100)).toBe('curto');
    const cut = fitText('um título muito comprido que não cabe nesta linha', 'regular', 10, 100);
    expect(cut.endsWith('…')).toBe(true);
    expect(textWidth(cut, 'regular', 10)).toBeLessThanOrEqual(100);
  });

  it('builds a file a reader can open: header, pages, cross-reference offsets and trailer', () => {
    const pdf = new PdfWriter(420, 595, { title: 'Ação', author: 'Canal' });
    pdf.addPage();
    pdf.rect(0, 0, 420, 100, '#0d0d0f');
    pdf.text('Olá, coração', 40, 60, { font: 'bold', size: 20, color: '#ffffff' });
    pdf.addPage();
    pdf.line(40, 50, 380, 50, '#1558f0');
    pdf.setPage(0);
    pdf.text('back on page one', 40, 90);
    const bytes = pdf.build();
    const text = bytes.toString('latin1');

    expect(pdf.pageCount).toBe(2);
    expect(text.startsWith('%PDF-1.4\n')).toBe(true);
    expect(text.trimEnd().endsWith('%%EOF')).toBe(true);
    expect(text).toContain('/Count 2');
    expect(text).toContain('/BaseFont /Helvetica-Bold /Encoding /WinAnsiEncoding');

    // Every offset of the cross-reference table points at the object it names.
    const xrefAt = Number(/startxref\n(\d+)\n/.exec(text)![1]);
    expect(text.slice(xrefAt, xrefAt + 4)).toBe('xref');
    const entries = [...text.slice(xrefAt).matchAll(/(\d{10}) 00000 n /g)].map((m) => Number(m[1]));
    expect(entries.length).toBeGreaterThan(5);
    entries.forEach((offset, i) => expect(text.slice(offset, offset + `${i + 1} 0 obj`.length)).toBe(`${i + 1} 0 obj`));

    const [first, second] = streams(bytes);
    // "Olá, coração" in Windows-1252, as a hex string.
    expect(first).toContain('<4f6ce12c20636f7261e7e36f> Tj');
    expect(first).toContain('back on page one'.split('').map((c) => c.charCodeAt(0).toString(16)).join(''));
    expect(first).toContain('0 495 420 100 re f');
    expect(second).toContain('40 545 m 380 545 l S');
  });

  it('refuses a page that does not exist and builds an empty document', () => {
    const pdf = new PdfWriter(100, 100, { title: 't', author: 'a' });
    expect(() => pdf.setPage(3)).toThrow(RangeError);
    expect(pdf.build().toString('latin1')).toContain('/Count 1');
  });
});
