import { describe, expect, it } from 'vitest';
import { nextOffset } from '../youtube/resumable-upload.js';
import { uploadMetadata } from './upload.step.js';

describe('uploadMetadata', () => {
  it('is always private, not for kids, declared synthetic, in the channel language', () => {
    const m = uploadMetadata({ title: 'T', description: 'D', tags: ['a'], topic: 'x' }, 'es');
    expect(m.status).toEqual({ privacyStatus: 'private', selfDeclaredMadeForKids: false, containsSyntheticMedia: true });
    expect(m.snippet).toMatchObject({ title: 'T', description: 'D', tags: ['a'], defaultLanguage: 'es', defaultAudioLanguage: 'es' });
  });

  it('drops < and >, falls back to the theme and keeps tags within 500 characters', () => {
    const tags = Array.from({ length: 15 }, (_, i) => `${i}`.padStart(60, 't'));
    const m = uploadMetadata({ title: null, description: null, tags: ['<b>', ...tags], topic: 'A <theme>' }, 'en');
    expect(m.snippet.title).toBe('A theme');
    expect(m.snippet.description).toBe('');
    expect(m.snippet.tags[0]).toBe('b');
    expect(m.snippet.tags.join('').length).toBeLessThanOrEqual(500);
  });
});

const youtubeTagLength = (tags: string[]) => tags.reduce((n, t) => n + t.length + (/\s/.test(t) ? 2 : 0), 0) + Math.max(0, tags.length - 1);

describe('uploadMetadata limits as YouTube counts them', () => {
  it('counts the commas between tags and the quotes around tags with spaces', () => {
    const tags = Array.from({ length: 15 }, (_, i) => `multi word tag number ${String(i).padStart(2, '0')} here ok`);
    const m = uploadMetadata({ title: 'T', description: '', tags, topic: 'x' }, 'en');
    expect(m.snippet.tags.length).toBeGreaterThan(0);
    expect(youtubeTagLength(m.snippet.tags)).toBeLessThanOrEqual(500);
  });

  it('cuts the description at 5000 UTF-8 bytes without splitting a character', () => {
    const m = uploadMetadata({ title: 'T', description: 'あ'.repeat(3000), tags: [], topic: 'x' }, 'ja');
    expect(Buffer.byteLength(m.snippet.description, 'utf8')).toBeLessThanOrEqual(5000);
    expect(m.snippet.description).toBe('あ'.repeat(1666));
  });

  it('cuts the title at 100 characters without splitting an emoji', () => {
    const m = uploadMetadata({ title: `${'a'.repeat(99)}😀😀`, description: '', tags: [], topic: 'x' }, 'en');
    expect(m.snippet.title).toBe(`${'a'.repeat(99)}😀`);
  });
});

describe('nextOffset', () => {
  it('reads the Range of a 308', () => {
    expect(nextOffset('bytes=0-262143')).toBe(262_144);
    expect(nextOffset(null)).toBe(0);
    expect(nextOffset('garbage')).toBe(0);
  });
});
