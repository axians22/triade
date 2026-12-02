import { type FormEvent, useState } from 'react';
import { Badge, Button, Card, formatDateTime, Notice, TextField } from '../../components/ui.tsx';
import { api, errorMessage, fieldErrors } from '../../lib/api.ts';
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

function Ideas({ entry }: { entry: ChannelNameIdeas }) {
  return (
    <section aria-label={`Names in ${entry.language}`}>
      <div className="flex flex-wrap items-center gap-2">
        <Badge tone="info">{entry.language}</Badge>
        <span className="text-xs text-muted">suggested {formatDateTime(entry.createdAt)}</span>
      </div>
      <ul className="mt-2">
        {entry.names.map((n) => (
          <li key={n.name} className="grid gap-x-4 gap-y-0.5 border-b border-line py-2 last:border-b-0 sm:grid-cols-[minmax(0,14rem)_minmax(0,1fr)]">
            <div className="min-w-0">
              <p className="break-words font-medium">{n.name}</p>
              <p className="break-all font-mono text-xs text-muted">@{handleOf(n.name)}</p>
            </div>
            <p className="text-sm text-muted">{n.why}</p>
          </li>
        ))}
      </ul>
    </section>
  );
}

/** AI ideas for the name of a channel of this niche, one list per language. Admins ask for them; staff read them. */
export function ChannelNamesCard({ niche, canEdit, onChanged }: { niche: Niche; canEdit: boolean; onChanged: (n: Niche) => void }) {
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
        Names for a YouTube channel of this niche, written by the AI from the niche’s content. They are ideas: before using one, search YouTube to check that the name and the handle are free.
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
      {!niche.north && canEdit && <p className="mt-3 text-xs text-muted">This niche has no content rules yet, so the ideas come from its name only. Write the content first for better names.</p>}
      {error && (
        <div className="mt-3">
          <Notice tone="danger">{error}</Notice>
        </div>
      )}
      {ideas.length === 0 ? (
        <p className="mt-4 text-sm text-muted">{canEdit ? 'No ideas yet. Choose a language and press Suggest names.' : 'No ideas yet. An admin can ask for them.'}</p>
      ) : (
        <div className="mt-5 flex flex-col gap-6">
          {ideas.map((entry) => (
            <Ideas key={entry.language} entry={entry} />
          ))}
        </div>
      )}
      {canEdit && ideas.length > 0 && <p className="mt-4 text-xs text-muted">Asking again for a language replaces its list.</p>}
    </Card>
  );
}
