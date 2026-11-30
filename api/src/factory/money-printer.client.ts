import { z } from 'zod';
import { FactoryError, type FactoryTask, type RenderRequest, type VideoFactory } from './video-factory.js';

/** Per HTTP request to the factory (creating or reading a task is quick; the render runs in the background). */
export const FACTORY_REQUEST_TIMEOUT_MS = 15_000;

// MoneyPrinterTurbo v1.3.11 app/models/const.py
const TASK_STATE_FAILED = -1;
const TASK_STATE_COMPLETE = 1;

const createdSchema = z.object({ status: z.literal(200), data: z.object({ task_id: z.string().min(1).max(100) }) });
const taskSchema = z.object({
  status: z.literal(200),
  data: z.object({
    task_id: z.string(),
    state: z.number().int(),
    progress: z.number().optional(),
    videos: z.array(z.string()).nullish(),
    error: z.string().nullish(),
    failed_stage: z.string().nullish(),
  }),
});

/** MoneyPrinterTurbo v1.3.11 REST API (app/controllers/v1/video.py), authenticated with x-api-key. */
export class MoneyPrinterClient implements VideoFactory {
  constructor(
    private readonly baseUrl: string,
    private readonly apiKey: string,
    private readonly timeoutMs = FACTORY_REQUEST_TIMEOUT_MS,
  ) {}

  async createTask(req: RenderRequest): Promise<string> {
    const body = {
      video_subject: req.subject,
      video_script: req.script,
      video_terms: req.terms,
      video_aspect: req.aspect,
      video_language: req.language,
      video_source: req.stockSource,
      video_concat_mode: 'random',
      video_clip_duration: 5,
      video_count: 1,
      voice_name: req.voiceName,
      voice_volume: 1.0,
      voice_rate: 1.0,
      bgm_type: 'random',
      bgm_volume: 0.2,
      subtitle_enabled: true,
      subtitle_position: 'bottom',
      n_threads: 2,
    };
    const json = await this.request('POST', '/api/v1/videos', req.requestId, body);
    const parsed = createdSchema.safeParse(json);
    if (!parsed.success) throw new FactoryError('bad_response', 'The factory answered the task creation in an unexpected format');
    return parsed.data.data.task_id;
  }

  async getTask(taskId: string): Promise<FactoryTask> {
    const json = await this.request('GET', `/api/v1/tasks/${encodeURIComponent(taskId)}`, taskId);
    const parsed = taskSchema.safeParse(json);
    if (!parsed.success) throw new FactoryError('bad_response', 'The factory answered the task query in an unexpected format');
    const t = parsed.data.data;
    if (t.state === TASK_STATE_FAILED) return { state: 'failed', error: `${t.failed_stage ?? 'render'}: ${t.error ?? 'unknown error'}`.slice(0, 500) };
    if (t.state === TASK_STATE_COMPLETE) return { state: 'complete', videos: t.videos ?? [] };
    return { state: 'processing', progress: t.progress ?? 0 };
  }

  private async request(method: 'GET' | 'POST', path: string, requestId: string, body?: unknown): Promise<unknown> {
    let res: Response;
    try {
      const headers: Record<string, string> = { 'x-api-key': this.apiKey, 'x-task-id': requestId, accept: 'application/json' };
      const init: RequestInit =
        method === 'POST'
          ? { method, headers: { ...headers, 'content-type': 'application/json' }, body: JSON.stringify(body) }
          : { method, headers };
      res = await fetch(`${this.baseUrl}${path}`, { ...init, signal: AbortSignal.timeout(this.timeoutMs), redirect: 'error' });
    } catch (err) {
      throw new FactoryError('unavailable', `The factory could not be reached (${err instanceof Error ? err.name : 'error'})`);
    }
    const text = await res.text().catch(() => '');
    if (res.status === 401 || res.status === 403) throw new FactoryError('unauthorized', 'The factory refused FACTORY_API_KEY');
    if (res.status === 404) throw new FactoryError('not_found', 'The factory does not know this task');
    if (res.status === 429) throw new FactoryError('busy', 'The factory queue is full');
    if (res.status === 400 || res.status === 422) throw new FactoryError('rejected', `The factory rejected the request: ${messageOf(text)}`);
    if (!res.ok) throw new FactoryError('unavailable', `The factory answered ${res.status}`);
    try {
      return JSON.parse(text) as unknown;
    } catch {
      throw new FactoryError('bad_response', 'The factory answered something that is not JSON');
    }
  }
}

/** The factory's error message (its body is { status, message }), shortened. */
function messageOf(text: string): string {
  try {
    const m = (JSON.parse(text) as { message?: unknown }).message;
    return typeof m === 'string' ? m.slice(0, 300) : 'no message';
  } catch {
    return 'no message';
  }
}

/**
 * True when the factory answers GET /ping (MoneyPrinterTurbo's health route) within `timeoutMs` with anything but a
 * 5xx: an answer (even 401 or 404) means the server is up; the key itself is checked when a task is created.
 */
export async function factoryReachable(baseUrl: string, timeoutMs: number): Promise<boolean> {
  try {
    const res = await fetch(`${baseUrl}/ping`, { signal: AbortSignal.timeout(timeoutMs), redirect: 'error' });
    await res.body?.cancel().catch(() => undefined);
    return res.status < 500;
  } catch {
    return false;
  }
}
