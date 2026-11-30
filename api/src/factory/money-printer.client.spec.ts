import { createServer, type IncomingMessage, type Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { MoneyPrinterClient } from './money-printer.client.js';
import { FactoryError, type RenderRequest } from './video-factory.js';

const KEY = 'factory-key-0123456789abcdef0123456789';
const request: RenderRequest = {
  subject: 'Breathe',
  script: 'Hello there.',
  terms: ['ocean', 'forest', 'sky'],
  aspect: '16:9',
  language: 'pt-BR',
  voiceName: 'kokoro:af_heart',
  stockSource: 'pexels',
  requestId: 'video-1',
};

const serverError = () => ({ status: 500, body: '' });
const json = (status: number, body: unknown) => () => ({ status, body: JSON.stringify(body) });

interface Seen {
  method: string;
  url: string;
  headers: IncomingMessage['headers'];
  body: string;
}

/** A fake MoneyPrinterTurbo v1.3.11 API: answers whatever `reply` says and records each request. */
describe('MoneyPrinterClient (contract with a fake MoneyPrinterTurbo API)', () => {
  let server: Server;
  let base: string;
  const seen: Seen[] = [];
  let reply: (s: Seen) => { status: number; body: string } = serverError;

  beforeAll(async () => {
    server = createServer((req, res) => {
      let body = '';
      req.on('data', (c: Buffer) => (body += c.toString()));
      req.on('end', () => {
        const s = { method: req.method!, url: req.url!, headers: req.headers, body };
        seen.push(s);
        const r = reply(s);
        res.writeHead(r.status, { 'content-type': 'application/json' }).end(r.body);
      });
    });
    await new Promise<void>((r) => server.listen(0, '127.0.0.1', r));
    base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
  });
  beforeEach(() => {
    seen.length = 0;
  });
  afterAll(async () => new Promise<void>((r) => server.close(() => r())));

  const client = () => new MoneyPrinterClient(base, KEY, 2000);

  it('creates a task with POST /api/v1/videos: script, terms, aspect, voice, subtitles and the x-api-key header', async () => {
    reply = json(200, { status: 200, message: 'success', data: { task_id: 'task-123', request_id: 'video-1', params: {} } });
    expect(await client().createTask(request)).toBe('task-123');
    const s = seen[0]!;
    expect(s.method).toBe('POST');
    expect(s.url).toBe('/api/v1/videos');
    expect(s.headers['x-api-key']).toBe(KEY);
    expect(s.headers['x-task-id']).toBe('video-1');
    expect(s.headers['content-type']).toBe('application/json');
    expect(JSON.parse(s.body)).toMatchObject({
      video_subject: 'Breathe',
      video_script: 'Hello there.',
      video_terms: ['ocean', 'forest', 'sky'],
      video_aspect: '16:9',
      video_language: 'pt-BR',
      video_source: 'pexels',
      voice_name: 'kokoro:af_heart',
      subtitle_enabled: true,
      video_count: 1,
    });
  });

  it('reads a task with GET /api/v1/tasks/:id: processing, complete with videos, failed with the stage', async () => {
    reply = json(200, { status: 200, data: { task_id: 't/1', state: 4, progress: 40 } });
    expect(await client().getTask('t/1')).toEqual({ state: 'processing', progress: 40 });
    expect(seen[0]!.url).toBe('/api/v1/tasks/t%2F1');
    expect(seen[0]!.headers['x-api-key']).toBe(KEY);

    reply = json(200, { status: 200, data: { task_id: 't1', state: 1, progress: 100, videos: ['/tasks/t1/final-1.mp4'], combined_videos: ['/tasks/t1/combined-1.mp4'] } });
    expect(await client().getTask('t1')).toEqual({ state: 'complete', videos: ['/tasks/t1/final-1.mp4'] });

    reply = json(200, { status: 200, data: { task_id: 't1', state: -1, failed_stage: 'materials', error: 'pexels_api_keys is not set' } });
    expect(await client().getTask('t1')).toEqual({ state: 'failed', error: 'materials: pexels_api_keys is not set' });
  });

  it.each([
    [401, { status: 401, message: 'invalid API key' }, 'unauthorized'],
    [404, { status: 404, message: 'x: task not found' }, 'not_found'],
    [429, { status: 429, message: 'queue is full' }, 'busy'],
    [400, { status: 400, message: 'video_script: cannot be blank' }, 'rejected'],
    [500, { status: 500 }, 'unavailable'],
  ] as const)('maps HTTP %s to %s', async (status, body, kind) => {
    reply = json(status, body);
    await expect(client().getTask('t1')).rejects.toMatchObject({ name: 'FactoryError', kind });
  });

  it('reports a body in another format, non-JSON and an unreachable factory', async () => {
    reply = json(200, { status: 200, data: { nothing: true } });
    await expect(client().getTask('t1')).rejects.toMatchObject({ kind: 'bad_response' });
    reply = () => ({ status: 200, body: '<html>' });
    await expect(client().createTask(request)).rejects.toMatchObject({ kind: 'bad_response' });
    const down = new MoneyPrinterClient('http://127.0.0.1:1', KEY, 500);
    const err = await down.getTask('t1').catch((e: unknown) => e);
    expect(err).toBeInstanceOf(FactoryError);
    expect(err).toMatchObject({ kind: 'unavailable' });
    expect(String((err as Error).message)).not.toContain(KEY);
  });
});
