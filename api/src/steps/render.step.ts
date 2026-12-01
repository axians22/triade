import { Inject, Injectable, Logger, type OnModuleInit } from '@nestjs/common';
import { AppConfig } from '../config/app-config.service.js';
import { writeFactoryKeys } from '../factory/factory-keys.js';
import { FactoryError, type FactoryTask, type RenderRequest, VIDEO_FACTORY, type VideoFactory } from '../factory/video-factory.js';
import { InvalidVideoFileError, resolveVideoFile } from '../factory/video-file.js';
import type { Settings } from '../generated/prisma/client.js';
import { ApiKeysService } from '../keys/api-keys.service.js';
import { PrismaService } from '../prisma/prisma.service.js';
import { PermanentStepError, RetryableStepError } from '../queue/job-outcome.js';
import type { VideoStepResult } from '../queue/job-queue.service.js';
import { type StepContext, type StepHandler, VideoWorker } from '../queue/video-worker.js';
import { SettingsService } from '../settings/settings.service.js';

/** The voice id the factory expects: "kokoro:<voice>" for Kokoro, the Edge-TTS name as is. */
export function factoryVoice(s: Pick<Settings, 'voiceProvider' | 'voiceName'>, channelVoice?: string | null): string {
  // A channel's own voice is always an Edge TTS one (ADR 0018) and wins over Settings.
  if (channelVoice) return channelVoice;
  return s.voiceProvider === 'kokoro' ? `kokoro:${s.voiceName}` : s.voiceName;
}

/** 16:9 for long videos, 9:16 for Shorts. */
export function factoryAspect(s: Pick<Settings, 'videoFormat'>): RenderRequest['aspect'] {
  return s.videoFormat === 'short' ? '9:16' : '16:9';
}

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

/**
 * RENDER: MoneyPrinterTurbo turns the script into an MP4 (ADR 0009). The task id is stored on the video first, so a
 * restart polls the same task instead of rendering twice.
 */
@Injectable()
export class RenderStep implements StepHandler, OnModuleInit {
  readonly step = 'RENDER' as const;
  private readonly logger = new Logger(RenderStep.name);
  /** How often the task is polled, and how long one attempt waits for it (plan: MP4 in at most 30 minutes). */
  pollMs = 5000;
  timeoutMs = 40 * 60 * 1000;

  constructor(
    private readonly worker: VideoWorker,
    @Inject(VIDEO_FACTORY) private readonly factory: VideoFactory | null,
    private readonly config: AppConfig,
    private readonly prisma: PrismaService,
    private readonly settings: SettingsService,
    private readonly keys: ApiKeysService,
  ) {}

  onModuleInit(): void {
    this.worker.register(this);
  }

  async run({ video }: StepContext): Promise<VideoStepResult> {
    const conf = this.config.factory;
    if (!this.factory || !conf) throw new PermanentStepError('factory_not_configured', 'Set FACTORY_URL, FACTORY_API_KEY, VIDEOS_DIR and FACTORY_KEYS_FILE');
    if (!video.script || !video.title || video.searchTerms.length === 0) throw new PermanentStepError('script_invalid', 'The video has no script to render');

    // The factory reads the stock-footage keys from this file on every call: the admin's latest keys apply.
    const [pexels, pixabay] = await Promise.all([this.keys.resolve('pexels'), this.keys.resolve('pixabay')]);
    if (!pexels && !pixabay) throw new PermanentStepError('stock_key_missing', 'Add the Pexels (or Pixabay) key in Settings');
    await writeFactoryKeys(conf.keysFile, { pexels, pixabay });

    let taskId = video.factoryTaskId;
    if (!taskId) {
      const s = await this.settings.get();
      const aspect = factoryAspect(s);
      taskId = await this.call(() =>
        this.factory!.createTask({
          subject: video.title!,
          script: video.script!,
          terms: video.searchTerms,
          aspect,
          language: video.channel.language,
          voiceName: factoryVoice(s, video.channel.voiceName),
          stockSource: pexels ? 'pexels' : 'pixabay',
          requestId: video.id,
        }),
      );
      await this.prisma.video.update({ where: { id: video.id }, data: { factoryTaskId: taskId, aspect } });
      this.logger.log(`Video ${video.id}: factory task ${taskId} created`);
    } else {
      this.logger.log(`Video ${video.id}: resuming factory task ${taskId}`);
    }

    const task = await this.waitFor(video.id, taskId);
    const reported = task.videos[0];
    if (!reported) throw await this.forget(video.id, new PermanentStepError('render_invalid', 'The factory finished without a video'));
    try {
      const file = await resolveVideoFile(conf.videosDir, reported);
      this.logger.log(`Video ${video.id}: MP4 ready (${Math.round(file.bytes / 1024 / 1024)} MB)`);
      return { videoPath: file.relativePath };
    } catch (err) {
      if (err instanceof InvalidVideoFileError) throw await this.forget(video.id, new PermanentStepError('render_invalid', err.message));
      throw err;
    }
  }

  private async waitFor(videoId: string, taskId: string): Promise<Extract<FactoryTask, { state: 'complete' }>> {
    const deadline = Date.now() + this.timeoutMs;
    for (;;) {
      let task: FactoryTask;
      try {
        task = await this.factory!.getTask(taskId);
      } catch (err) {
        // The factory lost the task (it keeps tasks in memory, so a factory restart forgets them): start over.
        if (err instanceof FactoryError && err.kind === 'not_found') throw await this.forget(videoId, new RetryableStepError('factory_unavailable', err.message));
        throw mapFactoryError(err);
      }
      if (task.state === 'complete') return task;
      if (task.state === 'failed') throw await this.forget(videoId, new RetryableStepError('render_failed', `The factory failed: ${task.error}`));
      // Keeps the task id: the next attempt polls the same task.
      if (Date.now() >= deadline) throw new RetryableStepError('render_timeout', 'The render is taking too long');
      await sleep(this.pollMs);
    }
  }

  /** Clears the task id so the next attempt creates a new task; returns `err` for throwing. */
  private async forget<E extends Error>(videoId: string, err: E): Promise<E> {
    await this.prisma.video.update({ where: { id: videoId }, data: { factoryTaskId: null } });
    return err;
  }

  private async call<T>(fn: () => Promise<T>): Promise<T> {
    try {
      return await fn();
    } catch (err) {
      throw mapFactoryError(err);
    }
  }
}

/** Factory errors as queue errors: configuration problems fail the video, the rest is retried. */
function mapFactoryError(err: unknown): unknown {
  if (!(err instanceof FactoryError)) return err;
  if (err.kind === 'unauthorized') return new PermanentStepError('factory_unauthorized', err.message);
  if (err.kind === 'rejected') return new PermanentStepError('render_rejected', err.message);
  return new RetryableStepError('factory_unavailable', err.message);
}
