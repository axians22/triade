import { randomBytes } from 'node:crypto';
import { chmod, mkdir, open, rename, rm } from 'node:fs/promises';
import { dirname, join } from 'node:path';

export interface StockKeys {
  pexels: string | null;
  pixabay: string | null;
}

/**
 * Writes the stock-footage keys the factory reads (factory/triade_entry.py) atomically: a private temp file in the
 * same folder (0600), flushed, then renamed over the old one, so the factory never reads a half-written file.
 */
export async function writeFactoryKeys(file: string, keys: StockKeys): Promise<void> {
  const dir = dirname(file);
  await mkdir(dir, { recursive: true, mode: 0o700 });
  const tmp = join(dir, `.keys-${randomBytes(6).toString('hex')}.tmp`);
  const data: Record<string, string> = {};
  if (keys.pexels) data.pexels = keys.pexels;
  if (keys.pixabay) data.pixabay = keys.pixabay;
  try {
    const handle = await open(tmp, 'wx', 0o600);
    try {
      await handle.writeFile(`${JSON.stringify(data)}\n`, 'utf8');
      await handle.sync();
    } finally {
      await handle.close();
    }
    await chmod(tmp, 0o600);
    await rename(tmp, file);
  } catch (err) {
    await rm(tmp, { force: true });
    throw err;
  }
}
