import { z } from 'zod';
import { parseProduct, paymentUrlSchema, type ChannelProduct } from './channel-product.js';

/**
 * Cards a channel's page shows besides its main product (ADR 0025): a title, a line of text, a price (empty means free)
 * and an https link. Like the product, there is no field for a pressure trick.
 */
export const OFFERS_MAX = 6;

const line = (max: number) => z.string().trim().max(max).regex(/^[^<>\p{Cc}\p{Zl}\p{Zp}]*$/u, 'must be one line of plain text');

export const offerSchema = z.strictObject({
  title: line(80).min(3),
  description: line(240).min(1),
  price: line(20),
  url: paymentUrlSchema,
});
export const offersSchema = z.array(offerSchema).max(OFFERS_MAX);
export type Offer = z.output<typeof offerSchema>;

export function parseOffers(value: unknown): Offer[] {
  const res = offersSchema.safeParse(value);
  return res.success ? res.data : [];
}

type Seller = ChannelProduct['seller'];

/** Who sells, once the four are filled on the product: nothing paid shows without it. */
export function identifiedSeller(product: unknown): Seller | null {
  const s = parseProduct(product)?.seller;
  return s && s.name && s.taxId && s.address && s.email ? s : null;
}

export interface PublicOffers {
  items: Offer[];
  /** Shown under the cards when one of them is paid. */
  seller: Seller | null;
  /** The days to give up a paid one, as the seller promised them on the product. */
  withdrawalDays: number | null;
}

/** The cards anyone may see: none on a disconnected channel; paid ones only with an identified seller. */
export function publicOffers(channel: { active: boolean; offers: unknown; product: unknown }): PublicOffers {
  if (!channel.active) return { items: [], seller: null, withdrawalDays: null };
  const seller = identifiedSeller(channel.product);
  const items = parseOffers(channel.offers).filter((o) => o.price === '' || seller);
  const paid = items.some((o) => o.price !== '');
  return { items, seller: paid ? seller : null, withdrawalDays: paid ? (parseProduct(channel.product)?.withdrawalDays ?? null) : null };
}
