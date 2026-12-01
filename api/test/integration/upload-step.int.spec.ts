import { mkdir, mkdtemp, rm, symlink, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import type { INestApplication } from '@nestjs/common';
import { setupServer } from 'msw/node';
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, onTestFinished, vi } from 'vitest';
import { ChannelsService } from '../../src/channels/channels.service.js';
import { PrismaService } from '../../src/prisma/prisma.service.js';
import { JobQueue, LOCK_MS } from '../../src/queue/job-queue.service.js';
import { VideoWorker } from '../../src/queue/video-worker.js';
import { SettingsService } from '../../src/settings/settings.service.js';
import { type ResumableYoutubePublisher, YOUTUBE_PUBLISHER } from '../../src/youtube/youtube-publisher.js';
import { nextPacificMidnight } from '../../src/youtube/pacific-time.js';
import { resetDatabase } from '../db/reset.js';
import { TEST_VIDEOS_DIR } from '../env.js';
import { seedChannel, type SeededChannel } from '../fixtures/channel.js';
import { fakeYoutube, type FakeYoutube, quotaExceeded, SESSION, youtubeUploadHandlers } from '../fakes/youtube-upload.js';
import { createTestApp, setGoogleClient } from '../helpers/app.js';

const server = setupServer();
const KIB = 1024;
const FILE_BYTES = 600 * KIB;

describe('UPLOAD step (real database, faked Google and YouTube)', () => {
  let app: INestApplication;
  let prisma: PrismaService;
  let worker: VideoWorker;
  let seeded: SeededChannel;
  let yt: FakeYoutube;

  beforeAll(async () => {
    server.listen({ onUnhandledFrame: 'bypass' });
    app = await createTestApp();
    prisma = app.get(PrismaService);
    worker = app.get(VideoWorker);
    app.get<ResumableYoutubePublisher>(YOUTUBE_PUBLISHER).chunkBytes = 256 * KIB;
  });
  beforeEach(async () => {
    await resetDatabase(prisma);
    await setGoogleClient(app);
    app.get(SettingsService).invalidate();
    await rm(TEST_VIDEOS_DIR, { recursive: true, force: true });
    await mkdir(join(TEST_VIDEOS_DIR, 'task-1'), { recursive: true });
    await writeFile(join(TEST_VIDEOS_DIR, 'task-1', 'final-1.mp4'), Buffer.alloc(FILE_BYTES, 7));
    yt = fakeYoutube();
    yt.refresh.set('refresh-token-1', { accessToken: 'access-fresh' });
    server.use(...youtubeUploadHandlers(yt));
    // An expired access token: the step must refresh it first.
    seeded = await seedChannel(app, { language: 'pt-BR', accessToken: 'access-old', accessExpiresAt: new Date(Date.now() - 60_000) });
  });
  afterEach(() => {
    server.resetHandlers();
    vi.restoreAllMocks();
  });
  afterAll(async () => {
    await app.close();
    server.close();
    await rm(TEST_VIDEOS_DIR, { recursive: true, force: true });
  });

  async function renderedVideo(extra: { uploadedAt?: Date; youtubeVideoId?: string; videoPath?: string; uploadSessionUrl?: string; state?: 'RENDERED' | 'UPLOADED' } = {}) {
    const v = await prisma.video.create({
      data: {
        channelId: seeded.channelId, nicheNorthVersionId: seeded.northId, theme: 'theme', howItShouldBe: '', state: 'RENDERED',
        title: 'Respire <agora>', description: 'Dez minutos de calma.', script: 's', searchTerms: ['a', 'b', 'c'], tags: ['calma', 'respiração'],
        videoPath: 'task-1/final-1.mp4', ...extra,
      },
    });
    if ((extra.state ?? 'RENDERED') === 'RENDERED') await prisma.$transaction((tx) => app.get(JobQueue).enqueue(tx, v.id, 'UPLOAD'));
    return v.id;
  }
  const videoOf = (id: string) => prisma.video.findUniqueOrThrow({ where: { id }, include: { jobs: true } });
  const channel = () => prisma.youtubeChannel.findUniqueOrThrow({ where: { id: seeded.channelId } });

  it('refreshes the token, uploads in resumable chunks as private and stores the YouTube id', async () => {
    yt.refresh.set('refresh-token-1', { accessToken: 'access-fresh', rotatedRefreshToken: 'refresh-token-2' });
    const id = await renderedVideo();
    expect(await worker.runOnce()).toBe(true);

    const v = await videoOf(id);
    expect(v).toMatchObject({ state: 'UPLOADED', youtubeVideoId: 'yt-video-1' });
    expect(v.uploadedAt).toBeInstanceOf(Date);
    expect(yt.tokenRequests[0]!.get('grant_type')).toBe('refresh_token');
    expect(yt.tokenRequests[0]!.get('refresh_token')).toBe('refresh-token-1');

    const session = yt.sessions[0]!;
    expect(session.auth).toBe('Bearer access-fresh');
    expect(session.query.get('uploadType')).toBe('resumable');
    expect(session.query.get('part')).toBe('snippet,status');
    expect(session.headers).toEqual({ type: 'video/mp4', length: String(FILE_BYTES) });
    expect(session.metadata).toEqual({
      snippet: { title: 'Respire agora', description: 'Dez minutos de calma.', tags: ['calma', 'respiração'], defaultLanguage: 'pt-BR', defaultAudioLanguage: 'pt-BR' },
      status: { privacyStatus: 'private', selfDeclaredMadeForKids: false, containsSyntheticMedia: true },
    });
    expect(yt.chunks).toEqual([`bytes 0-262143/${FILE_BYTES}`, `bytes 262144-524287/${FILE_BYTES}`, `bytes 524288-614399/${FILE_BYTES}`]);
    expect(yt.received).toBe(FILE_BYTES);

    // The rotated refresh token and the new access token are stored encrypted.
    expect(await app.get(ChannelsService).tokens(seeded.channelId)).toMatchObject({ refreshToken: 'refresh-token-2', accessToken: 'access-fresh' });
    expect(Buffer.from((await channel()).refreshCiphertext!).toString('utf8')).not.toContain('refresh-token-2');
  });

  it('uses a still-valid access token without refreshing it', async () => {
    await app.get(ChannelsService).storeTokens(seeded.channelId, { accessToken: 'access-valid', accessExpiresAt: new Date(Date.now() + 3_600_000) });
    await renderedVideo();
    await worker.runOnce();
    expect(yt.tokenRequests).toHaveLength(0);
    expect(yt.sessions[0]!.auth).toBe('Bearer access-valid');
  });

  it('a refused refresh token (invalid_grant) fails the video with token_expired and marks the channel expired, without retries', async () => {
    yt.refresh.clear();
    const id = await renderedVideo();
    await worker.runOnce();
    const v = await videoOf(id);
    expect(v).toMatchObject({ state: 'FAILED', failedStep: 'UPLOAD', failureReason: 'token_expired' });
    expect(v.jobs[0]).toMatchObject({ status: 'DEAD', attempts: 1 });
    expect(await channel()).toMatchObject({ tokenState: 'expired', lastError: expect.stringMatching(/reconnect/) });
    expect(yt.sessions).toHaveLength(0);
  });

  it('an exhausted YouTube quota puts the job back until midnight Pacific, without using an attempt', async () => {
    yt.openReply = quotaExceeded;
    const id = await renderedVideo();
    const before = new Date();
    await worker.runOnce();
    const v = await videoOf(id);
    expect(v.state).toBe('UPLOADING');
    expect(v.jobs[0]).toMatchObject({ status: 'PENDING', attempts: 0 });
    expect(v.jobs[0]!.runAfter.getTime()).toBe(nextPacificMidnight(before).getTime());
  });

  it("the channel's own upload limit (400 uploadLimitExceeded) also waits for midnight Pacific", async () => {
    yt.openReply = () =>
      new Response(JSON.stringify({ error: { code: 400, message: 'The user has exceeded the number of videos they may upload.', errors: [{ reason: 'uploadLimitExceeded' }] } }), { status: 400 });
    const id = await renderedVideo();
    const before = new Date();
    await worker.runOnce();
    const v = await videoOf(id);
    expect(v.state).toBe('UPLOADING');
    expect(v.jobs[0]).toMatchObject({ status: 'PENDING', attempts: 0 });
    expect(v.jobs[0]!.runAfter.getTime()).toBe(nextPacificMidnight(before).getTime());
  });

  it('respects the daily upload cap of Settings, and the channel override', async () => {
    await app.get(SettingsService).update({ dailyUploadCap: 1 });
    await renderedVideo({ state: 'UPLOADED', uploadedAt: new Date(), youtubeVideoId: 'old' });
    const id = await renderedVideo();
    await worker.runOnce();
    expect((await videoOf(id)).jobs[0]).toMatchObject({ status: 'PENDING', attempts: 0, lastError: expect.stringMatching(/daily upload cap \(1\)/) });
    expect(yt.sessions).toHaveLength(0);

    await prisma.youtubeChannel.update({ where: { id: seeded.channelId }, data: { dailyUploadCap: 2 } });
    await prisma.videoJob.updateMany({ data: { runAfter: new Date() } });
    await worker.runOnce();
    expect(await videoOf(id)).toMatchObject({ state: 'UPLOADED' });
  });

  it('resumes the session after a dropped chunk', async () => {
    yt.failChunks = { count: 1, status: 503 };
    const id = await renderedVideo();
    await worker.runOnce();
    expect(await videoOf(id)).toMatchObject({ state: 'UPLOADED', youtubeVideoId: 'yt-video-1' });
    expect(yt.chunks).toContain(`bytes */${FILE_BYTES}`);
    expect(yt.received).toBe(FILE_BYTES);
  });

  it('other YouTube errors are retried with backoff', async () => {
    yt.openReply = () => new Response(JSON.stringify({ error: { code: 500, message: 'backend error' } }), { status: 500 });
    const id = await renderedVideo();
    await worker.runOnce();
    const v = await videoOf(id);
    expect(v.state).toBe('UPLOADING');
    expect(v.jobs[0]).toMatchObject({ status: 'PENDING', attempts: 1 });
    expect(v.jobs[0]!.runAfter.getTime()).toBeGreaterThan(Date.now() + 20_000);
  });

  it('an MP4 swapped for a symlink after RENDER is not uploaded', async () => {
    // A file the API can read but that lives outside the videos folder.
    const outside = await mkdtemp(join(tmpdir(), 'triade-outside-'));
    await writeFile(join(outside, 'secret.txt'), 'not a video');
    await rm(join(TEST_VIDEOS_DIR, 'task-1', 'final-1.mp4'));
    await symlink(join(outside, 'secret.txt'), join(TEST_VIDEOS_DIR, 'task-1', 'final-1.mp4'));
    onTestFinished(() => rm(outside, { recursive: true, force: true }));
    const id = await renderedVideo();
    await worker.runOnce();
    expect(await videoOf(id)).toMatchObject({ state: 'FAILED', failureReason: 'render_invalid' });
    expect(yt.sessions).toHaveLength(0);
  });

  it('a missing MP4 fails the video with render_invalid', async () => {
    const id = await renderedVideo({ videoPath: 'task-9/final-1.mp4' });
    await worker.runOnce();
    expect(await videoOf(id)).toMatchObject({ state: 'FAILED', failureReason: 'render_invalid' });
  });

  it('a commit that fails after a finished upload never uploads the video again', async () => {
    const id = await renderedVideo();
    vi.spyOn(app.get(JobQueue), 'complete').mockRejectedValueOnce(new Error('Connection terminated unexpectedly'));
    await worker.runOnce();

    // The YouTube id is stored at once; the job stays RUNNING so its lock expires (no retry with backoff).
    let v = await videoOf(id);
    expect(v).toMatchObject({ state: 'UPLOADING', youtubeVideoId: 'yt-video-1', uploadSessionUrl: null });
    expect(v.uploadedAt).toBeInstanceOf(Date);
    expect(v.jobs[0]).toMatchObject({ status: 'RUNNING', attempts: 1 });

    // The lock expires and the job is reclaimed: it completes without a second upload.
    expect(await worker.runOnce(new Date(Date.now() + LOCK_MS + 1_000))).toBe(true);
    v = await videoOf(id);
    expect(v).toMatchObject({ state: 'UPLOADED', youtubeVideoId: 'yt-video-1' });
    expect(yt.sessions).toHaveLength(1);
  });

  it('stores the upload session before sending chunks', async () => {
    yt.failChunks = { count: 1, status: 400 };
    const failed = await renderedVideo();
    await worker.runOnce();
    expect(await videoOf(failed)).toMatchObject({ state: 'FAILED', uploadSessionUrl: SESSION });

  });

  it('a restart in the middle of an upload resumes the stored session instead of opening another', async () => {
    yt.total = FILE_BYTES;
    yt.received = 256 * KIB;
    const id = await renderedVideo({ uploadSessionUrl: SESSION });
    await worker.runOnce();
    expect(await videoOf(id)).toMatchObject({ state: 'UPLOADED', youtubeVideoId: 'yt-video-1', uploadSessionUrl: null });
    expect(yt.sessions).toHaveLength(0);
    expect(yt.chunks).toEqual([`bytes */${FILE_BYTES}`, `bytes 262144-524287/${FILE_BYTES}`, `bytes 524288-614399/${FILE_BYTES}`]);
  });

  it('an expired stored session is replaced by a new one', async () => {
    yt.sessionGone = true;
    const id = await renderedVideo({ uploadSessionUrl: SESSION });
    await worker.runOnce();
    expect(await videoOf(id)).toMatchObject({ state: 'UPLOADED', youtubeVideoId: 'yt-video-1' });
    expect(yt.sessions).toHaveLength(1);
  });
});
