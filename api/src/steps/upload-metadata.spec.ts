import { describe, expect, it } from 'vitest';
import { nextOffset } from '../youtube/resumable-upload.js';
import { uploadMetadata } from './upload.step.js';

describe('uploadMetadata', () => {
  it('is always private, not for kids, declared synthetic, in the channel language', () => {
    const m = uploadMetadata({ title: 'T', description: 'D', tags: ['a'], theme: 'x' }, 'es');
    expect(m.status).toEqual({ privacyStatus: 'private', selfDeclaredMadeForKids: false, containsSyntheticMedia: true });
    expect(m.snippet).toMatchObject({ title: 'T', description: 'D', tags: ['a'], defaultLanguage: 'es', defaultAudioLanguage: 'es' });
  });

  it('drops < and >, falls back to the theme and keeps tags within 500 characters', () => {
    const tags = Array.from({ length: 15 }, (_, i) => `${i}`.padStart(60, 't'));
    const m = uploadMetadata({ title: null, description: null, tags: ['<b>', ...tags], theme: 'A <theme>' }, 'en');
    expect(m.snippet.title).toBe('A theme');
    expect(m.snippet.description).toBe('');
    expect(m.snippet.tags[0]).toBe('b');
    expect(m.snippet.tags.join('').length).toBeLessThanOrEqual(500);
  });
});

describe('nextOffset', () => {
  it('reads the Range of a 308', () => {
    expect(nextOffset('bytes=0-262143')).toBe(262_144);
    expect(nextOffset(null)).toBe(0);
    expect(nextOffset('garbage')).toBe(0);
  });
});
