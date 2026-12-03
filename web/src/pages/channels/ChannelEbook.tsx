import { type FormEvent, useEffect, useState } from 'react';
import { Badge, Button, Notice, TextArea, TextField } from '../../components/ui.tsx';
import { api, ApiError, errorMessage, fieldErrors } from '../../lib/api.ts';
import type { Channel, Ebook, ProductDraft } from '../../lib/types.ts';

/** How often the panel asks how the writing is going. */
export const EBOOK_POLL_MS = 3000;

/** Why the writing stopped, in words. */
export function stopReason(code: string | null): string {
  if (code === 'ai_rate_limited') return 'The free AI reached its limit for now. Continue in a few minutes: what was written is kept.';
  if (code === 'ai_key_missing' || code === 'ai_key_invalid') return 'No AI provider has a working key. Add one in Settings › AI, then continue.';
  if (code === 'ai_timeout' || code === 'ai_unavailable') return 'The AI did not answer. Continue in a moment: what was written is kept.';
  if (code === 'ai_bad_output') return 'The AI gave an answer that could not be used. Continue to try that part again.';
  if (code === 'interrupted') return 'Tríade restarted while writing. Continue: what was written is kept.';
  return 'The writing stopped. Continue to pick up from where it was.';
}

/** The e-book routes explain a refused state in words; the general text for it speaks of videos. */
const said = (err: unknown) => (err instanceof ApiError && err.code === 'invalid_state' ? err.message : errorMessage(err));

function BriefForm({ channel, onStarted, onCancel }: { channel: Channel; onStarted: () => void; onCancel: () => void }) {
  const [topic, setTopic] = useState('');
  const [chapters, setChapters] = useState('8');
  const [notes, setNotes] = useState('');
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setError(null);
    setErrors({});
    try {
      // Not a whole number: sent as typed, so the API says what is wrong with the field.
      const count = /^\d+$/.test(chapters.trim()) ? Number(chapters.trim()) : chapters.trim();
      await api('POST', `/channels/${channel.id}/ebook`, { topic: topic.trim(), chapters: count, notes: notes.trim() });
      onStarted();
    } catch (err) {
      setErrors(fieldErrors(err));
      setError(said(err));
      setBusy(false);
    }
  };

  return (
    <form onSubmit={submit} noValidate className="flex flex-col gap-3">
      <TextField label="What the e-book is about" name={`ebook-topic-${channel.id}`} value={topic} onChange={(e) => setTopic(e.target.value)} error={errors.topic} maxLength={300} hint={`One sentence, in any language: the book is written in the channel’s language (${channel.language}).`} />
      <div className="grid gap-3 sm:grid-cols-4">
        <TextField label="Chapters" name={`ebook-chapters-${channel.id}`} value={chapters} onChange={(e) => setChapters(e.target.value)} error={errors.chapters} inputMode="numeric" maxLength={2} hint="3 to 12." />
      </div>
      <TextArea label="Notes for the writer" name={`ebook-notes-${channel.id}`} rows={3} value={notes} onChange={(e) => setNotes(e.target.value)} error={errors.notes} maxLength={500} hint="Optional: what to cover, what to leave out, the tone." />
      <p className="text-sm text-muted">The free AI writes one chapter at a time, so a book takes some minutes. It never promises results, names investments or invents facts, but you must read it before selling.</p>
      <div className="flex flex-wrap gap-2">
        <Button type="submit" variant="primary" busy={busy}>
          Write the e-book
        </Button>
        <Button onClick={onCancel} disabled={busy}>
          Cancel
        </Button>
      </div>
      {error && <Notice tone="danger">{error}</Notice>}
    </form>
  );
}

/**
 * The e-book of the product (ADR 0023): the AI writes it from one sentence, Tríade builds the PDF files, and an admin
 * reads and approves them before the product may show on the public page. The files are downloaded here and handed to
 * whoever takes the payment: Tríade does not deliver them.
 */
export function ChannelEbook({ channel, admin, onChanged, onUse }: { channel: Channel; admin: boolean; onChanged: () => void; onUse: (draft: ProductDraft) => void }) {
  const summary = channel.ebook;
  const [asking, setAsking] = useState(false);
  const [busy, setBusy] = useState<'resume' | 'approve' | 'delete' | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [full, setFull] = useState<Ebook | null>(null);
  const status = summary?.status ?? null;

  // While it is being written, ask again every few seconds.
  useEffect(() => {
    if (status !== 'WRITING') return;
    const t = setInterval(onChanged, EBOOK_POLL_MS);
    return () => clearInterval(t);
  }, [status, onChanged]);

  // A finished book: its files and what it says about itself. Read again for a new book, or on "Try again".
  const startedAt = summary?.startedAt ?? null;
  const [unread, setUnread] = useState<string | null>(null);
  const [attempt, setAttempt] = useState(0);
  // What to read: this book, on this try.
  const wanted = status === 'READY' && startedAt ? `${startedAt}#${attempt}` : null;
  useEffect(() => {
    if (!wanted) return;
    let cancelled = false;
    api<Ebook>('GET', `/channels/${channel.id}/ebook`)
      .then((e) => {
        if (cancelled) return;
        setUnread(null);
        setFull(e);
        // The channel has another book than the list shows: read the list again.
        if (`${e.startedAt}#${attempt}` !== wanted) onChanged();
      })
      .catch((err: unknown) => !cancelled && setUnread(said(err)));
    return () => {
      cancelled = true;
    };
  }, [wanted, attempt, channel.id, onChanged]);
  // Only what was read for this very book counts.
  const book = status === 'READY' && full?.startedAt === startedAt ? full : null;

  const act = async (kind: NonNullable<typeof busy>, work: () => Promise<unknown>) => {
    setBusy(kind);
    setError(null);
    try {
      await work();
      onChanged();
    } catch (err) {
      setError(said(err));
      onChanged();
    } finally {
      setBusy(null);
    }
  };

  const remove = () => {
    const held = !summary?.approved && channel.product?.paymentUrl ? ' You did not approve it, so the payment link leaves the product: it stays off the public page until you save it again.' : ' The product stays as it is.';
    if (window.confirm(`Delete the e-book of “${channel.title}”? Its text and files are gone.${held}`)) void act('delete', () => api('DELETE', `/channels/${channel.id}/ebook?startedAt=${encodeURIComponent(summary?.startedAt ?? '')}`));
  };
  const again = () => {
    if (!summary || window.confirm(`Write a new e-book for “${channel.title}”? The current one is replaced and must be approved again.`)) setAsking(true);
  };
  const files = book?.files ?? [];
  const draft = book?.productDraft ?? null;

  if (!summary && !admin) return null;
  return (
    <section className="flex flex-col gap-3 rounded-md bg-sunken p-3" aria-label={`E-book of ${channel.title}`}>
      <div className="flex flex-wrap items-center gap-2">
        <h5 className="text-sm font-semibold">E-book</h5>
        {status === 'WRITING' && <Badge tone="info">Writing</Badge>}
        {status === 'FAILED' && <Badge tone="warn">Stopped</Badge>}
        {status === 'READY' && <Badge tone={summary?.approved ? 'ok' : 'warn'}>{summary?.approved ? 'Approved' : 'Waiting for you to read it'}</Badge>}
      </div>
      {asking ? (
        <BriefForm
          channel={channel}
          onCancel={() => setAsking(false)}
          onStarted={() => {
            setAsking(false);
            setFull(null);
            onChanged();
          }}
        />
      ) : (
        <>
          {!summary && <p className="text-sm text-muted">No e-book yet. Say what it is about and the AI writes it, with its gifts, as PDF files.</p>}
          {summary && status === 'WRITING' && (
            <output className="text-sm">
              Writing part {Math.min(summary.done + 1, summary.total)} of {summary.total}. This takes some minutes; you can leave this page.
            </output>
          )}
          {summary && status === 'FAILED' && (
            <Notice tone="warn">
              {stopReason(summary.error)} {summary.done} of {summary.total} parts are written.
            </Notice>
          )}
          {summary && status === 'READY' && (
            <>
              <p className="text-sm">{summary.pages} pages.{summary.approved ? '' : ' Read the files before selling: the product stays off the public page until you approve the e-book.'}</p>
              {unread && (
                <Notice tone="danger">
                  {unread}{' '}
                  <button type="button" className="font-medium underline" onClick={() => setAttempt((n) => n + 1)}>
                    Try again
                  </button>
                </Notice>
              )}
              {admin && files.length > 0 && (
                <ul className="flex flex-col gap-1 text-sm">
                  {files.map((f) => (
                    <li key={f.index}>
                      <a href={`/api/channels/${channel.id}/ebook/files/${f.index}`} download={f.name} className="font-medium text-brand underline">
                        Download: {f.title}
                      </a>{' '}
                      <span className="text-muted">({f.index === 0 ? 'the book' : 'gift'}, PDF)</span>
                    </li>
                  ))}
                </ul>
              )}
              {admin && <p className="text-xs text-muted">Tríade does not deliver the files: give them to the service that takes the payment, or send them yourself.</p>}
            </>
          )}
          {admin && (
            <div className="flex flex-wrap gap-2">
              {!summary && (
                <Button variant="primary" onClick={() => setAsking(true)}>
                  Write the e-book with AI
                </Button>
              )}
              {status === 'FAILED' && (
                <Button variant="primary" onClick={() => void act('resume', () => api('POST', `/channels/${channel.id}/ebook/resume`))} busy={busy === 'resume'} disabled={busy !== null}>
                  Continue
                </Button>
              )}
              {book && !summary?.approved && (
                <Button variant="primary" onClick={() => void act('approve', () => api('POST', `/channels/${channel.id}/ebook/approve`, { startedAt: book.startedAt }))} busy={busy === 'approve'} disabled={busy !== null}>
                  I read it: approve for sale
                </Button>
              )}
              {draft && (
                <Button onClick={() => onUse(draft)} disabled={busy !== null}>
                  Fill the product from the e-book
                </Button>
              )}
              {summary && status !== 'WRITING' && (
                <>
                  <Button onClick={again} disabled={busy !== null}>
                    Write a new e-book
                  </Button>
                  <Button variant="danger" onClick={remove} busy={busy === 'delete'} disabled={busy !== null}>
                    Delete e-book
                  </Button>
                </>
              )}
            </div>
          )}
        </>
      )}
      {error && <Notice tone="danger">{error}</Notice>}
    </section>
  );
}
