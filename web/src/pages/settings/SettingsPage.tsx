import { UsersSection } from '../UsersPage.tsx';
import { type FormEvent, type ReactNode, useEffect, useState } from 'react';
import { useSearchParams } from 'react-router';
import { useUser } from '../../auth/AuthContext.tsx';
import { Button, Card, Notice, PageHeader, SelectField, Spinner, TextArea, TextField } from '../../components/ui.tsx';
import { api, errorMessage, fieldErrors } from '../../lib/api.ts';
import { AI_PROVIDERS, AUTOMATION_MODES, DISCOVERY_LANGUAGES, type Settings, VIDEO_FORMATS, type VideoSettings, VOICE_PROVIDERS } from '../../lib/types.ts';
import { ApiKeysSection } from './ApiKeysSection.tsx';
import { GoogleClientSection } from './GoogleClientSection.tsx';
import { ProviderOrderEditor } from './ProviderOrderEditor.tsx';
import { VoiceFields, voiceForProvider } from './VoiceFields.tsx';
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
const MODE_LABELS: Record<string, string> = { auto: 'Automatic', suggest: 'Suggest (staff approves)', direct: 'Direct (staff types the topic)' };

export const SETTINGS_TABS = [
  { id: 'video', label: 'Video' },
  { id: 'automation', label: 'Automation' },
  { id: 'ai', label: 'AI' },
  { id: 'discovery', label: 'Discovery' },
  { id: 'radar', label: 'Radar' },
  { id: 'keys', label: 'API keys' },
  { id: 'google', label: 'Google' },
  { id: 'users', label: 'Users' },
] as const;
export type SettingsTab = (typeof SETTINGS_TABS)[number]['id'];

/** The tab that holds a form field, so a validation error can point at it. */
export function tabOfField(key: string): SettingsTab {
  if (key.startsWith('discovery')) return 'discovery';
  if (RADAR_NUMBER_FIELDS.some((f) => f.key === key)) return 'radar';
  if (key === 'automationMode' || CADENCE_NUMBER_FIELDS.some((f) => f.key === key)) return 'automation';
  if (key === 'aiProviderOrder' || AI_NUMBER_FIELDS.some((f) => f.key === key) || Object.values(MODEL_FIELDS).includes(key as keyof Settings)) return 'ai';
  return 'video';
}

const FORM_TABS: ReadonlySet<SettingsTab> = new Set(['video', 'automation', 'ai', 'discovery', 'radar']);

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
  const [params, setParams] = useSearchParams();
  const requested = params.get('tab');
  const tab: SettingsTab = admin && SETTINGS_TABS.some((t) => t.id === requested) ? (requested as SettingsTab) : 'video';
  const selectTab = (id: SettingsTab) => setParams(id === 'video' ? {} : { tab: id }, { replace: true });
  const tabsWithErrors = new Set(Object.keys(errors).map(tabOfField));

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
    const firstBad = Object.keys(found)[0];
    if (firstBad !== undefined) {
      setFormError('Some values are not valid. Check the highlighted fields.');
      if (!Object.keys(found).some((k) => tabOfField(k) === tab)) selectTab(tabOfField(firstBad));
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
      const badField = Object.keys(fields)[0];
      if (badField !== undefined && !Object.keys(fields).some((k) => tabOfField(k) === tab)) selectTab(tabOfField(badField));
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
      {admin && (
        <div role="tablist" aria-label="Settings sections" className="flex flex-wrap gap-x-1 border-b border-line">
          {SETTINGS_TABS.map((t) => (
            <button
              key={t.id}
              type="button"
              role="tab"
              id={`settings-tab-${t.id}`}
              aria-selected={tab === t.id}
              aria-controls={`settings-panel-${t.id}`}
              onClick={() => selectTab(t.id)}
              className={`relative min-h-11 shrink-0 whitespace-nowrap border-b-2 px-3 text-sm font-medium ${tab === t.id ? 'border-brand text-ink' : 'border-transparent text-muted hover:text-ink'}`}
            >
              {t.label}
              {tabsWithErrors.has(t.id) && <span className="ml-1.5 inline-block size-2 rounded-full bg-danger align-middle" aria-label="has errors" />}
            </button>
          ))}
        </div>
      )}
      <form onSubmit={submit} noValidate className="flex flex-col gap-6" hidden={!FORM_TABS.has(tab)}>
        <Panel id="video" active={tab}>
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
            <SelectField label="Voice provider" name="voiceProvider" value={String(draft.voiceProvider)} onChange={(e) => {
                set('voiceName', voiceForProvider(e.target.value, String(draft.voiceName ?? '')));
                set('voiceProvider', e.target.value);
              }} error={errors.voiceProvider}>
              {VOICE_PROVIDERS.map((v) => (
                <option key={v} value={v}>
                  {VOICE_LABELS[v]}
                </option>
              ))}
            </SelectField>
            <div className="hidden sm:block" />
            <VoiceFields key={String(draft.voiceProvider)} provider={String(draft.voiceProvider)} value={String(draft.voiceName ?? '')} onChange={(v) => set('voiceName', v)} error={errors.voiceName} />
          </div>
        </Card>
        </Panel>

        {admin && (
          <>
            <Panel id="automation" active={tab}>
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
            </Panel>

            <Panel id="ai" active={tab}>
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
            </Panel>

            <Panel id="radar" active={tab}>
            <Card>
              <h2 className="text-lg font-semibold">Radar</h2>
              <p className="mt-1 text-sm text-muted">Used by the daily Radar of reference channels, in a later phase.</p>
              <div className="mt-4 grid gap-4 sm:grid-cols-2">{RADAR_NUMBER_FIELDS.map(num)}</div>
            </Card>
            </Panel>

            <Panel id="discovery" active={tab}>
            <Card>
              <h2 className="text-lg font-semibold">Discovery</h2>
              <p className="mt-1 text-sm text-muted">Searches each seed topic in each language on YouTube for recent videos far above their channel median, and drafts a channel from them.</p>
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
            </Panel>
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

      {admin && (
        <Panel id="google" active={tab}>
          <GoogleClientSection />
        </Panel>
      )}
      {admin && (
        <Panel id="keys" active={tab}>
          <ApiKeysSection />
        </Panel>
      )}
      {admin && tab === 'users' && (
        <Panel id="users" active={tab}>
          <UsersSection />
        </Panel>
      )}
    </div>
  );
}

/** A tab panel. Every panel stays mounted (one form, one Save), only the active one is shown. */
function Panel({ id, active, children }: { id: SettingsTab; active: SettingsTab; children: ReactNode }) {
  return (
    <div role="tabpanel" id={`settings-panel-${id}`} aria-labelledby={`settings-tab-${id}`} hidden={id !== active}>
      {children}
    </div>
  );
}
