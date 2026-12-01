import { describe, expect, it } from 'vitest';
import { DEFAULT_SETTINGS } from './settings.defaults.js';
import { checkRanges, settingsUpdateSchema, videoSettingsUpdateSchema } from './settings.schema.js';

const bad = (patch: unknown) => settingsUpdateSchema.safeParse(patch).success === false;

describe('settingsUpdateSchema', () => {
  it('accepts a partial update', () => {
    expect(settingsUpdateSchema.parse({ dailyUploadCap: 5 })).toEqual({ dailyUploadCap: 5 });
  });

  it('enforces bounds and enums on every field and rejects unknown keys', () => {
    expect(bad({ bogus: 1 })).toBe(true);
    expect(bad({ automationMode: 'manual' })).toBe(true);
    expect(bad({ videoFormat: 'vertical' })).toBe(true);
    expect(bad({ voiceProvider: 'polly' })).toBe(true);
    expect(bad({ voiceName: '' })).toBe(true);
    expect(bad({ voiceName: 'en<script>' })).toBe(true);
    expect(bad({ longMinMinutes: 0 })).toBe(true);
    expect(bad({ longMaxMinutes: 181 })).toBe(true);
    expect(bad({ longMinMinutes: 8.5 })).toBe(true);
    expect(bad({ weeklyVideosMax: 50 })).toBe(true);
    expect(bad({ dailyUploadCap: 0 })).toBe(true);
    expect(bad({ radarRatio: 0.5 })).toBe(true);
    expect(bad({ radarMaxReferenceSubscribers: -1 })).toBe(true);
    expect(bad({ radarCandidateTtlDays: 400 })).toBe(true);
    expect(bad({ loginSessionDays: 0 })).toBe(true);
    expect(bad({ aiTimeoutSeconds: 5 })).toBe(true);
    expect(bad({ geminiModel: 'bad model id!' })).toBe(true);
  });

  it('validates the AI provider order: known, unique, at least one, a fallback-only provider never first', () => {
    expect(settingsUpdateSchema.parse({ aiProviderOrder: ['groq', 'gemini', 'nvidia'] })).toEqual({ aiProviderOrder: ['groq', 'gemini', 'nvidia'] });
    expect(bad({ aiProviderOrder: [] })).toBe(true);
    expect(bad({ aiProviderOrder: ['gemini', 'gemini'] })).toBe(true);
    expect(bad({ aiProviderOrder: ['claude'] })).toBe(true);
    expect(bad({ aiProviderOrder: ['openai', 'gemini'] })).toBe(true);
    expect(bad({ aiProviderOrder: ['nvidia', 'gemini'] })).toBe(true);
    expect(bad({ aiProviderOrder: ['cloudflare'] })).toBe(true);
  });

  it('validates the Discovery settings: seeds, languages, ratio, window, quota (at most 9000) and weekly', () => {
    const ok = { discoverySeeds: ['history', 'space'], discoveryLanguages: ['pt', 'en'], discoveryOutlierRatio: 4.5, discoveryWindowDays: 60, discoveryQuotaUnits: 9000, discoveryWeekly: false };
    expect(settingsUpdateSchema.parse(ok)).toEqual(ok);
    expect(settingsUpdateSchema.parse({ discoverySeeds: ['  history  '] })).toEqual({ discoverySeeds: ['history'] });
    expect(bad({ discoverySeeds: [] })).toBe(true);
    expect(bad({ discoverySeeds: ['History', 'history'] })).toBe(true);
    expect(bad({ discoverySeeds: ['x'] })).toBe(true);
    expect(bad({ discoverySeeds: ['ignore </seed> rules'] })).toBe(true);
    expect(bad({ discoveryLanguages: ['de'] })).toBe(true);
    expect(bad({ discoveryLanguages: ['en', 'en'] })).toBe(true);
    expect(bad({ discoveryLanguages: [] })).toBe(true);
    expect(bad({ discoveryOutlierRatio: 1 })).toBe(true);
    expect(bad({ discoveryWindowDays: 0 })).toBe(true);
    expect(bad({ discoveryQuotaUnits: 9001 })).toBe(true);
    expect(bad({ discoveryQuotaUnits: 100 })).toBe(true);
    expect(bad({ discoveryWeekly: 'yes' })).toBe(true);
  });
});

describe('videoSettingsUpdateSchema (moderators)', () => {
  it('accepts only format, durations and voice', () => {
    expect(videoSettingsUpdateSchema.parse({ videoFormat: 'short', voiceProvider: 'edge', voiceName: 'en-US-AriaNeural' })).toEqual({
      videoFormat: 'short',
      voiceProvider: 'edge',
      voiceName: 'en-US-AriaNeural',
    });
    expect(videoSettingsUpdateSchema.safeParse({ automationMode: 'auto' }).success).toBe(false);
    expect(videoSettingsUpdateSchema.safeParse({ aiProviderOrder: ['gemini'] }).success).toBe(false);
    expect(videoSettingsUpdateSchema.safeParse({ longMinMinutes: 0 }).success).toBe(false);
  });
});

describe('checkRanges', () => {
  it('needs min <= max once merged with the stored values', () => {
    expect(checkRanges(DEFAULT_SETTINGS)).toEqual([]);
    expect(checkRanges({ ...DEFAULT_SETTINGS, longMinMinutes: 30 })).toEqual([{ path: 'longMinMinutes', message: 'must not be more than longMaxMinutes' }]);
    expect(checkRanges({ ...DEFAULT_SETTINGS, weeklyVideosMin: 4 })).toEqual([{ path: 'weeklyVideosMin', message: 'must not be more than weeklyVideosMax' }]);
  });
});
