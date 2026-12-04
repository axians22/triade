import { describe, expect, it } from 'vitest';
import { validProduct } from '../../test/fixtures/product.js';
import { offersSchema, parseOffers, publicOffers } from './channel-offers.js';

const free = { title: 'Free guide', description: 'Three habits.', price: '', url: 'https://example.com/guide' };
const paid = { title: 'Planner', description: 'One sheet a day.', price: 'R$ 9', url: 'https://pay.example.com/planner' };

describe('offers of a channel page', () => {
  it('takes at most six cards with https links and plain one-line text', () => {
    expect(offersSchema.safeParse([free, paid]).success).toBe(true);
    expect(offersSchema.safeParse(Array.from({ length: 7 }, () => free)).success).toBe(false);
    expect(offersSchema.safeParse([{ ...free, url: 'http://example.com' }]).success).toBe(false);
    expect(offersSchema.safeParse([{ ...free, url: 'javascript:alert(1)' }]).success).toBe(false);
    expect(offersSchema.safeParse([{ ...free, title: '<b>x</b>' }]).success).toBe(false);
    expect(offersSchema.safeParse([{ ...free, extra: 1 }]).success).toBe(false);
    expect(offersSchema.safeParse([{ ...free, description: 'a\u0000b' }]).success).toBe(false);
  });

  it('shows paid cards only with an identified seller, and nothing on a disconnected channel', () => {
    const offers = [free, paid];
    expect(publicOffers({ active: true, offers, product: null })).toEqual({ items: [free], seller: null, withdrawalDays: null });
    const product = { ...validProduct(), updatedAt: '2026-12-04T00:00:00.000Z' };
    expect(publicOffers({ active: true, offers, product })).toEqual({ items: offers, seller: validProduct().seller, withdrawalDays: validProduct().withdrawalDays });
    expect(publicOffers({ active: true, offers: [free], product })).toEqual({ items: [free], seller: null, withdrawalDays: null });
    expect(publicOffers({ active: false, offers, product })).toEqual({ items: [], seller: null, withdrawalDays: null });
  });

  it('reads a broken stored value as no cards', () => {
    expect(parseOffers({ nope: true })).toEqual([]);
  });
});
