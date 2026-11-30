import { mkdir, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { http, HttpResponse } from 'msw';
import { TEST_FACTORY_API_KEY, TEST_FACTORY_URL, TEST_VIDEOS_DIR } from '../env.js';

export interface FakeFactoryTask {
  state: number;
  progress?: number;
  videos?: string[];
  error?: string;
  failed_stage?: string;
}

export interface FakeFactory {
  created: Record<string, unknown>[];
  polls: string[];
  tasks: Map<string, FakeFactoryTask[]>;
  /** What the next POST /api/v1/videos returns: a task id whose polls answer the given sequence. */
  nextTask: { id: string; sequence: FakeFactoryTask[] } | null;
}

export function fakeFactory(): FakeFactory {
  return { created: [], polls: [], tasks: new Map(), nextTask: null };
}

/** A finished MP4 in the shared videos folder, as MoneyPrinterTurbo leaves it. Returns the URI it reports. */
export async function renderedFile(taskId: string, bytes = 2048): Promise<string> {
  await mkdir(join(TEST_VIDEOS_DIR, taskId), { recursive: true });
  await writeFile(join(TEST_VIDEOS_DIR, taskId, 'final-1.mp4'), Buffer.alloc(bytes, 1));
  return `/tasks/${taskId}/final-1.mp4`;
}

const unauthorized = () => HttpResponse.json({ status: 401, message: 'invalid API key' }, { status: 401 });

/** msw handlers faking MoneyPrinterTurbo's API: each poll answers the next state of the task's sequence. */
export function factoryHandlers(f: FakeFactory) {
  return [
    http.post(`${TEST_FACTORY_URL}/api/v1/videos`, async ({ request }) => {
      if (request.headers.get('x-api-key') !== TEST_FACTORY_API_KEY) return unauthorized();
      f.created.push((await request.json()) as Record<string, unknown>);
      if (!f.nextTask) return HttpResponse.json({ status: 500 }, { status: 500 });
      f.tasks.set(f.nextTask.id, [...f.nextTask.sequence]);
      return HttpResponse.json({ status: 200, message: 'success', data: { task_id: f.nextTask.id } });
    }),
    http.get(`${TEST_FACTORY_URL}/api/v1/tasks/:id`, ({ request, params }) => {
      if (request.headers.get('x-api-key') !== TEST_FACTORY_API_KEY) return unauthorized();
      const id = String(params.id);
      f.polls.push(id);
      const seq = f.tasks.get(id);
      if (!seq) return HttpResponse.json({ status: 404, message: 'task not found' }, { status: 404 });
      const state = seq.length > 1 ? seq.shift()! : seq[0]!;
      return HttpResponse.json({ status: 200, data: { task_id: id, ...state } });
    }),
  ];
}
