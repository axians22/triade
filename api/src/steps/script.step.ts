import { Injectable, Logger, type OnModuleInit } from '@nestjs/common';
import { AiService } from '../ai/ai.service.js';
import { parseIdentity, withSignOff, withTagline } from '../channels/channel-identity.js';
import { AppException, ErrorCode } from '../common/errors/error-codes.js';
import { PermanentStepError, RetryableStepError } from '../queue/job-outcome.js';
import type { VideoStepResult } from '../queue/job-queue.service.js';
import { type StepContext, type StepHandler, VideoWorker } from '../queue/video-worker.js';
import { SettingsService } from '../settings/settings.service.js';
import { cleanNarration, scriptInput, scriptInstructions, scriptLength, scriptMaxTokens, scriptOutputSchema } from './script-prompt.js';

/** AI failures that no retry fixes until an admin acts: the video fails with this reason. */
const PERMANENT: Partial<Record<ErrorCode, string>> = {
  [ErrorCode.AI_BAD_OUTPUT]: 'script_invalid',
  [ErrorCode.AI_KEY_MISSING]: 'ai_key_missing',
  [ErrorCode.AI_KEY_INVALID]: 'ai_key_invalid',
};

/** SCRIPT: the free AI writes title, description, narration and stock-footage terms from the niche north. */
@Injectable()
export class ScriptStep implements StepHandler, OnModuleInit {
  readonly step = 'SCRIPT' as const;
  private readonly logger = new Logger(ScriptStep.name);

  constructor(
    private readonly worker: VideoWorker,
    private readonly ai: AiService,
    private readonly settings: SettingsService,
  ) {}

  onModuleInit(): void {
    this.worker.register(this);
  }

  async run({ video }: StepContext): Promise<VideoStepResult> {
    const length = scriptLength(video.north, await this.settings.get());
    // The channel identity (ADR 0018): its sign-off closes every script and its tagline every description.
    const identity = parseIdentity(video.channel.identity);
    let output;
    try {
      const res = await this.ai.generateJson(scriptOutputSchema(length), {
        name: 'script',
        instructions: scriptInstructions(video.channel.language, length),
        input: scriptInput(video.north, video, identity?.signOff),
        maxOutputTokens: scriptMaxTokens(length),
      });
      output = res.output;
      this.logger.log(`Script of video ${video.id} written by ${res.provider} (${res.model})`);
    } catch (err) {
      if (err instanceof AppException) {
        const reason = PERMANENT[err.code];
        if (reason) throw new PermanentStepError(reason, err.message);
        throw new RetryableStepError('ai_unavailable', `${err.code}: ${err.message}`);
      }
      throw err;
    }
    return {
      title: output.title,
      description: withTagline(output.description, identity?.tagline),
      script: withSignOff(cleanNarration(output.script), identity?.signOff),
      searchTerms: output.searchTerms,
      tags: output.tags,
    };
  }
}
