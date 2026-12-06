import { type FormEvent, useState } from 'react';
import { Button, Notice, TextArea, TextField } from '../../components/ui.tsx';
import { api, errorMessage, fieldErrors } from '../../lib/api.ts';
import type { ChannelDetail } from '../../lib/types.ts';

export const ABOUT_MAX = 12_000;
export const MINUTES_MAX = 180;

interface Draft {
  about: string;
  durationMinMinutes: string;
  durationMaxMinutes: string;
}

export function validateText(d: Draft): Record<string, string> {
  const errors: Record<string, string> = {};
  if (d.about.trim().length > ABOUT_MAX) errors.about = `At most ${ABOUT_MAX.toLocaleString('en')} characters.`;
  for (const key of ['durationMinMinutes', 'durationMaxMinutes'] as const) {
    const n = Number(d[key]);
    if (!Number.isInteger(n) || n < 1 || n > MINUTES_MAX) errors[key] = `A whole number from 1 to ${MINUTES_MAX}.`;
  }
  if (!errors.durationMinMinutes && !errors.durationMaxMinutes && Number(d.durationMinMinutes) > Number(d.durationMaxMinutes)) errors.durationMinMinutes = 'Not more than the maximum.';
  return errors;
}

/** What the channel is, in the owner's words, and how long its videos are. */
export function ChannelTextForm({ channel, saveLabel = 'Save', onSaved }: { channel: ChannelDetail; saveLabel?: string; onSaved: (c: ChannelDetail) => void }) {
  const [draft, setDraft] = useState<Draft>({ about: channel.about, durationMinMinutes: String(channel.durationMinMinutes), durationMaxMinutes: String(channel.durationMaxMinutes) });
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [error, setError] = useState<string | null>(null);
  const [saved, setSaved] = useState(false);
  const [busy, setBusy] = useState(false);

  const set = (key: keyof Draft, value: string) => {
    setDraft((d) => ({ ...d, [key]: value }));
    setSaved(false);
  };

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    setSaved(false);
    setError(null);
    const found = validateText(draft);
    setErrors(found);
    if (Object.keys(found).length) return;
    setBusy(true);
    try {
      const next = await api<ChannelDetail>('PATCH', `/channels/${channel.id}`, {
        about: draft.about.trim(),
        durationMinMinutes: Number(draft.durationMinMinutes),
        durationMaxMinutes: Number(draft.durationMaxMinutes),
      });
      setSaved(true);
      onSaved(next);
    } catch (err) {
      setErrors(fieldErrors(err));
      setError(errorMessage(err));
    } finally {
      setBusy(false);
    }
  };

  return (
    <form onSubmit={submit} noValidate className="flex flex-col gap-4">
      <TextArea
        label="About the channel"
        name="about"
        rows={10}
        value={draft.about}
        onChange={(e) => set('about', e.target.value)}
        error={errors.about}
        hint={`${draft.about.trim().length.toLocaleString('en')} of ${ABOUT_MAX.toLocaleString('en')} characters. In your own words: the subject, who watches, the tone, how videos open and end, what to avoid. Every script follows it.`}
      />
      <div className="grid gap-4 sm:grid-cols-[minmax(0,12rem)_minmax(0,12rem)]">
        <TextField label="Video length: from (minutes)" name="durationMinMinutes" type="number" min={1} max={MINUTES_MAX} value={draft.durationMinMinutes} onChange={(e) => set('durationMinMinutes', e.target.value)} error={errors.durationMinMinutes} />
        <TextField label="to (minutes)" name="durationMaxMinutes" type="number" min={1} max={MINUTES_MAX} value={draft.durationMaxMinutes} onChange={(e) => set('durationMaxMinutes', e.target.value)} error={errors.durationMaxMinutes} />
      </div>
      <p className="text-xs text-muted">With the Short format of Settings › Video, every video is under a minute.</p>
      {error && <Notice tone="danger">{error}</Notice>}
      <div className="flex items-center gap-3">
        <Button type="submit" variant="primary" busy={busy}>
          {saveLabel}
        </Button>
        {saved && <output className="text-sm text-muted">Saved.</output>}
      </div>
    </form>
  );
}
