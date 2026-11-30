import { constants } from 'node:fs';
import { type FileHandle, open, realpath, stat } from 'node:fs/promises';
import { isAbsolute, relative, resolve, sep } from 'node:path';

/** Largest MP4 accepted from the factory (plan section 3). */
export const MAX_VIDEO_BYTES = 256 * 1024 * 1024;

export class InvalidVideoFileError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'InvalidVideoFileError';
  }
}

function inside(dir: string, target: string): string | null {
  const rel = relative(dir, target);
  return rel && !rel.startsWith(`..${sep}`) && rel !== '..' && !isAbsolute(rel) ? rel : null;
}

/**
 * The MP4 a finished task reports ("/tasks/<task id>/final-1.mp4", relative to the factory's storage/tasks, which
 * is VIDEOS_DIR here), checked: inside VIDEOS_DIR (also after resolving symlinks), a regular .mp4 file, not empty,
 * at most 256 MB. Returns its path relative to VIDEOS_DIR, what the video row stores.
 */
export async function resolveVideoFile(videosDir: string, reported: string): Promise<{ relativePath: string; absolutePath: string; bytes: number }> {
  const m = /^\/?tasks\/(.+)$/.exec(reported);
  if (!m) throw new InvalidVideoFileError('The factory reported a video outside its tasks folder');
  let decoded: string;
  try {
    decoded = decodeURIComponent(m[1]!);
  } catch {
    throw new InvalidVideoFileError('The factory reported a malformed video path');
  }
  if (decoded.includes('\0') || !decoded.toLowerCase().endsWith('.mp4')) throw new InvalidVideoFileError('The factory reported something that is not an MP4');
  const base = resolve(videosDir);
  const rel = inside(base, resolve(base, decoded));
  if (!rel) throw new InvalidVideoFileError('The reported video is outside the videos folder');

  let real: string;
  let realBase: string;
  try {
    [real, realBase] = await Promise.all([realpath(resolve(base, rel)), realpath(base)]);
  } catch {
    throw new InvalidVideoFileError('The rendered video file does not exist');
  }
  if (!inside(realBase, real)) throw new InvalidVideoFileError('The reported video links outside the videos folder');
  const info = await stat(real);
  if (!info.isFile()) throw new InvalidVideoFileError('The reported video is not a file');
  if (info.size === 0) throw new InvalidVideoFileError('The rendered video is empty');
  if (info.size > MAX_VIDEO_BYTES) throw new InvalidVideoFileError('The rendered video is larger than 256 MB');
  return { relativePath: rel.split(sep).join('/'), absolutePath: real, bytes: info.size };
}

/** The absolute path of a stored relative video path, refusing anything outside VIDEOS_DIR. */
export function videoAbsolutePath(videosDir: string, relativePath: string): string {
  const base = resolve(videosDir);
  const abs = resolve(base, relativePath);
  if (!inside(base, abs)) throw new InvalidVideoFileError('The stored video path is outside the videos folder');
  return abs;
}

/**
 * Opens a stored video for upload with the same checks as resolveVideoFile, on the opened handle: RENDER's checks
 * are not trusted, since the factory can write to the shared folder between RENDER and UPLOAD. The real path must be
 * inside VIDEOS_DIR, the last component is opened without following a symlink, and the handle must be the same
 * regular file (device and inode) as that real path, non-empty and at most 256 MB. The caller closes the handle.
 */
export async function openStoredVideo(videosDir: string, relativePath: string): Promise<{ handle: FileHandle; bytes: number }> {
  const abs = videoAbsolutePath(videosDir, relativePath);
  let real: string;
  let realBase: string;
  try {
    [real, realBase] = await Promise.all([realpath(abs), realpath(resolve(videosDir))]);
  } catch {
    throw new InvalidVideoFileError('The rendered file is missing');
  }
  if (!inside(realBase, real)) throw new InvalidVideoFileError('The stored video links outside the videos folder');
  let handle: FileHandle;
  try {
    handle = await open(real, constants.O_RDONLY | constants.O_NOFOLLOW);
  } catch {
    throw new InvalidVideoFileError('The rendered file could not be opened');
  }
  try {
    const [info, again] = await Promise.all([handle.stat(), stat(real)]);
    if (!info.isFile() || info.dev !== again.dev || info.ino !== again.ino) throw new InvalidVideoFileError('The rendered file changed while it was opened');
    if (!inside(realBase, await realpath(abs))) throw new InvalidVideoFileError('The stored video links outside the videos folder');
    if (info.size === 0) throw new InvalidVideoFileError('The rendered video is empty');
    if (info.size > MAX_VIDEO_BYTES) throw new InvalidVideoFileError('The rendered video is larger than 256 MB');
    return { handle, bytes: info.size };
  } catch (err) {
    await handle.close();
    throw err instanceof InvalidVideoFileError ? err : new InvalidVideoFileError('The rendered file could not be read');
  }
}
