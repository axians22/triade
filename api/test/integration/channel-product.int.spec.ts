import type { INestApplication } from '@nestjs/common';
import request from 'supertest';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { PrismaService } from '../../src/prisma/prisma.service.js';
import { resetDatabase } from '../db/reset.js';
import { seedChannel, type SeededChannel } from '../fixtures/channel.js';
import { validProduct } from '../fixtures/product.js';
import { createTestApp, loginAs, ORIGIN } from '../helpers/app.js';

describe('channel product (real database)', () => {
  let app: INestApplication;
  let prisma: PrismaService;
  let admin: string;
  let mod: string;
  let seeded: SeededChannel;

  beforeAll(async () => {
    app = await createTestApp();
    prisma = app.get(PrismaService);
  });
  afterAll(async () => {
    await app.close();
  });
  beforeEach(async () => {
    await resetDatabase(prisma);
    admin = await loginAs(app, 'owner@example.com', 'admin');
    mod = await loginAs(app, 'mod@example.com', 'moderator');
    seeded = await seedChannel(app, { language: 'pt-BR', slug: 'motivation' });
    await prisma.youtubeChannel.update({ where: { id: seeded.channelId }, data: { title: 'Energia Instantânea', publicSlug: 'energia' } });
  });

  const put = (cookie: string, body: unknown, id = seeded.channelId) => request(app.getHttpServer()).put(`/api/channels/${id}/product`).set('Origin', ORIGIN).set('Cookie', cookie).send(body as object);
  const page = () => request(app.getHttpServer()).get('/api/public/blog/energia');

  it('an admin saves the product and the public page sells it', async () => {
    const before = await page().expect(200);
    expect(before.body.product).toBeNull();

    const saved = await put(admin, validProduct()).expect(200);
    expect(saved.body.product).toMatchObject({ title: 'Riqueza sem sorte', price: 'R$ 24' });
    expect(saved.body.productMissing).toEqual([]);

    const after = await page().expect(200);
    expect(after.body.product).toMatchObject({ headline: 'Construir riqueza sem depender da sorte', paymentUrl: 'https://pay.example.com/riqueza', seller: { name: 'Fulano de Tal' } });
    expect(after.body.product).not.toHaveProperty('updatedAt');

    const listed = await request(app.getHttpServer()).get('/api/channels').set('Cookie', mod).expect(200);
    expect(listed.body[0].product.title).toBe('Riqueza sem sorte');
  });

  it('keeps an incomplete product off the public page and says what is missing', async () => {
    const saved = await put(admin, validProduct({ paymentUrl: null, seller: { name: '', taxId: '', address: '', email: '' } })).expect(200);
    expect(saved.body.productMissing).toEqual(['paymentUrl', 'seller.name', 'seller.taxId', 'seller.address', 'seller.email']);
    expect((await page().expect(200)).body.product).toBeNull();

    await put(admin, validProduct({ seller: { name: 'Fulano', taxId: '123.456.789-09', address: '', email: 'a@example.com' } })).expect(200);
    const res = await page().expect(200);
    expect(res.body.product).toBeNull();
    expect(res.headers['cache-control']).toBe('no-cache');
    await put(admin, validProduct({ seller: { name: 'Fulano', taxId: '123', address: 'Rua Exemplo, 100', email: 'a@example.com' } })).expect(400);
  });

  it('a disconnected channel stops selling', async () => {
    await put(admin, validProduct()).expect(200);
    await request(app.getHttpServer()).delete(`/api/channels/${seeded.channelId}`).set('Origin', ORIGIN).set('Cookie', admin).expect(204);
    expect((await page().expect(200)).body.product).toBeNull();
  });

  it('removes the product', async () => {
    await put(admin, validProduct()).expect(200);
    const removed = await request(app.getHttpServer()).delete(`/api/channels/${seeded.channelId}/product`).set('Origin', ORIGIN).set('Cookie', admin).expect(200);
    expect(removed.body.product).toBeNull();
    expect((await page().expect(200)).body.product).toBeNull();
    const row = await prisma.youtubeChannel.findUniqueOrThrow({ where: { id: seeded.channelId } });
    expect(row.product).toBeNull();
  });

  it('refuses bad input and callers who are not admins', async () => {
    await put(mod, validProduct()).expect(403);
    await request(app.getHttpServer()).delete(`/api/channels/${seeded.channelId}/product`).set('Origin', ORIGIN).set('Cookie', mod).expect(403);
    await request(app.getHttpServer()).put(`/api/channels/${seeded.channelId}/product`).set('Origin', ORIGIN).send(validProduct()).expect(401);
    await put(admin, validProduct({ paymentUrl: 'javascript:alert(1)' })).expect(400);
    await put(admin, validProduct({ paymentUrl: 'http://pay.example.com' })).expect(400);
    await put(admin, validProduct({ headline: '<img src=x onerror=alert(1)>' })).expect(400);
    await put(admin, validProduct({ withdrawalDays: 3 })).expect(400);
    await put(admin, { ...validProduct(), oldPrice: 'R$ 67' }).expect(400);
    await put(admin, validProduct(), '00000000-0000-4000-8000-000000000000').expect(404);
    await request(app.getHttpServer()).delete('/api/channels/00000000-0000-4000-8000-000000000000/product').set('Origin', ORIGIN).set('Cookie', admin).expect(404);
    const row = await prisma.youtubeChannel.findUniqueOrThrow({ where: { id: seeded.channelId } });
    expect(row.product).toBeNull();
  });

  it('a stored product that no longer matches is ignored', async () => {
    await prisma.youtubeChannel.update({ where: { id: seeded.channelId }, data: { product: { title: 'old shape' } } });
    expect((await page().expect(200)).body.product).toBeNull();
    const listed = await request(app.getHttpServer()).get('/api/channels').set('Cookie', admin).expect(200);
    expect(listed.body[0]).toMatchObject({ product: null, productMissing: [] });
  });
});
