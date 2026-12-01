import { SETTINGS } from '../../test/fixtures.ts';
import { toDraft, toPayload, validateDraft } from './settings-form.ts';

describe('settings form', () => {
  it('accepts the defaults and builds the PUT body with numbers', () => {
    const d = toDraft(SETTINGS);
    expect(validateDraft(d, true)).toEqual({});
    const body = toPayload(d, true) as Record<string, unknown>;
    expect(body.longMinMinutes).toBe(8);
    expect(body.radarRatio).toBe(3);
    expect(body.aiProviderOrder).toEqual(['gemini', 'groq', 'cerebras', 'openrouter']);
    expect(body).not.toHaveProperty('updatedAt');
    expect(body).toMatchObject({ discoverySeeds: ['history', 'space'], discoveryLanguages: ['en', 'pt', 'es'], discoveryOutlierRatio: 3, discoveryQuotaUnits: 3000, discoveryWeekly: true });
  });

  it('cleans and checks the Discovery seeds, languages, quota and weekly switch', () => {
    const d = { ...toDraft(SETTINGS), discoverySeeds: [' history ', '', 'space'], discoveryLanguages: ['es', 'en'], discoveryWeekly: 'false' };
    expect(validateDraft(d, true)).toEqual({});
    expect(toPayload(d, true)).toMatchObject({ discoverySeeds: ['history', 'space'], discoveryLanguages: ['en', 'es'], discoveryWeekly: false });
    const bad = validateDraft({ ...d, discoverySeeds: ['', ' '], discoveryLanguages: [], discoveryQuotaUnits: '9001' }, true);
    expect(bad.discoverySeeds).toMatch(/at least one/);
    expect(bad.discoveryLanguages).toMatch(/at least one/);
    expect(bad.discoveryQuotaUnits).toMatch(/between 200 and 9,000/);
    expect(validateDraft({ ...d, discoverySeeds: ['History', 'history'] }, true).discoverySeeds).toMatch(/repeated/);
  });

  it('sends only format, durations and voice for a moderator', () => {
    const body = toPayload(toDraft(SETTINGS), false);
    expect(Object.keys(body).toSorted()).toEqual(['longMaxMinutes', 'longMinMinutes', 'videoFormat', 'voiceName', 'voiceProvider']);
  });

  it('flags bounds, whole numbers, ranges, ids and the provider order', () => {
    const d = { ...toDraft(SETTINGS), longMinMinutes: '30', dailyUploadCap: '0', aiTimeoutSeconds: '20.5', weeklyVideosMin: '', voiceName: 'bad voice', groqModel: 'has space', aiProviderOrder: ['nvidia', 'gemini'] };
    const e = validateDraft(d, true);
    expect(e.longMinMinutes).toMatch(/more than the maximum/);
    expect(e.dailyUploadCap).toMatch(/between 1 and 50/);
    expect(e.aiTimeoutSeconds).toMatch(/whole number/);
    expect(e.weeklyVideosMin).toBe('Required.');
    expect(e.voiceName).toMatch(/voice id/);
    expect(e.groqModel).toMatch(/model id/);
    expect(e.aiProviderOrder).toMatch(/only be a fallback/);
    expect(validateDraft({ ...d, aiProviderOrder: [] }, true).aiProviderOrder).toMatch(/at least one/);
  });
});
