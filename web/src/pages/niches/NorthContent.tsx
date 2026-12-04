import { type FormEvent, useState } from 'react';
import { Badge, Button, Card, formatDateTime, Notice, TextArea, TextField } from '../../components/ui.tsx';
import { api, errorMessage, fieldErrors } from '../../lib/api.ts';
import type { Niche, North, NorthInput } from '../../lib/types.ts';
import { apiPathToKey, draftToNorth, emptyNorthDraft, LIST_FIELDS, NORTH_MAX_TEXT, NORTH_TEXT_FIELDS, type NorthDraft, northTextLength, northToDraft, validateNorth } from './north-form.ts';
function NorthView({ north }: { north: North }) {
  const rows: [string, string][] = [
    ...NORTH_TEXT_FIELDS.map((f): [string, string] => [f.label, north[f.key] || '—']),
    ['Duration', `${north.durationMinMinutes} to ${north.durationMaxMinutes} minutes`],
    ['Forbidden topics', north.forbiddenTopics.join(', ') || '—'],
    ['Variations: voices', north.variations.voices.join(', ') || '—'],
    ['Variations: music', north.variations.music.join(', ') || '—'],
    ['Variations: openings', north.variations.openings.join(', ') || '—'],
    ['Variations: visuals', north.variations.visuals.join(', ') || '—'],
  ];
  return (
    <dl className="grid gap-3 sm:grid-cols-[12rem_1fr]">
      {rows.map(([k, v]) => (
        <div key={k} className="contents">
          <dt className="text-sm font-medium text-muted">{k}</dt>
          <dd className="whitespace-pre-wrap text-sm">{v}</dd>
        </div>
      ))}
    </dl>
  );
}

/** `initial` fills the form without saving: the current version, or a draft to review. */
export function NorthForm({ nicheId, initial, onSaved }: { nicheId: string; initial: NorthInput | null; onSaved: (n: North) => void }) {
  const [draft, setDraft] = useState<NorthDraft>(() => (initial ? northToDraft(initial) : emptyNorthDraft()));
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [error, setError] = useState<string | null>(null);
  const [saved, setSaved] = useState<number | null>(null);
  const [busy, setBusy] = useState(false);
  const used = northTextLength(draftToNorth(draft));

  const set = (key: keyof NorthDraft, value: string) => {
    setDraft((d) => ({ ...d, [key]: value }));
    setSaved(null);
  };

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    setSaved(null);
    setError(null);
    const found = validateNorth(draft);
    setErrors(found);
    if (Object.keys(found).length) {
      setError(found[''] ?? 'Some fields are not valid. Check the highlighted fields.');
      return;
    }
    setBusy(true);
    try {
      const north = await api<North>('PUT', `/niches/${nicheId}/north`, draftToNorth(draft));
      setSaved(north.version);
      onSaved(north);
    } catch (err) {
      const fields = Object.fromEntries(Object.entries(fieldErrors(err)).map(([k, v]) => [apiPathToKey(k), v]));
      setErrors(fields);
      setError(fields[''] ?? errorMessage(err));
    } finally {
      setBusy(false);
    }
  };

  return (
    <form onSubmit={submit} noValidate className="flex flex-col gap-4">
      {NORTH_TEXT_FIELDS.map((f) => (
        <TextArea key={f.key} label={f.label} name={f.key} hint={f.hint} rows={f.rows ?? 3} value={draft[f.key]} onChange={(e) => set(f.key, e.target.value)} error={errors[f.key]} />
      ))}
      <div className="grid gap-4 sm:grid-cols-2">
        <TextField label="Duration: minimum minutes" name="durationMinMinutes" type="number" min={1} max={180} value={draft.durationMinMinutes} onChange={(e) => set('durationMinMinutes', e.target.value)} error={errors.durationMinMinutes} />
        <TextField label="Duration: maximum minutes" name="durationMaxMinutes" type="number" min={1} max={180} value={draft.durationMaxMinutes} onChange={(e) => set('durationMaxMinutes', e.target.value)} error={errors.durationMaxMinutes} />
      </div>
      {LIST_FIELDS.map((f) => (
        <TextArea key={f.key} label={f.label} name={f.key} hint={f.hint} rows={3} value={draft[f.key]} onChange={(e) => set(f.key, e.target.value)} error={errors[f.key]} />
      ))}
      <p className={`text-xs ${used > NORTH_MAX_TEXT ? 'font-medium text-danger' : 'text-muted'}`} aria-live="polite">
        {used.toLocaleString('en')} of {NORTH_MAX_TEXT.toLocaleString('en')} characters
      </p>
      {error && <Notice tone="danger">{error}</Notice>}
      {saved !== null && <Notice tone="ok">Content saved as version {saved}.</Notice>}
      <div>
        <Button type="submit" variant="primary" busy={busy}>
          Save as a new version
        </Button>
      </div>
    </form>
  );
}

/** The content rules of a channel (the north: admins edit it, each save is a new version) and the version history. */
export function ContentCards({ niche, versions, canEdit, onSaved }: { niche: Niche; versions: North[]; canEdit: boolean; onSaved: (n: North) => void }) {
  const [viewing, setViewing] = useState<number | null>(null);
  const [editing, setEditing] = useState(false);
  const [savedVersion, setSavedVersion] = useState<number | null>(null);
  const current = niche.north;
  const shown = viewing !== null ? versions.find((v) => v.version === viewing) : null;
  const showForm = canEdit && (editing || !current);

  return (
    <>
      <Card>
        <div className="mb-4 flex flex-wrap items-center gap-3">
          <h2 className="text-lg font-semibold">Content</h2>
          <p className="basis-full text-sm text-muted">What this channel talks about and how. Every script follows these rules.</p>
          {current ? <Badge tone="ok">Current version: v{current.version}</Badge> : <Badge tone="warn">No content yet</Badge>}
          {current && <span className="text-xs text-muted">saved {formatDateTime(current.createdAt)}</span>}
          {canEdit && current && !editing && (
            <Button
              className="ml-auto"
              onClick={() => {
                setSavedVersion(null);
                setEditing(true);
              }}
            >
              Edit content
            </Button>
          )}
          {canEdit && current && editing && (
            <Button variant="ghost" className="ml-auto" onClick={() => setEditing(false)}>
              Close editor
            </Button>
          )}
        </div>
        {savedVersion !== null && !showForm && (
          <div className="mb-4">
            <Notice tone="ok">Content saved as version {savedVersion}.</Notice>
          </div>
        )}
        {!current && !canEdit && <p className="text-sm text-muted">An admin has not written this channel’s content yet. Videos need it.</p>}
        {showForm && (
          <NorthForm
            key={current?.version ?? 0}
            nicheId={niche.id}
            initial={current}
            onSaved={(saved) => {
              setEditing(false);
              setSavedVersion(saved.version);
              onSaved(saved);
            }}
          />
        )}
        {current && !showForm && <NorthView north={current} />}
      </Card>
      <Card>
        <h2 className="text-lg font-semibold">Content history</h2>
        {versions.length === 0 ? (
          <p className="mt-2 text-sm text-muted">No versions yet.</p>
        ) : (
          <ul className="mt-3">
            {versions.map((v) => (
              <li key={v.version} className="flex flex-wrap items-center gap-3 border-b border-line py-2 last:border-b-0">
                <span className="font-medium">v{v.version}</span>
                {v.version === current?.version && <Badge tone="ok">current</Badge>}
                <span className="text-sm text-muted">{formatDateTime(v.createdAt)}</span>
                <Button variant="ghost" className="ml-auto min-h-8 py-1" aria-expanded={viewing === v.version} onClick={() => setViewing(viewing === v.version ? null : v.version)}>
                  {viewing === v.version ? `Hide v${v.version}` : `View v${v.version}`}
                </Button>
                {viewing === v.version && shown && (
                  <div className="basis-full rounded-md bg-sunken p-4">
                    <NorthView north={shown} />
                  </div>
                )}
              </li>
            ))}
          </ul>
        )}
      </Card>
    </>
  );
}
