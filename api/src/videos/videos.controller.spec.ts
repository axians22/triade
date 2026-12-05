import { mkdtemp, open, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { PassThrough } from 'node:stream';
import type { Request, Response } from 'express';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { VideosController } from './videos.controller.js';
import type { VideosService } from './videos.service.js';

describe('VideosController.file', () => {
  let dir: string;
  let path: string;

  beforeAll(async () => {
    dir = await mkdtemp(join(tmpdir(), 'triade-video-'));
    path = join(dir, 'final-1.mp4');
    await writeFile(path, Buffer.alloc(1024, 1));
  });

  afterAll(() => rm(dir, { recursive: true, force: true }));

  it('closes the file when the player has already gone by the time it is opened', async () => {
    const handle = await open(path);
    const controller = new VideosController({ openFile: async () => ({ handle, bytes: 1024 }) } as unknown as VideosService);
    const res = Object.assign(new PassThrough(), { set: () => res, status: () => res });
    res.destroy();
    await new Promise((resolve) => res.once('close', resolve));

    await controller.file('id', { headers: {}, method: 'GET' } as Request, res as unknown as Response);

    await expect.poll(() => handle.fd).toBe(-1);
  });
});
