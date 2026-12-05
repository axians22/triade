import { type FormEvent, useEffect, useState } from 'react';
import { Button, Notice, Spinner, TextField } from '../../components/ui.tsx';
import { api, errorMessage } from '../../lib/api.ts';
import type { Channel, PhotoPage } from '../../lib/types.ts';

const asDataUrl = (blob: Blob) =>
  new Promise<string>((resolve, reject) => {
    const reader = new FileReader();
    reader.addEventListener('load', () => resolve(String(reader.result)));
    reader.addEventListener('error', () => reject(new Error('unreadable')));
    reader.readAsDataURL(blob);
  });

/** The channel photo as a data URL, which is what the avatar and banner SVG can hold. */
export function useIdentityPhoto(channel: Pick<Channel, 'id' | 'identityPhoto'>): { url?: string; loading: boolean; error: string | null } {
  const version = channel.identityPhoto?.version;
  const key = version ? `${channel.id}@${version}` : null;
  const [read, setRead] = useState<{ key: string; url?: string } | null>(null);

  useEffect(() => {
    if (!key) return;
    let stale = false;
    fetch(`/api/channels/${channel.id}/identity/photo?v=${encodeURIComponent(version!)}`, { credentials: 'same-origin' })
      .then(async (res) => {
        if (!res.ok) throw new Error(`HTTP ${res.status}`);
        const url = await asDataUrl(await res.blob());
        if (!stale) setRead({ key, url });
      })
      .catch(() => {
        if (!stale) setRead({ key });
      });
    return () => {
      stale = true;
    };
  }, [key, channel.id, version]);

  const current = key !== null && read?.key === key ? read : null;
  return { url: current?.url, loading: key !== null && !current, error: current && !current.url ? 'The photo could not be loaded. Reload the page.' : null };
}

/** An admin searches the photo sites and picks the photo behind the avatar and the banner, or goes back to colours only. */
export function PhotoPicker({ channel, onChanged }: { channel: Channel; onChanged: () => void }) {
  const [open, setOpen] = useState(false);
  const [term, setTerm] = useState(channel.identityPhoto?.query ?? '');
  const [found, setFound] = useState<(PhotoPage & { query: string }) | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const run = async (kind: string, work: () => Promise<void>) => {
    setBusy(kind);
    setError(null);
    try {
      await work();
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setBusy(null);
    }
  };

  const search = (query: string, page: number) =>
    run('search', async () => {
      const result = await api<PhotoPage>('GET', `/channels/${channel.id}/identity/photos?query=${encodeURIComponent(query)}&page=${page}`);
      setFound({ ...result, query });
    });

  const submit = (e: FormEvent) => {
    e.preventDefault();
    const query = term.trim();
    if (query.length < 2) return setError('Type at least 2 characters.');
    void search(query, 1);
  };

  const choose = (photoId: string) =>
    run(photoId, async () => {
      await api('PUT', `/channels/${channel.id}/identity/photo`, { provider: found!.provider, photoId, query: found!.query });
      setOpen(false);
      onChanged();
    });

  const remove = () =>
    run('remove', async () => {
      await api('DELETE', `/channels/${channel.id}/identity/photo`);
      onChanged();
    });

  const pages = found ? Math.max(1, Math.ceil(found.total / found.pageSize)) : 1;

  return (
    <div className="flex flex-col gap-3">
      <div className="flex flex-wrap gap-2">
        <Button onClick={() => setOpen(!open)} aria-expanded={open}>
          {channel.identityPhoto ? 'Change photo' : 'Add a photo'}
        </Button>
        {channel.identityPhoto && (
          <Button onClick={() => void remove()} busy={busy === 'remove'} disabled={busy !== null}>
            Remove photo
          </Button>
        )}
      </div>
      {open && (
        <>
          <form onSubmit={submit} noValidate className="flex flex-wrap items-end gap-2">
            <TextField label="Search photos" name="photo-query" value={term} onChange={(e) => setTerm(e.target.value)} maxLength={60} hint="English finds more, such as ancient ruins or night sky." className="min-w-56 flex-1" />
            <Button type="submit" variant="primary" busy={busy === 'search'} disabled={busy !== null}>
              Search
            </Button>
          </form>
          {busy !== null && busy !== 'search' && busy !== 'remove' && <Spinner label="Saving the photo…" />}
          {found && found.items.length === 0 && <p className="text-sm text-muted">No photo for “{found.query}”. Try another term.</p>}
          {found && found.items.length > 0 && (
            <>
              <ul className="grid grid-cols-2 gap-2 sm:grid-cols-3" aria-label="Photos found">
                {found.items.map((p) => (
                  <li key={p.id} className="flex flex-col gap-1">
                    <button type="button" onClick={() => void choose(p.id)} disabled={busy !== null} aria-label={`Use the photo by ${p.author}`} className="overflow-hidden rounded-md border border-line hover:border-brand">
                      <img src={p.thumbnail} alt="" loading="lazy" referrerPolicy="no-referrer" className="aspect-video w-full object-cover" />
                    </button>
                    <a href={p.pageUrl} target="_blank" rel="noopener noreferrer" className="truncate text-xs text-muted underline">
                      {p.author}
                    </a>
                  </li>
                ))}
              </ul>
              <p className="text-xs text-muted">Photos from {found.provider === 'pexels' ? 'Pexels' : 'Pixabay'}. Click one to use it.</p>
              <nav aria-label="Pages of photos" className="flex items-center justify-between gap-3 text-sm">
                <Button disabled={busy !== null || found.page <= 1} onClick={() => void search(found.query, found.page - 1)}>
                  Previous
                </Button>
                <span className="text-muted">
                  Page {found.page} of {pages}
                </span>
                <Button disabled={busy !== null || found.page >= pages} onClick={() => void search(found.query, found.page + 1)}>
                  Next
                </Button>
              </nav>
            </>
          )}
        </>
      )}
      {error && <Notice tone="danger">{error}</Notice>}
    </div>
  );
}
