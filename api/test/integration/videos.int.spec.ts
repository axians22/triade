import { mkdir, rm, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import type { INestApplication } from '@nestjs/common';
import request from 'supertest';
import { afterAll, beforeAll, beforeEach, describe, expect, it, onTestFinished } from 'vitest';
import { PrismaService } from '../../src/prisma/prisma.service.js';
import { ABOUT } from '../fixtures/about.js';
import { seedChannel, type SeededChannel } from '../fixtures/channel.js';
import { resetDatabase } from '../db/reset.js';
import { TEST_VIDEOS_DIR } from '../env.js';
import { createTestApp, ORIGIN } from '../helpers/app.js';

describe('videos API (real database)', () => {
  let app: INestApplication;
  let prisma: PrismaService;
  let seeded: SeededChannel;

  beforeAll(async () => {
    app = await createTestApp();
    prisma = app.get(PrismaService);
  });
  beforeEach(async () => {
    await resetDatabase(prisma);
    seeded = await seedChannel(app);
  });
  afterAll(async () => app.close());

  const api = () => request(app.getHttpServer());
  const post = (path: string, body: unknown = {}) => api().post(path).set('Origin', ORIGIN).send(body as object);
  const del = (id: string) => api().delete(`/api/videos/${id}`).set('Origin', ORIGIN);
  const create = (body: Record<string, unknown> = {}) => post('/api/videos', { channelId: seeded.channelId, topic: 'Breathing after a long day', howItShouldBe: 'Slow, warm', ...body });

  it('queues a video with a copy of the channel text and a SCRIPT job', async () => {
    const res = await create();
    expect(res.status).toBe(201);
    expect(res.body).toMatchObject({ state: 'QUEUED', topic: 'Breathing after a long day', howItShouldBe: 'Slow, warm', language: 'en', channelId: seeded.channelId });
    expect(res.body.jobs).toEqual([expect.objectContaining({ step: 'SCRIPT', status: 'PENDING', attempts: 0 })]);
    expect(res.body).not.toHaveProperty('videoPath');
  });

  it('serves the rendered MP4, whole or in ranges', async () => {
    const { body: video } = await create();
    const file = `/api/videos/${video.id}/file`;
    const get = (range?: string) => {
      const req = api().get(file);
      return range ? req.set('Range', range) : req;
    };
    expect(video.hasFile).toBe(false);
    await get().expect(404);

    await mkdir(join(TEST_VIDEOS_DIR, 'task-1'), { recursive: true });
    onTestFinished(() => rm(TEST_VIDEOS_DIR, { recursive: true, force: true }));
    await writeFile(join(TEST_VIDEOS_DIR, 'task-1', 'final-1.mp4'), '0123456789');
    await prisma.video.update({ where: { id: video.id }, data: { videoPath: 'task-1/final-1.mp4' } });
    expect((await api().get(`/api/videos/${video.id}`)).body.hasFile).toBe(true);

    const whole = await get().buffer(true).expect(200);
    expect(whole.headers).toMatchObject({ 'content-type': 'video/mp4', 'content-length': '10', 'accept-ranges': 'bytes', 'cache-control': 'private, no-store' });
    expect(Buffer.from(whole.body).toString()).toBe('0123456789');
    const part = await get('bytes=2-4').buffer(true).expect(206);
    expect(part.headers['content-range']).toBe('bytes 2-4/10');
    expect(Buffer.from(part.body).toString()).toBe('234');
    expect((await get('bytes=20-').expect(416)).headers['content-range']).toBe('bytes */10');

    // A stored path that leaves the videos folder is never opened.
    await prisma.video.update({ where: { id: video.id }, data: { videoPath: '../outside.mp4' } });
    await get().expect(404);
  });

  it('a channel text edited later does not change the queued video', async () => {
    const video = (await create()).body;
    await api().patch(`/api/channels/${seeded.channelId}`).set('Origin', ORIGIN).send({ about: 'Something new', durationMinMinutes: 2, durationMaxMinutes: 3 }).expect(200);
    expect(await prisma.video.findUniqueOrThrow({ where: { id: video.id } })).toMatchObject({ channelAbout: ABOUT, durationMinMinutes: 15, durationMaxMinutes: 25 });
    const later = (await create()).body;
    expect(await prisma.video.findUniqueOrThrow({ where: { id: later.id } })).toMatchObject({ channelAbout: 'Something new', durationMinMinutes: 2, durationMaxMinutes: 3 });
  });

  it('validates the topic (<= 200) and "how it should be" (<= 1000)', async () => {
    expect((await create({ topic: '' })).status).toBe(400);
    expect((await create({ topic: 'x'.repeat(201) })).status).toBe(400);
    expect((await create({ howItShouldBe: 'x'.repeat(1001) })).status).toBe(400);
    expect((await create({ extra: 1 })).status).toBe(400);
    expect((await create({ topic: 'x'.repeat(200), howItShouldBe: 'y'.repeat(1000) })).status).toBe(201);
  });

  it('refuses unknown or disconnected channels and channels with no text', async () => {
    expect((await create({ channelId: '00000000-0000-4000-8000-000000000000' })).status).toBe(404);
    await prisma.channel.update({ where: { id: seeded.channelId }, data: { active: false } });
    expect((await create()).body.error).toBe('channel_inactive');
    const other = await seedChannel(app, { language: 'es' });
    await prisma.channel.update({ where: { id: other.channelId }, data: { about: '  ' } });
    expect((await create({ channelId: other.channelId })).body.error).toBe('about_missing');
  });

  it('lists newest first with pagination', async () => {
    for (const topic of ['one', 'two', 'three']) await create({ topic });
    const page1 = await api().get('/api/videos?pageSize=2');
    expect(page1.status).toBe(200);
    expect(page1.body).toMatchObject({ total: 3, page: 1, pageSize: 2 });
    expect(page1.body.items.map((v: { topic: string }) => v.topic)).toEqual(['three', 'two']);
    const page2 = await api().get('/api/videos?page=2&pageSize=2');
    expect(page2.body.items.map((v: { topic: string }) => v.topic)).toEqual(['one']);
    expect((await api().get('/api/videos?pageSize=500')).status).toBe(400);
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

  it('unknown ids are 404', async () => {
    expect((await create({})).status).toBe(201);
    expect((await api().get('/api/videos/00000000-0000-4000-8000-000000000000')).status).toBe(404);
    expect((await post('/api/videos/00000000-0000-4000-8000-000000000000/retry')).status).toBe(404);
  });

  it('lists the videos of one channel only', async () => {
    const other = await seedChannel(app, { language: 'es' });
    await create({ topic: 'mine' });
    await create({ topic: 'theirs', channelId: other.channelId });
    const res = await api().get(`/api/videos?channelId=${seeded.channelId}`);
    expect(res.body).toMatchObject({ total: 1, page: 1 });
    expect(res.body.items[0]).toMatchObject({ topic: 'mine', channelId: seeded.channelId, channelName: expect.any(String) });
    expect((await api().get('/api/videos?channelId=nope')).status).toBe(400);
  });

  it('delete: removes a video that is not being made, with its jobs; the idea it came from stays', async () => {
    const { body: video } = await create();
    expect((await del(video.id)).body.error).toBe('invalid_state');
    await prisma.video.update({ where: { id: video.id }, data: { state: 'UPLOADED' } });
    const idea = await prisma.videoIdea.create({ data: { channelId: seeded.channelId, sourceVideoId: 'abc', source: {}, topic: 't', howItShouldBe: '', videoId: video.id } });
    expect((await del(video.id)).status).toBe(204);
    expect(await prisma.video.count()).toBe(0);
    expect(await prisma.videoJob.count()).toBe(0);
    expect((await prisma.videoIdea.findUniqueOrThrow({ where: { id: idea.id } })).videoId).toBeNull();
    expect((await del(video.id)).status).toBe(404);
  });
});
