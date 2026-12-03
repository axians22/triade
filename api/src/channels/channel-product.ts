import { z } from 'zod';

/**
 * What a channel sells on its public page (ADR 0021): one digital product, described by an admin. Tríade takes no
 * payment: the Buy button opens a link the admin pastes. Everything is plain text; there is no field for a
 * crossed-out price, a countdown, a testimonial or a pop-up, so the page cannot show one.
 */

/** One line of plain text: the panel edits lists one item per line, so a line break would not survive an edit. */
const plain = (min: number, max: number) => z.string().trim().min(min).max(max).regex(/^[^<>\r\n]+$/, 'must be one line of plain text');
const optional = (max: number) => z.string().trim().max(max).regex(/^[^<>\r\n]*$/, 'must be one line of plain text');
/** Plain text that may have paragraphs. */
const text = (min: number, max: number) => z.string().trim().min(min).max(max).regex(/^[^<>]*$/, 'must be plain text');
/** Empty (not filled yet) or a value that passes the check. */
const emptyOr = (max: number, ok: (v: string) => boolean, message: string) => optional(max).refine((v) => v === '' || ok(v), message);
const digits = (v: string) => v.replaceAll(/\D/g, '').length;
const pair = <A extends string, B extends string>(a: A, aMax: number, b: B, bMax: number) =>
  z.strictObject({ [a]: plain(1, aMax), [b]: plain(1, bMax) } as Record<A | B, ReturnType<typeof plain>>);

/** The buyer's legal right to give up an online purchase lasts 7 days (CDC art. 49): never promise less. */
export const MIN_WITHDRAWAL_DAYS = 7;

/** Only https links leave the panel: no javascript:, data: or plain http. */
export const paymentUrlSchema = z
  .string()
  .trim()
  .max(500)
  .refine((v) => {
    // "https:host" parses as a URL but a browser reads it as a path of the page it is on.
    if (!/^https:\/\/[^/\\]/i.test(v)) return false;
    try {
      const u = new URL(v);
      return u.protocol === 'https:' && u.hostname.includes('.') && !u.username && !u.password;
    } catch {
      return false;
    }
  }, 'must be an https:// address');

export const productSchema = z.strictObject({
  /** The name of the product, on its cover. */
  title: plain(3, 80),
  /** The number and its unit, such as "8 ideias". */
  kicker: plain(2, 40),
  headline: plain(3, 120),
  subtitle: plain(10, 300),
  /** What it is, such as "Guia prático em PDF". */
  format: plain(2, 60),
  pages: z.number().int().min(1).max(5000).nullable(),
  /** As the buyer reads it, such as "R$ 24". */
  price: plain(1, 20),
  withdrawalDays: z.number().int().min(MIN_WITHDRAWAL_DAYS).max(90),
  paymentUrl: paymentUrlSchema.nullable(),
  fitYes: z.array(plain(1, 200)).max(6),
  fitNo: z.array(plain(1, 200)).max(6),
  chapters: z.array(pair('title', 80, 'summary', 240)).min(1).max(12),
  /** An excerpt copied from the product, shown before the offer. */
  sample: z.strictObject({ title: plain(1, 80), text: text(20, 2000) }).nullable(),
  /** How to use it, such as one card per week. */
  plan: z.array(z.strictObject({ label: plain(1, 30), title: plain(1, 60), text: plain(1, 240) })).max(6),
  gifts: z.array(pair('title', 80, 'description', 240)).max(4),
  faq: z.array(pair('question', 160, 'answer', 600)).max(12),
  closing: optional(120),
  legalNotice: text(0, 600),
  /** Who sells: shown in the footer. The page sells only when the four are filled. */
  seller: z.strictObject({
    name: emptyOr(120, (v) => v.length >= 3, 'must have at least 3 characters'),
    /** A CPF has 11 digits and a CNPJ 14; punctuation is free. */
    taxId: emptyOr(40, (v) => digits(v) === 11 || digits(v) === 14, 'must be a CPF (11 digits) or a CNPJ (14 digits)'),
    address: emptyOr(240, (v) => v.length >= 10, 'must have at least 10 characters'),
    email: z.union([z.literal(''), z.email().max(200)]),
  }),
});
export type ProductInput = z.output<typeof productSchema>;
export type ChannelProduct = ProductInput & { updatedAt: string };

const storedSchema = productSchema.extend({ updatedAt: z.string() });

/** Reads the stored product defensively (a JSON column): null when it is missing or no longer matches. */
export function parseProduct(value: unknown): ChannelProduct | null {
  const res = storedSchema.safeParse(value);
  return res.success ? res.data : null;
}

export const PRODUCT_REQUIREMENTS = ['paymentUrl', 'seller.name', 'seller.taxId', 'seller.address', 'seller.email', 'ebook'] as const;
export type ProductRequirement = (typeof PRODUCT_REQUIREMENTS)[number];

/**
 * What still keeps the product off the public page; empty when it can sell. `ebookPending` is true while the channel
 * has an e-book written by the AI that no admin has approved yet (ADR 0023): nobody sells a text nobody read.
 */
export function productMissing(p: ProductInput, ebookPending = false): ProductRequirement[] {
  const filled: Record<ProductRequirement, boolean> = {
    paymentUrl: p.paymentUrl !== null,
    'seller.name': p.seller.name !== '',
    'seller.taxId': p.seller.taxId !== '',
    'seller.address': p.seller.address !== '',
    'seller.email': p.seller.email !== '',
    ebook: !ebookPending,
  };
  return PRODUCT_REQUIREMENTS.filter((k) => !filled[k]);
}

export type PublicProduct = Omit<ChannelProduct, 'paymentUrl' | 'updatedAt'> & { paymentUrl: string };

/** The product as anyone may read it: only when it can sell (a payment link and an identified seller). */
export function publicProduct(value: unknown, ebookPending = false): PublicProduct | null {
  const p = parseProduct(value);
  if (!p || p.paymentUrl === null || productMissing(p, ebookPending).length > 0) return null;
  const { updatedAt: _updatedAt, ...rest } = p;
  return { ...rest, paymentUrl: p.paymentUrl };
}
