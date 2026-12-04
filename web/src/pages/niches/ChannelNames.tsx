import { type FormEvent, useRef, useState } from 'react';
import { Badge, Button, Card, formatDateTime, Notice, SelectField, TextField } from '../../components/ui.tsx';
import { api, ApiError, errorMessage, fieldErrors } from '../../lib/api.ts';
import type { ChannelNameIdeas, Niche } from '../../lib/types.ts';

/** Common YouTube audience languages, suggested in the language field (any BCP-47 tag is accepted). */
const LANGUAGES = ['en', 'es', 'pt-BR', 'pt-PT', 'fr', 'de', 'it', 'hi', 'ja', 'ko', 'id', 'ar', 'ru', 'tr', 'pl', 'nl'];
const LANGUAGE_TAG = /^[A-Za-z]{2,3}(?:-[A-Za-z]{4})?(?:-(?:[A-Za-z]{2}|\d{3}))?$/;

/** The handle a name would take on YouTube: ASCII letters and digits only, at most 30. */
export function handleOf(name: string): string {
  return name
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .replace(/[^A-Za-z0-9]/g, '')
    .slice(0, 30);
}

function EntryHeader({ entry }: { entry: ChannelNameIdeas }) {
  return (
    <div className="flex flex-wrap items-center gap-2">
      <Badge tone="info">{entry.language}</Badge>
      <span className="text-xs text-muted">suggested {formatDateTime(entry.createdAt)}</span>
    </div>
  );
}

function Handle({ name }: { name: string }) {
  return <p className="break-all font-mono text-xs text-muted">@{handleOf(name)}</p>;
}

/** The ideas of one language as a select; picking one saves it. */
function Choice({ nicheId, entry, onChanged, onChosen }: { nicheId: string; entry: ChannelNameIdeas; onChanged: (n: Niche) => void; onChosen: (name: string) => Promise<void> }) {
  // The latest value being saved, shown until its request ends; on failure the stored choice comes back.
  const [pending, setPending] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  // The select stays enabled (arrow keys change it at every step on some systems, and disabling it would drop the
  // focus), so saves queue up: they reach the server in the order they were picked.
  const queue = useRef(Promise.resolve());
  const turns = useRef(0);
  const value = pending ?? entry.chosen ?? '';
  const picked = entry.names.find((n) => n.name === value);

  const save = async (name: string, turn: number) => {
    try {
      onChanged(await api<Niche>('PUT', `/niches/${nicheId}/channel-names/choice`, { language: entry.language, name: name || null }));
      // Picking a name renames the channel (only the latest pick).
      if (name && turn === turns.current) await onChosen(name);
    } catch (err) {
      // The only invalid value a select can send is a name of a list replaced meanwhile (another tab).
      if (turn === turns.current) setError(err instanceof ApiError && err.code === 'validation_failed' ? 'That name is no longer in this list. Reload the page.' : errorMessage(err));
    } finally {
      if (turn === turns.current) setPending(null);
    }
  };

  const choose = (name: string) => {
    const turn = ++turns.current;
    setPending(name);
    setError(null);
    queue.current = queue.current.then(() => save(name, turn));
  };

  return (
    <section aria-label={`Names in ${entry.language}`}>
      <EntryHeader entry={entry} />
      <div className="mt-2 max-w-sm">
        <SelectField label={`Channel name (${entry.language})`} name={`channel-name-${entry.language}`} value={value} aria-busy={pending !== null} onChange={(e) => choose(e.target.value)}>
          <option value="">Choose a name…</option>
          {entry.names.map((n) => (
            <option key={n.name} value={n.name}>
              {n.name}
            </option>
          ))}
        </SelectField>
      </div>
      {picked && (
        <div className="mt-2">
          <Handle name={picked.name} />
          <p className="text-sm text-muted">{picked.why}</p>
        </div>
      )}
      {error && (
        <div className="mt-2">
          <Notice tone="danger">{error}</Notice>
        </div>
      )}
    </section>
  );
}

/** The ideas of one language as a read-only list, for who cannot choose. */
function Ideas({ entry }: { entry: ChannelNameIdeas }) {
  return (
    <section aria-label={`Names in ${entry.language}`}>
      <EntryHeader entry={entry} />
      <ul className="mt-2">
        {entry.names.map((n) => (
          <li key={n.name} className="grid gap-x-4 gap-y-0.5 border-b border-line py-2 last:border-b-0 sm:grid-cols-[minmax(0,14rem)_minmax(0,1fr)]">
            <div className="min-w-0">
              <p className="break-words font-medium">
                {n.name} {n.name === entry.chosen && <Badge tone="ok">Chosen</Badge>}
              </p>
              <Handle name={n.name} />
            </div>
            <p className="text-sm text-muted">{n.why}</p>
          </li>
        ))}
      </ul>
    </section>
  );
}

/** AI ideas for the name of this channel, one list per language. Admins ask for them and pick one, which renames it; staff read them. */
export function ChannelNamesCard({ niche, canEdit, onChanged, onChosen }: { niche: Niche; canEdit: boolean; onChanged: (n: Niche) => void; onChosen: (name: string) => Promise<void> }) {
  const ideas = niche.channelNameIdeas ?? [];
  const [language, setLanguage] = useState('');
  const [fieldError, setFieldError] = useState<string | undefined>();
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    setError(null);
    const tag = language.trim();
    const bad = !tag ? 'Required.' : !LANGUAGE_TAG.test(tag) ? 'A language tag such as en, es or pt-BR.' : undefined;
    setFieldError(bad);
    if (bad) return;
    setBusy(true);
    try {
      onChanged(await api<Niche>('POST', `/niches/${niche.id}/channel-names`, { language: tag }));
    } catch (err) {
      const fields = fieldErrors(err);
      setFieldError(fields.language);
      if (!fields.language) setError(errorMessage(err));
    } finally {
      setBusy(false);
    }
  };

  return (
    <Card>
      <h2 className="text-lg font-semibold">Channel name ideas</h2>
      <p className="mt-1 text-sm text-muted">
        Names written by the AI from the channel’s content. Picking one renames the channel here. Before using it on YouTube, search there to check that the name and the handle are free.
      </p>
      {canEdit && (
        <form onSubmit={submit} noValidate className="mt-4 grid gap-4 sm:grid-cols-[minmax(0,16rem)_auto] sm:items-start">
          <TextField label="Language of the channel" name="language" list="channel-name-languages" value={language} onChange={(e) => setLanguage(e.target.value)} error={fieldError} hint="Such as en, es or pt-BR." maxLength={12} />
          <datalist id="channel-name-languages">
            {LANGUAGES.map((l) => (
              <option key={l} value={l}>
                {l}
              </option>
            ))}
          </datalist>
          <div className="sm:pt-6">
            <Button type="submit" variant="primary" busy={busy}>
              Suggest names
            </Button>
          </div>
        </form>
      )}
      {!niche.north && canEdit && <p className="mt-3 text-xs text-muted">This channel has no content yet, so the ideas come from its name only. Write the content first for better names.</p>}
      {error && (
        <div className="mt-3">
          <Notice tone="danger">{error}</Notice>
        </div>
      )}
      {ideas.length === 0 ? (
        <p className="mt-4 text-sm text-muted">{canEdit ? 'No ideas yet. Choose a language and press Suggest names.' : 'No ideas yet. An admin can ask for them.'}</p>
      ) : (
        <div className="mt-5 flex flex-col gap-6">
          {ideas.map((entry) =>
            canEdit ? <Choice key={`${entry.language} ${entry.createdAt}`} nicheId={niche.id} entry={entry} onChanged={onChanged} onChosen={onChosen} /> : <Ideas key={entry.language} entry={entry} />,
          )}
        </div>
      )}
      {canEdit && ideas.length > 0 && <p className="mt-4 text-xs text-muted">Asking again for a language replaces its list and clears the name chosen in it.</p>}
    </Card>
  );
}
