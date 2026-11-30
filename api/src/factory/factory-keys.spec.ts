import { mkdtemp, readdir, readFile, stat } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { writeFactoryKeys } from './factory-keys.js';

describe('writeFactoryKeys', () => {
  it('writes only the keys that exist, 0600, replacing the previous file without leftovers', async () => {
    const dir = join(await mkdtemp(join(tmpdir(), 'triade-keys-')), 'factory');
    const file = join(dir, 'keys.json');
    await writeFactoryKeys(file, { pexels: 'pexels-key', pixabay: null });
    expect(JSON.parse(await readFile(file, 'utf8'))).toEqual({ pexels: 'pexels-key' });
    expect((await stat(file)).mode & 0o777).toBe(0o600);
    expect((await stat(dir)).mode & 0o777).toBe(0o700);

    await writeFactoryKeys(file, { pexels: 'new-pexels', pixabay: 'pix' });
    expect(JSON.parse(await readFile(file, 'utf8'))).toEqual({ pexels: 'new-pexels', pixabay: 'pix' });
    expect(await readdir(dir)).toEqual(['keys.json']);
  });
});
