import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { Client } from 'pg';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { testDatabaseUrl } from '../db/test-database.js';

const MIGRATIONS = join(import.meta.dirname, '../../prisma/migrations');
const MERGE = '20261205250000_one_channel';
const SCHEMA = 'merge_check';
const sql = (name: string) => readFileSync(join(MIGRATIONS, name, 'migration.sql'), 'utf8');
const id = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`;

/** The migration that turns niches, YouTube rows and content versions into channels (ADR 0030), with data in them. */
describe('one channel migration (real database, its own schema)', () => {
  let db: Client;

  beforeAll(async () => {
    const url = new URL(testDatabaseUrl());
    url.searchParams.delete('schema');
    db = new Client({ connectionString: url.toString() });
    await db.connect();
    await db.query(`DROP SCHEMA IF EXISTS ${SCHEMA} CASCADE; CREATE SCHEMA ${SCHEMA}; SET search_path TO ${SCHEMA}`);
    const before = readdirSync(MIGRATIONS, { withFileTypes: true }).filter((e) => e.isDirectory() && e.name < MERGE).map((e) => e.name).toSorted();
    for (const name of before) await db.query(sql(name));

    await db.query(`INSERT INTO settings (id, video_format, long_min_minutes, long_max_minutes, updated_at) VALUES (1, 'long', 8, 25, now())`);
    // 1: a connected niche with two content versions; 2: content with a prompt, no YouTube row, found in Portuguese; 3: bare.
    await db.query(`INSERT INTO niches (id, name, slug) VALUES ('${id(1)}', 'Calm', 'calm'), ('${id(2)}', 'Riqueza', 'riqueza'), ('${id(3)}', 'Bare', 'bare')`);
    const north = (n: number, niche: number, version: number, promise: string, minutes: number, prompt = '', forbidden = '{}', openings = '[]') =>
      `('${id(n)}', '${id(niche)}', ${version}, 'Voice', 'Calm', '${promise}', 'Parts', ${minutes}, ${minutes + 1}, 'Plain', 'Adults', '${forbidden}', '', '{"voices":[],"music":[],"openings":${openings},"visuals":[]}', '${prompt}')`;
    await db.query(`INSERT INTO niche_norths (id, niche_id, version, narrator, central_theme, promise, structure, duration_min_minutes, duration_max_minutes, tone_and_vocabulary, audience, forbidden_topics, closing_call, variations, prompt) VALUES
      ${north(11, 1, 1, 'Old promise', 1)}, ${north(12, 1, 2, 'New <promise> & more', 8, '', '{cures,money}', '["A question","A scene"]')}, ${north(21, 2, 1, 'x', 3, 'Dinheiro sem sorte')}`);
    await db.query(`INSERT INTO youtube_channels (id, youtube_channel_id, title, niche_id, language, refresh_ciphertext, connected_at, expires_at, daily_upload_cap, voice_name, updated_at)
      VALUES ('${id(101)}', 'UC_calm', 'Calm on YouTube', '${id(1)}', 'en', '\\xabcd', now(), now(), 2, 'en-US-AriaNeural', now())`);
    await db.query(`INSERT INTO videos (id, channel_id, niche_north_version_id, theme, how_it_should_be, search_terms, tags, updated_at)
      VALUES ('${id(201)}', '${id(101)}', '${id(11)}', 'Breathe', 'Slow', '{}', '{}', now())`);
    await db.query(`INSERT INTO video_ideas (id, channel_id, source_video_id, source, theme, how_it_should_be, video_id) VALUES ('${id(301)}', '${id(101)}', 'abc', '{}', 'Breathe', 'Slow', '${id(201)}')`);
    await db.query(`INSERT INTO discovery_runs (id, trigger, scanned) VALUES ('${id(401)}', 'niche', '{}')`);
    const candidate = (n: number, niche: number, language: string) => `('${id(n)}', '${id(401)}', 'money', '${language}', 1, 1, 1, 1, 1, '[]', 'missing', '${id(niche)}')`;
    await db.query(`INSERT INTO niche_candidates (id, run_id, seed, language, score, outlier_count, outlier_channels, median_ratio, median_outlier_views, samples, draft_status, created_niche_id)
      VALUES ${candidate(501, 1, 'en')}, ${candidate(502, 2, 'pt')}`);

    await db.query(sql(MERGE));
  });
  afterAll(async () => {
    await db.query(`DROP SCHEMA IF EXISTS ${SCHEMA} CASCADE`);
    await db.end();
  });

  const rows = async (query: string) => (await db.query(query)).rows as Record<string, unknown>[];

  it('keeps every niche as a channel; one with a YouTube row keeps its id, tokens and settings', async () => {
    const channels = await rows(`SELECT id, name, language, about, duration_min_minutes AS min, duration_max_minutes AS max, youtube_channel_id, youtube_title, refresh_ciphertext, daily_upload_cap, voice_name FROM channels ORDER BY name`);
    expect(channels.map((c) => [c.id, c.name, c.language, c.min, c.max])).toEqual([
      [id(3), 'Bare', 'en', 8, 25],
      [id(101), 'Calm', 'en', 8, 9],
      [id(2), 'Riqueza', 'pt-BR', 3, 4],
    ]);
    expect(channels[1]).toMatchObject({ youtube_channel_id: 'UC_calm', youtube_title: 'Calm on YouTube', refresh_ciphertext: Buffer.from('abcd', 'hex'), daily_upload_cap: 2, voice_name: 'en-US-AriaNeural' });
    expect(channels[0]).toMatchObject({ about: '', youtube_channel_id: null, youtube_title: null });
  });

  it('writes the text from the current version: its prompt, or its fields', async () => {
    const about = Object.fromEntries((await rows('SELECT name, about FROM channels')).map((c) => [c.name, c.about]));
    expect(about.Riqueza).toBe('Dinheiro sem sorte');
    expect((about.Calm as string).split('\n')).toEqual([
      'Narrator: Voice',
      'Central theme: Calm',
      'Promise: New <promise> & more',
      'Structure: Parts',
      'Tone and vocabulary: Plain',
      'Audience: Adults',
      'Forbidden topics: cures; money',
      'Openings that alternate between videos: A question; A scene',
    ]);
  });

  it('gives each video the text and length of the version it used, and moves ideas and candidates', async () => {
    const [video] = await rows('SELECT channel_id, topic, channel_about, duration_min_minutes AS min FROM videos');
    expect(video).toMatchObject({ channel_id: id(101), topic: 'Breathe', min: 1 });
    expect(video!.channel_about).toContain('Promise: Old promise');
    expect(await rows('SELECT channel_id, topic FROM video_ideas')).toEqual([{ channel_id: id(101), topic: 'Breathe' }]);
    expect(await rows('SELECT created_channel_id FROM niche_candidates ORDER BY id')).toEqual([{ created_channel_id: id(101) }, { created_channel_id: id(2) }]);
    expect(await rows('SELECT trigger FROM discovery_runs')).toEqual([{ trigger: 'channel' }]);
  });
});
