// @vitest-environment node
import { existsSync, readFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');

describe('index.html', () => {
  it('links a self-hosted icon, so browsers do not log a 404 for /favicon.ico on every visit', () => {
    const html = readFileSync(resolve(root, 'index.html'), 'utf8');
    const match = html.match(/<link rel="icon" type="image\/svg\+xml" href="\/([\w.-]+)"/);
    expect(match).not.toBeNull();
    expect(existsSync(resolve(root, 'public', match![1]!))).toBe(true);
  });
});
