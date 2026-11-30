import { mkdir, mkdtemp, symlink, truncate, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { beforeEach, describe, expect, it } from 'vitest';
import { InvalidVideoFileError, MAX_VIDEO_BYTES, openStoredVideo, resolveVideoFile, videoAbsolutePath } from './video-file.js';

describe('resolveVideoFile', () => {
  let root: string;
  let videos: string;

  beforeEach(async () => {
    root = await mkdtemp(join(tmpdir(), 'triade-video-file-'));
    videos = join(root, 'videos');
    await mkdir(join(videos, 'task-1'), { recursive: true });
  });

  it('accepts a non-empty MP4 inside the videos folder and returns its relative path', async () => {
    await writeFile(join(videos, 'task-1', 'final 1.mp4'), Buffer.alloc(1024, 1));
    expect(await resolveVideoFile(videos, '/tasks/task-1/final%201.mp4')).toMatchObject({ relativePath: 'task-1/final 1.mp4', bytes: 1024 });
    expect((await resolveVideoFile(videos, 'tasks/task-1/final%201.mp4')).relativePath).toBe('task-1/final 1.mp4');
  });

  it.each([
    ['a path outside /tasks', '/etc/passwd.mp4', /outside its tasks folder/],
    ['traversal', '/tasks/../secret.mp4', /outside the videos folder/],
    ['encoded traversal', '/tasks/%2e%2e/%2e%2e/secret.mp4', /outside the videos folder/],
    ['not an MP4', '/tasks/task-1/audio.mp3', /not an MP4/],
    ['a missing file', '/tasks/task-1/none.mp4', /does not exist/],
    ['a malformed escape', '/tasks/task-1/%E0%A4%A.mp4', /malformed/],
  ])('rejects %s', async (_label, reported, message) => {
    await expect(resolveVideoFile(videos, reported)).rejects.toThrow(message);
  });

  it('rejects an empty file, a file over 256 MB, a folder and a symlink leaving the folder', async () => {
    await writeFile(join(videos, 'task-1', 'empty.mp4'), '');
    await expect(resolveVideoFile(videos, '/tasks/task-1/empty.mp4')).rejects.toThrow(/empty/);
    await writeFile(join(videos, 'task-1', 'big.mp4'), '');
    await truncate(join(videos, 'task-1', 'big.mp4'), MAX_VIDEO_BYTES + 1);
    await expect(resolveVideoFile(videos, '/tasks/task-1/big.mp4')).rejects.toThrow(/larger than 256 MB/);
    await mkdir(join(videos, 'task-1', 'dir.mp4'));
    await expect(resolveVideoFile(videos, '/tasks/task-1/dir.mp4')).rejects.toThrow(/not a file/);
    await writeFile(join(root, 'outside.mp4'), Buffer.alloc(10, 1));
    await symlink(join(root, 'outside.mp4'), join(videos, 'task-1', 'link.mp4'));
    await expect(resolveVideoFile(videos, '/tasks/task-1/link.mp4')).rejects.toThrow(InvalidVideoFileError);
  });

  it('videoAbsolutePath keeps stored paths inside the folder', () => {
    expect(videoAbsolutePath(videos, 'task-1/final-1.mp4')).toBe(join(videos, 'task-1', 'final-1.mp4'));
    expect(() => videoAbsolutePath(videos, '../x.mp4')).toThrow(InvalidVideoFileError);
    expect(() => videoAbsolutePath(videos, '/etc/passwd')).toThrow(InvalidVideoFileError);
  });
});

describe('openStoredVideo (UPLOAD re-checks the file RENDER accepted)', () => {
  let root: string;
  let videos: string;

  beforeEach(async () => {
    root = await mkdtemp(join(tmpdir(), 'triade-video-open-'));
    videos = join(root, 'videos');
    await mkdir(join(videos, 'task-1'), { recursive: true });
  });

  it('opens a regular file inside the folder and reports its size', async () => {
    await writeFile(join(videos, 'task-1', 'final-1.mp4'), Buffer.alloc(2048, 1));
    const { handle, bytes } = await openStoredVideo(videos, 'task-1/final-1.mp4');
    try {
      expect(bytes).toBe(2048);
      expect((await handle.stat()).size).toBe(2048);
    } finally {
      await handle.close();
    }
  });

  it('refuses a file swapped for a symlink, also through a linked folder', async () => {
    await writeFile(join(root, 'secret.txt'), 'secret');
    await symlink(join(root, 'secret.txt'), join(videos, 'task-1', 'final-1.mp4'));
    await expect(openStoredVideo(videos, 'task-1/final-1.mp4')).rejects.toThrow(InvalidVideoFileError);
    await mkdir(join(root, 'elsewhere'));
    await writeFile(join(root, 'elsewhere', 'final-1.mp4'), Buffer.alloc(10, 1));
    await symlink(join(root, 'elsewhere'), join(videos, 'task-2'));
    await expect(openStoredVideo(videos, 'task-2/final-1.mp4')).rejects.toThrow(InvalidVideoFileError);
  });

  it('refuses a file grown over 256 MB, an empty file, a folder, a missing file and a path outside', async () => {
    await writeFile(join(videos, 'task-1', 'big.mp4'), '');
    await truncate(join(videos, 'task-1', 'big.mp4'), MAX_VIDEO_BYTES + 1);
    await expect(openStoredVideo(videos, 'task-1/big.mp4')).rejects.toThrow(/larger than 256 MB/);
    await writeFile(join(videos, 'task-1', 'empty.mp4'), '');
    await expect(openStoredVideo(videos, 'task-1/empty.mp4')).rejects.toThrow(/empty/);
    await mkdir(join(videos, 'task-1', 'dir.mp4'));
    await expect(openStoredVideo(videos, 'task-1/dir.mp4')).rejects.toThrow(InvalidVideoFileError);
    await expect(openStoredVideo(videos, 'task-1/none.mp4')).rejects.toThrow(/missing/);
    await expect(openStoredVideo(videos, '../x.mp4')).rejects.toThrow(/outside/);
  });
});
