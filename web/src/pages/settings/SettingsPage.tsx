import { type FormEvent, useEffect, useState } from 'react';
import { useUser } from '../../auth/AuthContext.tsx';
import { Button, Card, Notice, PageHeader, SelectField, Spinner, TextArea, TextField } from '../../components/ui.tsx';
import { api, errorMessage, fieldErrors } from '../../lib/api.ts';
import { AI_PROVIDERS, AUTOMATION_MODES, DISCOVERY_LANGUAGES, type Settings, VIDEO_FORMATS, type VideoSettings, VOICE_PROVIDERS } from '../../lib/types.ts';
import { ApiKeysSection } from './ApiKeysSection.tsx';
import { GoogleClientSection } from './GoogleClientSection.tsx';
import { ProviderOrderEditor } from './ProviderOrderEditor.tsx';
import {
  AI_NUMBER_FIELDS,
  CADENCE_NUMBER_FIELDS,
  DISCOVERY_LANGUAGE_LABELS,
  DISCOVERY_NUMBER_FIELDS,
  type Draft,
  MODEL_FIELDS,
  type NumberField,
  PROVIDER_LABELS,
  RADAR_NUMBER_FIELDS,
  toDraft,
  toPayload,
  validateDraft,
  VIDEO_NUMBER_FIELDS,
} from './settings-form.ts';

const FORMAT_LABELS: Record<string, string> = { long: 'Long', short: 'Short', long_with_shorts: 'Long with supporting Shorts' };
const VOICE_LABELS: Record<string, string> = { kokoro: 'Kokoro (needs a Kokoro server)', edge: 'Edge TTS' };
const MODE_LABELS: Record<string, string> = { auto: 'Automatic', suggest: 'Suggest (staff approves)', direct: 'Direct (staff types the theme)' };

/**
 * Settings. Admins edit everything plus the API keys; moderators see and change only format, durations and voice
 * (PUT /api/settings/video).
 */
export function SettingsPage() {
  const user = useUser();
  const admin = user.isAdmin;
  const path = admin ? '/admin/settings' : '/settings/video';
  const [draft, setDraft] = useState<Draft | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [formError, setFormError] = useState<string | null>(null);
  const [saved, setSaved] = useState(false);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    let cancelled = false;
    api<Settings | VideoSettings>('GET', path)
      .then((s) => !cancelled && setDraft(toDraft(s)))
      .catch((e: unknown) => !cancelled && setLoadError(errorMessage(e)));
    return () => {
      cancelled = true;
    };
  }, [path]);

  const set = (key: string, value: string | string[]) => {
    setDraft((d) => (d ? { ...d, [key]: value } : d));
    setSaved(false);
    setErrors((e) => {
      if (!(key in e)) return e;
      const { [key]: _drop, ...rest } = e;
      return rest;
    });
  };

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    if (!draft) return;
    setSaved(false);
    setFormError(null);
    const found = validateDraft(draft, admin);
    setErrors(found);
    if (Object.keys(found).length > 0) {
      setFormError('Some values are not valid. Check the highlighted fields.');
      return;
    }
    setSaving(true);
    try {
      const next = await api<Settings | VideoSettings>('PUT', path, toPayload(draft, admin));
      setDraft(toDraft(next));
      setSaved(true);
    } catch (err) {
      const fields = fieldErrors(err);
      setErrors(fields);
      setFormError(errorMessage(err));
    } finally {
      setSaving(false);
    }
  };

  const num = (f: NumberField) => (
    <TextField
      key={f.key}
      label={f.label}
      name={f.key}
      type="number"
      inputMode={f.decimal ? 'decimal' : 'numeric'}
      min={f.min}
      max={f.max}
      step={f.decimal ? 'any' : 1}
      value={String(draft?.[f.key] ?? '')}
      onChange={(e) => set(f.key, e.target.value)}
      hint={f.hint ?? `${f.min.toLocaleString('en')} to ${f.max.toLocaleString('en')}`}
      error={errors[f.key]}
    />
  );

  if (loadError) return <Notice tone="danger">{loadError}</Notice>;
  if (!draft) return <Spinner label="Loading settings…" />;

  return (
    <div className="flex flex-col gap-6">
      <PageHeader title="Settings" description={admin ? 'Every setting of the factory. Changes apply to the next video.' : 'Moderators can change the video format, durations and voice.'} />
      <form onSubmit={submit} noValidate className="flex flex-col gap-6">
        <Card>
          <h2 className="text-lg font-semibold">Video</h2>
          <div className="mt-4 grid gap-4 sm:grid-cols-2">
            <SelectField label="Format" name="videoFormat" value={String(draft.videoFormat)} onChange={(e) => set('videoFormat', e.target.value)} error={errors.videoFormat}>
              {VIDEO_FORMATS.map((f) => (
                <option key={f} value={f}>
                  {FORMAT_LABELS[f]}
                </option>
              ))}
            </SelectField>
            <div className="hidden sm:block" />
            {VIDEO_NUMBER_FIELDS.map(num)}
            <SelectField label="Voice provider" name="voiceProvider" value={String(draft.voiceProvider)} onChange={(e) => set('voiceProvider', e.target.value)} error={errors.voiceProvider}>
              {VOICE_PROVIDERS.map((v) => (
                <option key={v} value={v}>
                  {VOICE_LABELS[v]}
                </option>
              ))}
            </SelectField>
            <TextField
              label="Voice"
              name="voiceName"
              value={String(draft.voiceName ?? '')}
              onChange={(e) => set('voiceName', e.target.value)}
              hint="Kokoro: af_heart. Edge TTS: en-US-AriaNeural, pt-BR-FranciscaNeural…"
              error={errors.voiceName}
              maxLength={100}
            />
          </div>
        </Card>

        {admin && (
          <>
            <Card>
              <h2 className="text-lg font-semibold">Automation and cadence</h2>
              <div className="mt-4 grid gap-4 sm:grid-cols-2">
                <SelectField label="Automation mode" name="automationMode" value={String(draft.automationMode)} onChange={(e) => set('automationMode', e.target.value)} error={errors.automationMode}>
                  {AUTOMATION_MODES.map((m) => (
                    <option key={m} value={m}>
                      {MODE_LABELS[m]}
                    </option>
                  ))}
                </SelectField>
                <div className="hidden sm:block" />
                {CADENCE_NUMBER_FIELDS.map(num)}
              </div>
            </Card>

            <Card>
              <h2 className="text-lg font-semibold">AI for scripts</h2>
              <div className="mt-4 flex flex-col gap-6">
                <ProviderOrderEditor value={(draft.aiProviderOrder as string[]) ?? []} onChange={(v) => set('aiProviderOrder', v)} error={errors.aiProviderOrder} />
                <div className="grid gap-4 sm:grid-cols-2">
                  {AI_NUMBER_FIELDS.map(num)}
                  <div className="hidden sm:block" />
                  {AI_PROVIDERS.map((p) => {
                    const key = MODEL_FIELDS[p];
                    return (
                      <TextField
                        key={key}
                        label={`${PROVIDER_LABELS[p]} model`}
                        name={key}
                        value={String(draft[key] ?? '')}
                        onChange={(e) => set(key, e.target.value)}
                        error={errors[key]}
                        spellCheck={false}
                        maxLength={100}
                      />
                    );
                  })}
                </div>
              </div>
            </Card>

            <Card>
              <h2 className="text-lg font-semibold">Radar</h2>
              <p className="mt-1 text-sm text-muted">Used by the daily Radar of reference channels, in a later phase.</p>
              <div className="mt-4 grid gap-4 sm:grid-cols-2">{RADAR_NUMBER_FIELDS.map(num)}</div>
            </Card>

            <Card>
              <h2 className="text-lg font-semibold">Discovery</h2>
              <p className="mt-1 text-sm text-muted">Searches each seed topic in each language on YouTube for recent videos far above their channel median, and drafts a niche from them.</p>
              <div className="mt-4 grid gap-4 sm:grid-cols-2">
                <div className="sm:col-span-2">
                  <TextArea
                    label="Seed topics"
                    name="discoverySeeds"
                    rows={8}
                    value={((draft.discoverySeeds as string[] | undefined) ?? []).join('\n')}
                    onChange={(e) => set('discoverySeeds', e.target.value.split('\n'))}
                    hint="One per line. Broad topics a faceless channel can cover."
                    error={errors.discoverySeeds}
                  />
                </div>
                <fieldset className="flex flex-col gap-2 sm:col-span-2">
                  <legend className="text-sm font-medium">Languages</legend>
                  <div className="flex flex-wrap gap-4">
                    {DISCOVERY_LANGUAGES.map((l) => {
                      const langs = (draft.discoveryLanguages as string[] | undefined) ?? [];
                      return (
                        <label key={l} className="flex min-h-10 items-center gap-2 text-sm">
                          <input
                            type="checkbox"
                            name="discoveryLanguages"
                            value={l}
                            checked={langs.includes(l)}
                            onChange={(e) => set('discoveryLanguages', e.target.checked ? [...langs, l] : langs.filter((x) => x !== l))}
                            className="size-4"
                          />
                          {DISCOVERY_LANGUAGE_LABELS[l]}
                        </label>
                      );
                    })}
                  </div>
                  {errors.discoveryLanguages && <p className="text-xs font-medium text-danger">{errors.discoveryLanguages}</p>}
                </fieldset>
                {DISCOVERY_NUMBER_FIELDS.map(num)}
                <label className="flex min-h-10 items-center gap-2 text-sm sm:col-span-2">
                  <input type="checkbox" name="discoveryWeekly" checked={draft.discoveryWeekly === 'true'} onChange={(e) => set('discoveryWeekly', String(e.target.checked))} className="size-4" />
                  Run Discovery every week (Mondays 06:00 UTC)
                </label>
              </div>
            </Card>
          </>
        )}

        <div className="flex flex-col gap-3">
          {formError && <Notice tone="danger">{formError}</Notice>}
          {saved && <Notice tone="ok">Settings saved.</Notice>}
          <div>
            <Button type="submit" variant="primary" busy={saving}>
              Save settings
            </Button>
          </div>
        </div>
      </form>

      {admin && <GoogleClientSection />}
      {admin && <ApiKeysSection />}
    </div>
  );
}
