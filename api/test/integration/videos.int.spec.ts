import { mkdir, rm, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import type { INestApplication } from '@nestjs/common';
import request from 'supertest';
import { afterAll, beforeAll, beforeEach, describe, expect, it, onTestFinished } from 'vitest';
import { PrismaService } from '../../src/prisma/prisma.service.js';
import { validNorth } from '../fixtures/north.js';
import { seedChannel, type SeededChannel } from '../fixtures/channel.js';
import { resetDatabase } from '../db/reset.js';
import { TEST_VIDEOS_DIR } from '../env.js';
import { createTestApp, loginAs, ORIGIN } from '../helpers/app.js';

describe('videos API (real database)', () => {
  let app: INestApplication;
  let prisma: PrismaService;
  let admin: string;
  let mod: string;
  let user: string;
  let seeded: SeededChannel;

  beforeAll(async () => {
    app = await createTestApp();
    prisma = app.get(PrismaService);
  });
  beforeEach(async () => {
    await resetDatabase(prisma);
    admin = await loginAs(app, 'owner@example.com', 'admin');
    mod = await loginAs(app, 'mod@example.com', 'moderator');
    user = await loginAs(app, 'ana@example.com', 'user');
    seeded = await seedChannel(app);
  });
  afterAll(async () => app.close());

  const api = () => request(app.getHttpServer());
  const post = (path: string, body: unknown = {}, cookie = mod) => api().post(path).set('Origin', ORIGIN).set('Cookie', cookie).send(body as object);
  const del = (id: string, cookie = admin) => api().delete(`/api/videos/${id}`).set('Origin', ORIGIN).set('Cookie', cookie);
  const create = (body: Record<string, unknown> = {}, cookie = mod) => post('/api/videos', { channelId: seeded.channelId, theme: 'Breathing after a long day', howItShouldBe: 'Slow, warm', ...body }, cookie);

  it('a moderator queues a video with the current north version and a SCRIPT job', async () => {
    const res = await create();
    expect(res.status).toBe(201);
    expect(res.body).toMatchObject({ state: 'QUEUED', theme: 'Breathing after a long day', howItShouldBe: 'Slow, warm', northVersion: 1, language: 'en', channelId: seeded.channelId });
    expect(res.body.jobs).toEqual([expect.objectContaining({ step: 'SCRIPT', status: 'PENDING', attempts: 0 })]);
    expect(res.body).not.toHaveProperty('videoPath');
  });

  it('staff watch the rendered MP4, whole or in ranges', async () => {
    const { body: video } = await create();
    const file = `/api/videos/${video.id}/file`;
    const get = (range?: string, cookie = mod) => {
      const req = api().get(file).set('Cookie', cookie);
      return range ? req.set('Range', range) : req;
    };
    expect(video.hasFile).toBe(false);
    await get().expect(404);

    await mkdir(join(TEST_VIDEOS_DIR, 'task-1'), { recursive: true });
    onTestFinished(() => rm(TEST_VIDEOS_DIR, { recursive: true, force: true }));
    await writeFile(join(TEST_VIDEOS_DIR, 'task-1', 'final-1.mp4'), '0123456789');
    await prisma.video.update({ where: { id: video.id }, data: { videoPath: 'task-1/final-1.mp4' } });
    expect((await api().get(`/api/videos/${video.id}`).set('Cookie', mod)).body.hasFile).toBe(true);

    const whole = await get().buffer(true).expect(200);
    expect(whole.headers).toMatchObject({ 'content-type': 'video/mp4', 'content-length': '10', 'accept-ranges': 'bytes', 'cache-control': 'private, no-store' });
    expect(Buffer.from(whole.body).toString()).toBe('0123456789');
    const part = await get('bytes=2-4').buffer(true).expect(206);
    expect(part.headers['content-range']).toBe('bytes 2-4/10');
    expect(Buffer.from(part.body).toString()).toBe('234');
    expect((await get('bytes=20-').expect(416)).headers['content-range']).toBe('bytes */10');

    await get(undefined, user).expect(403);
    await api().get(file).expect(401);
    // A stored path that leaves the videos folder is never opened.
    await prisma.video.update({ where: { id: video.id }, data: { videoPath: '../outside.mp4' } });
    await get().expect(404);
  });

  it('a north edited later does not change the queued video', async () => {
    const { body: video } = await create();
    await api().put(`/api/niches/${seeded.nicheId}/north`).set('Origin', ORIGIN).set('Cookie', admin).send({ ...validNorth, promise: 'new' });
    expect((await api().get(`/api/videos/${video.id}`).set('Cookie', mod)).body.northVersion).toBe(1);
    expect((await create()).body.northVersion).toBe(2);
  });

  it('validates the theme (<= 200) and "how it should be" (<= 1000)', async () => {
    expect((await create({ theme: '' })).status).toBe(400);
    expect((await create({ theme: 'x'.repeat(201) })).status).toBe(400);
    expect((await create({ howItShouldBe: 'x'.repeat(1001) })).status).toBe(400);
    expect((await create({ extra: 1 })).status).toBe(400);
    expect((await create({ theme: 'x'.repeat(200), howItShouldBe: 'y'.repeat(1000) })).status).toBe(201);
  });

  it('refuses unknown or disconnected channels and niches without a north', async () => {
    expect((await create({ channelId: '00000000-0000-4000-8000-000000000000' })).status).toBe(404);
    await prisma.youtubeChannel.update({ where: { id: seeded.channelId }, data: { active: false } });
    expect((await create()).body.error).toBe('channel_inactive');
    const other = await seedChannel(app, { language: 'es' });
    await prisma.nicheNorth.deleteMany({ where: { nicheId: other.nicheId } });
    expect((await create({ channelId: other.channelId })).body.error).toBe('north_missing');
  });

  it('lists newest first with pagination', async () => {
    for (const theme of ['one', 'two', 'three']) await create({ theme });
    const page1 = await api().get('/api/videos?pageSize=2').set('Cookie', mod);
    expect(page1.status).toBe(200);
    expect(page1.body).toMatchObject({ total: 3, page: 1, pageSize: 2 });
    expect(page1.body.items.map((v: { theme: string }) => v.theme)).toEqual(['three', 'two']);
    const page2 = await api().get('/api/videos?page=2&pageSize=2').set('Cookie', mod);
    expect(page2.body.items.map((v: { theme: string }) => v.theme)).toEqual(['one']);
    expect((await api().get('/api/videos?pageSize=500').set('Cookie', mod)).status).toBe(400);
  });

  it('retry: only a FAILED video, which goes back to QUEUED with its failed step re-armed', async () => {
    const { body: video } = await create();
    expect((await post(`/api/videos/${video.id}/retry`)).body.error).toBe('invalid_state');
    // After render_timeout the hung factory task is dropped, so the retry starts a new one.
    await prisma.video.update({ where: { id: video.id }, data: { state: 'FAILED', failedStep: 'RENDER', failureReason: 'render_timeout', factoryTaskId: 'task-hung' } });
    await prisma.videoJob.update({ where: { videoId_step: { videoId: video.id, step: 'SCRIPT' } }, data: { status: 'DONE' } });
    await prisma.videoJob.create({ data: { videoId: video.id, step: 'RENDER', status: 'DEAD', attempts: 5, lastError: 'x' } });
    const res = await post(`/api/videos/${video.id}/retry`);
    expect(res.status).toBe(200);
    expect(res.body).toMatchObject({ state: 'QUEUED', failedStep: null, failureReason: null });
    expect(res.body.jobs).toEqual([
      expect.objectContaining({ step: 'SCRIPT', status: 'DONE' }),
      expect.objectContaining({ step: 'RENDER', status: 'PENDING', attempts: 0, lastError: null }),
    ]);
    expect((await prisma.video.findUniqueOrThrow({ where: { id: video.id } })).factoryTaskId).toBeNull();
  });

  it('cancel: QUEUED or FAILED only; waiting jobs are dropped', async () => {
    const { body: video } = await create();
    const res = await post(`/api/videos/${video.id}/cancel`);
    expect(res.status).toBe(200);
    expect(res.body.state).toBe('CANCELLED');
    expect(res.body.jobs[0]).toMatchObject({ status: 'DEAD' });
    expect((await post(`/api/videos/${video.id}/cancel`)).body.error).toBe('invalid_state');
    expect((await post(`/api/videos/${video.id}/retry`)).body.error).toBe('invalid_state');
    const { body: running } = await create();
    await prisma.video.update({ where: { id: running.id }, data: { state: 'RENDERING' } });
    expect((await post(`/api/videos/${running.id}/cancel`)).status).toBe(409);
  });

  it('staff only; unknown ids 404', async () => {
    expect((await create({}, user)).status).toBe(403);
    expect((await api().get('/api/videos').set('Cookie', user)).status).toBe(403);
    expect((await api().get('/api/videos')).status).toBe(401);
    expect((await create({}, admin)).status).toBe(201);
    expect((await api().get('/api/videos/00000000-0000-4000-8000-000000000000').set('Cookie', mod)).status).toBe(404);
    expect((await post('/api/videos/00000000-0000-4000-8000-000000000000/retry')).status).toBe(404);
  });

  it('lists the videos of one channel only', async () => {
    const other = await seedChannel(app, { language: 'es' });
    await create({ theme: 'mine' });
    await create({ theme: 'theirs', channelId: other.channelId });
    const res = await api().get(`/api/videos?channelId=${seeded.channelId}`).set('Cookie', mod);
    expect(res.body).toMatchObject({ total: 1, page: 1 });
    expect(res.body.items[0]).toMatchObject({ theme: 'mine', nicheId: seeded.nicheId, nicheName: expect.any(String) });
    expect((await api().get('/api/videos?channelId=nope').set('Cookie', mod)).status).toBe(400);
  });

  it('delete: an admin removes a video that is not being made, with its jobs; the idea it came from stays', async () => {
    const { body: video } = await create();
    expect((await del(video.id)).body.error).toBe('invalid_state');
    expect((await del(video.id, mod)).status).toBe(403);
    await prisma.video.update({ where: { id: video.id }, data: { state: 'UPLOADED' } });
    const idea = await prisma.videoIdea.create({ data: { channelId: seeded.channelId, sourceVideoId: 'abc', source: {}, theme: 't', howItShouldBe: '', status: 'ACCEPTED', videoId: video.id } });
    expect((await del(video.id)).status).toBe(204);
    expect(await prisma.video.count()).toBe(0);
    expect(await prisma.videoJob.count()).toBe(0);
    expect((await prisma.videoIdea.findUniqueOrThrow({ where: { id: idea.id } })).videoId).toBeNull();
    expect((await del(video.id)).status).toBe(404);
  });

  it('overview: the counts, the videos waiting to be published and the latest ones, for staff', async () => {
    for (const theme of ['one', 'two', 'three']) await create({ theme });
    const rows = await prisma.video.findMany({ orderBy: { createdAt: 'asc' } });
    await prisma.video.update({ where: { id: rows[0]!.id }, data: { state: 'UPLOADED', youtubeVideoId: 'a', youtubePrivacy: 'public' } });
    await prisma.video.update({ where: { id: rows[1]!.id }, data: { state: 'UPLOADED', youtubeVideoId: 'b' } });
    const res = await api().get('/api/overview').set('Cookie', mod);
    expect(res.status).toBe(200);
    expect(res.body.counts).toEqual({ niches: 1, channels: 1, videosLive: 1, videosInProgress: 1 });
    expect(res.body.toPublish.total).toBe(1);
    expect(res.body.toPublish.items.map((v: { theme: string }) => v.theme)).toEqual(['two']);
    expect(res.body.latest.map((v: { theme: string }) => v.theme)).toEqual(['three', 'two', 'one']);
    expect(JSON.stringify(res.body)).not.toContain('videoPath');
    expect((await api().get('/api/overview').set('Cookie', user)).status).toBe(403);
    expect((await api().get('/api/overview')).status).toBe(401);
  });
});
