import { describe, expect, it } from 'vitest';
import { DEFAULT_SETTINGS } from './settings.defaults.js';
import { settingsUpdateSchema } from './settings.schema.js';

describe('DEFAULT_SETTINGS (docs/08-aplicacao.md section 7)', () => {
  it('matches the documented defaults', () => {
    expect(DEFAULT_SETTINGS).toMatchObject({
      automationMode: 'suggest',
      videoFormat: 'long_with_shorts',
      longMinMinutes: 8,
      longMaxMinutes: 25,
      // Edge TTS until a Kokoro server ships with the compose files: Kokoro would fail every render.
      voiceProvider: 'edge',
      voiceName: 'en-US-AriaNeural',
      aiProviderOrder: ['gemini', 'groq', 'cerebras', 'openrouter'],
      zaiModel: 'glm-4.7-flash',
      weeklyVideosMin: 2,
      weeklyVideosMax: 3,
      radarRatio: 3,
      radarMaxReferenceSubscribers: 100_000,
      radarCandidateTtlDays: 14,
    });
  });

  it('passes its own validation', () => {
    expect(settingsUpdateSchema.safeParse(DEFAULT_SETTINGS).success).toBe(true);
  });
});
