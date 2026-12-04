import { type FormEvent, useCallback, useEffect, useState } from 'react';
import { WalkthroughNext } from '../../components/Walkthrough.tsx';
import { useNavigate, useParams } from 'react-router';
import { useUser } from '../../auth/AuthContext.tsx';
import { Badge, Button, Card, Crumbs, formatDateTime, Notice, PageHeader, Spinner, TextArea, TextField } from '../../components/ui.tsx';
import { api, errorMessage, fieldErrors } from '../../lib/api.ts';
import type { Channel, Niche, NicheReferences, North } from '../../lib/types.ts';
import { ChannelNamesCard } from './ChannelNames.tsx';
import { NicheChannels } from './NicheChannels.tsx';
import { ReferenceVideosCard } from './ReferenceVideos.tsx';
import {
  apiPathToKey,
  draftToNorth,
  emptyNorthDraft,
  LIST_FIELDS,
  NORTH_MAX_TEXT,
  NORTH_TEXT_FIELDS,
  type NorthDraft,
  northTextLength,
  northToDraft,
  validateNorth,
} from './north-form.ts';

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

function NorthForm({ nicheId, current, onSaved }: { nicheId: string; current: North | null; onSaved: (n: North) => void }) {
  const [draft, setDraft] = useState<NorthDraft>(() => (current ? northToDraft(current) : emptyNorthDraft()));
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

/** One niche: its channels, its reference videos, its content rules (the north: admins edit it, each save is a new version) and the version history. */
export function NicheDetailPage() {
  const { id = '' } = useParams();
  const user = useUser();
  const navigate = useNavigate();
  const [niche, setNiche] = useState<Niche | null>(null);
  const [versions, setVersions] = useState<North[]>([]);
  const [viewing, setViewing] = useState<number | null>(null);
  const [editing, setEditing] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [deleteError, setDeleteError] = useState<string | null>(null);
  const [savedVersion, setSavedVersion] = useState<number | null>(null);
  const [channels, setChannels] = useState<Channel[]>([]);

  useEffect(() => {
    let cancelled = false;
    Promise.all([api<Niche>('GET', `/niches/${id}`), api<North[]>('GET', `/niches/${id}/norths`)])
      .then(([n, v]) => {
        if (cancelled) return;
        setNiche(n);
        setVersions(v);
        setError(null);
      })
      .catch((e: unknown) => !cancelled && setError(errorMessage(e)));
    return () => {
      cancelled = true;
    };
  }, [id]);

  // Stable: the card polls a search with it, and a new function on every render would restart the wait.
  const referencesChanged = useCallback((references: NicheReferences) => setNiche((old) => (old ? { ...old, references } : old)), []);

  const remove = async () => {
    if (!niche || !window.confirm(`Delete the theme “${niche.name}” and its content rules?`)) return;
    try {
      await api('DELETE', `/niches/${niche.id}`);
      navigate('/themes');
    } catch (e) {
      setDeleteError(errorMessage(e));
    }
  };

  if (error) return <Notice tone="danger">{error}</Notice>;
  if (!niche) return <Spinner label="Loading theme…" />;
  const current = niche.north;
  const shown = viewing !== null ? versions.find((v) => v.version === viewing) : null;
  const canEdit = user.isAdmin;
  const showForm = canEdit && (editing || !current);

  return (
    <div className="flex flex-col gap-6">
      <div>
        <Crumbs items={[{ to: '/themes', label: 'Themes' }, { label: niche.name, tag: 'theme' }]} />
      <PageHeader
        title={niche.name}
        description={niche.slug}
        actions={
          canEdit && (
            <Button variant="danger" onClick={() => void remove()}>
              Delete theme
            </Button>
          )
        }
      />
      </div>
      {deleteError && <Notice tone="danger">{deleteError}</Notice>}
      <NicheChannels niche={niche} admin={user.isAdmin} onLoaded={setChannels} />
      <ReferenceVideosCard niche={niche} canEdit={canEdit} onChanged={referencesChanged} />
      <ChannelNamesCard niche={niche} canEdit={canEdit} onChanged={(n) => setNiche((old) => (old ? { ...old, channelNameIdeas: n.channelNameIdeas } : old))} />
      <WalkthroughNext to={channels[0] ? `/channels/${channels[0].id}` : null} label="Continue: open the channel" hint="Check the content below, then connect the channel above to continue." />
      <Card>
        <div className="mb-4 flex flex-wrap items-center gap-3">
          <h2 className="text-lg font-semibold">Content</h2>
          <p className="basis-full text-sm text-muted">What this theme talks about and how. Every script of its channels follows these rules.</p>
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
        {!current && !canEdit && <p className="text-sm text-muted">An admin has not written this theme’s content rules yet. Videos need them.</p>}
        {showForm && (
          <NorthForm
            key={current?.version ?? 0}
            nicheId={niche.id}
            current={current}
            onSaved={(saved) => {
              setEditing(false);
              setSavedVersion(saved.version);
              setNiche((n) => (n ? { ...n, north: saved } : n));
              setVersions((v) => [saved, ...v.filter((x) => x.version !== saved.version)]);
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
    </div>
  );
}
