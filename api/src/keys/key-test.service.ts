import { Injectable, Logger } from '@nestjs/common';
import { z } from 'zod';
import { AiService } from '../ai/ai.service.js';
import { AiProviderError } from '../ai/ai.types.js';
import { type AiProviderId, modelOf } from '../ai/provider-ids.js';
import { SettingsService } from '../settings/settings.service.js';
import { ApiKeysService } from './api-keys.service.js';
import { type HttpKeySlot, isAiSlot, type KeySlot } from './key-slots.js';

const AI_TIMEOUT_MS = 30_000;
const STOCK_TIMEOUT_MS = 10_000;
const answerSchema = z.object({ ok: z.boolean(), sum: z.number() });

export type KeyTestResult =
  | { slot: KeySlot; ok: true; ms: number; model?: string }
  | { slot: KeySlot; ok: false; ms: number; code: string; model?: string };

/** The request each non-AI key is tested with (one tiny real request). */
export const HTTP_TEST_URL: Record<HttpKeySlot, (key: string) => { url: string; headers: Record<string, string> }> = {
  pexels: (key) => ({ url: 'https://api.pexels.com/v1/search?query=test&per_page=1', headers: { Authorization: key } }),
  // Pixabay takes the key in the query string and asks for per_page >= 3. The URL is never logged.
  pixabay: (key) => ({ url: `https://pixabay.com/api/?key=${encodeURIComponent(key)}&q=test&per_page=3`, headers: {} }),
  // YouTube Data API v3: videos.list chart=mostPopular costs 1 quota unit. The key goes in the query string, never logged.
  youtube: (key) => ({ url: `https://www.googleapis.com/youtube/v3/videos?part=id&chart=mostPopular&maxResults=1&key=${encodeURIComponent(key)}`, headers: {} }),
};

/** Google API reasons that mean "out of quota" rather than "bad key". */
const QUOTA_REASONS = /quotaExceeded|dailyLimitExceeded|rateLimitExceeded|userRateLimitExceeded/;

/**
 * The admin's "Test key" button: one tiny real call with the saved key. For an AI, a structured answer from the
 * configured model (no model fallback, so a broken model shows); for Pexels and Pixabay, one search; for YouTube, one 1-unit videos.list. Always
 * answers (ok, or the failure code); never logs the key.
 */
@Injectable()
export class KeyTestService {
  private readonly logger = new Logger(KeyTestService.name);
  /** Overridable in tests. */
  fetchFn: typeof fetch = (input, init) => fetch(input, init);

  constructor(
    private readonly ai: AiService,
    private readonly keys: ApiKeysService,
    private readonly settings: SettingsService,
  ) {}

  test(slot: KeySlot): Promise<KeyTestResult> {
    return isAiSlot(slot) ? this.testAi(slot) : this.testHttp(slot);
  }

  private async testAi(provider: AiProviderId): Promise<KeyTestResult> {
    const model = modelOf(await this.settings.get(), provider);
    const started = Date.now();
    const fail = (code: string): KeyTestResult => ({ slot: provider, model, ok: false, ms: Date.now() - started, code });
    if ((await this.keys.resolve(provider)) === null) return fail('ai_key_missing');
    try {
      const res = await this.ai.provider(provider, { modelFallback: false }).completeJson({
        instructions: 'This is a connectivity test. Set ok to true and sum to the sum of the two numbers given.',
        input: '2 + 3',
        schema: answerSchema,
        name: 'key_test',
        model,
        signal: AbortSignal.timeout(AI_TIMEOUT_MS),
        timeoutMs: AI_TIMEOUT_MS,
        maxOutputTokens: 1_000,
      });
      // A model that answers but gets 2 + 3 wrong is not one to trust with a script.
      if (!res.output.ok || res.output.sum !== 5) return fail('ai_bad_output');
      return { slot: provider, model, ok: true, ms: Date.now() - started };
    } catch (err) {
      const code = err instanceof AiProviderError ? err.code : 'ai_unavailable';
      this.logger.warn(`Key test of ${provider} failed (${code})`);
      return fail(code);
    }
  }

  private async testHttp(provider: HttpKeySlot): Promise<KeyTestResult> {
    const started = Date.now();
    const fail = (code: string): KeyTestResult => ({ slot: provider, ok: false, ms: Date.now() - started, code });
    const key = await this.keys.resolve(provider);
    if (key === null) return fail('key_missing');
    const { url, headers } = HTTP_TEST_URL[provider](key);
    let status: number;
    let quota = false;
    try {
      const res = await this.fetchFn(url, { headers, signal: AbortSignal.timeout(STOCK_TIMEOUT_MS) });
      status = res.status;
      // Google answers 403 both for a key without the API enabled and for a spent quota: the reason tells them apart.
      if (status === 403) quota = QUOTA_REASONS.test(await res.text().catch(() => ''));
      else await res.body?.cancel();
    } catch (err) {
      const timedOut = err instanceof Error && (err.name === 'TimeoutError' || err.name === 'AbortError');
      this.logger.warn(`Key test of ${provider} failed (${timedOut ? 'timeout' : 'unreachable'})`);
      return fail(timedOut ? 'timeout' : 'unavailable');
    }
    if (status >= 200 && status < 300) return { slot: provider, ok: true, ms: Date.now() - started };
    // Pixabay answers 400 "Invalid or missing API key"; Pexels 401/403; YouTube 400 (bad key) or 403 (API off or quota).
    const code = quota ? 'rate_limited' : status === 400 || status === 401 || status === 403 ? 'key_invalid' : status === 429 ? 'rate_limited' : 'unavailable';
    this.logger.warn(`Key test of ${provider} failed (HTTP ${status})`);
    return fail(code);
  }
}
