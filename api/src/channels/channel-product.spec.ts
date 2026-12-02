import { describe, expect, it } from 'vitest';
import { validProduct } from '../../test/fixtures/product.js';
import { parseProduct, paymentUrlSchema, productMissing, productSchema, publicProduct } from './channel-product.js';

const stored = (over = {}) => ({ ...validProduct(over), updatedAt: '2026-12-02T00:00:00.000Z' });

describe('channel product', () => {
  it('accepts a full product and trims its texts', () => {
    const p = productSchema.parse(validProduct({ title: '  Riqueza sem sorte  ' }));
    expect(p.title).toBe('Riqueza sem sorte');
  });

  it('takes only https payment links', () => {
    expect(paymentUrlSchema.safeParse('https://pay.example.com/x?a=1').success).toBe(true);
    for (const bad of ['https:pay.example.com/x', 'https:\\\\pay.example.com', 'http://pay.example.com', 'javascript:alert(1)', 'data:text/html,x', 'https://localhost', 'https://user:pw@pay.example.com', 'pay.example.com', '']) {
      expect(paymentUrlSchema.safeParse(bad).success).toBe(false);
    }
  });

  it('refuses markup, a short withdrawal period, no chapters and unknown fields', () => {
    const bad = [
      validProduct({ headline: 'Oi <script>' }),
      validProduct({ withdrawalDays: 6 }),
      validProduct({ chapters: [] }),
      validProduct({ faq: [{ question: 'a', answer: '<b>x</b>' }] }),
      validProduct({ seller: { name: 'Fulano de Tal', taxId: '00.000.000/0001-00', address: 'Rua Exemplo, 100', email: 'not-an-email' } }),
      validProduct({ seller: { name: 'x', taxId: '00.000.000/0001-00', address: 'Rua Exemplo, 100', email: 'a@example.com' } }),
      validProduct({ seller: { name: 'Fulano de Tal', taxId: '123', address: 'Rua Exemplo, 100', email: 'a@example.com' } }),
      validProduct({ seller: { name: 'Fulano de Tal', taxId: '00.000.000/0001-00', address: 'x', email: 'a@example.com' } }),
      validProduct({ title: 'Duas\nlinhas' }),
      validProduct({ chapters: [{ title: 'a', summary: 'duas\nlinhas' }] }),
      { ...validProduct(), oldPrice: 'R$ 67' },
      { ...validProduct(), countdown: '2026-12-31' },
    ];
    for (const b of bad) expect(productSchema.safeParse(b).success).toBe(false);
  });

  it('says what keeps a product off the public page', () => {
    expect(productMissing(validProduct())).toEqual([]);
    expect(productSchema.safeParse(validProduct({ seller: { name: 'Fulano de Tal', taxId: '123.456.789-09', address: 'Rua Exemplo, 100', email: 'a@example.com' } })).success).toBe(true);
    expect(productSchema.safeParse(validProduct({ legalNotice: 'Uma linha.\n\nOutra linha.' })).success).toBe(true);
    expect(productMissing(validProduct({ paymentUrl: null, seller: { name: 'Fulano', taxId: '', address: '', email: '' } }))).toEqual(['paymentUrl', 'seller.taxId', 'seller.address', 'seller.email']);
  });

  it('shows the product to the public only when it can sell', () => {
    expect(publicProduct(stored())).toMatchObject({ title: 'Riqueza sem sorte', paymentUrl: 'https://pay.example.com/riqueza' });
    expect(publicProduct(stored())).not.toHaveProperty('updatedAt');
    expect(publicProduct(stored({ paymentUrl: null }))).toBeNull();
    expect(publicProduct(stored({ seller: { name: 'Fulano', taxId: '', address: 'Rua Exemplo, 100', email: 'a@example.com' } }))).toBeNull();
  });

  it('reads a stored product defensively', () => {
    expect(parseProduct(stored())?.kicker).toBe('8 ideias');
    for (const v of [null, undefined, 'x', {}, { ...stored(), paymentUrl: 'javascript:alert(1)' }, { ...stored(), title: '<b>' }]) expect(parseProduct(v)).toBeNull();
    expect(publicProduct({ ...stored(), paymentUrl: 'http://pay.example.com' })).toBeNull();
  });
});
