import { type FormEvent, useState } from 'react';
import { Badge, Button, Notice, TextField } from '../../components/ui.tsx';
import { api, errorMessage } from '../../lib/api.ts';
import type { BlogSync, Channel } from '../../lib/types.ts';

/** "Energia Instantânea" -> "energia-instantanea". */
export function slugOf(title: string): string {
  return title
    .normalize('NFD')
    .replaceAll(/[̀-ͯ]/g, '')
    .toLowerCase()
    .replaceAll(/[^a-z0-9]+/g, '-')
    .replaceAll(/^-+|-+$/g, '')
    .slice(0, 60)
    .replace(/-+$/, '');
}

const SLUG = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;

/**
 * The channel's public page (ADR 0019): anyone can open /blog/<address>. It shows the identity and the videos that
 * are public on YouTube. Admins publish and unpublish; staff see the link.
 */
export function ChannelPublicPage({ channel, admin, onChanged }: { channel: Channel; admin: boolean; onChanged: () => void }) {
  const [slug, setSlug] = useState(() => channel.publicSlug ?? slugOf(channel.pageName ?? channel.name));
  const [busy, setBusy] = useState<'save' | 'sync' | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [synced, setSynced] = useState<BlogSync | null>(null);
  const live = channel.publicSlug;

  const save = async (publicSlug: string | null) => {
    setBusy('save');
    setError(null);
    try {
      await api('PATCH', `/channels/${channel.id}`, { publicSlug });
      onChanged();
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setBusy(null);
    }
  };

  const publish = (e: FormEvent) => {
    e.preventDefault();
    const value = slug.trim();
    if (value.length < 3 || value.length > 60 || !SLUG.test(value)) return setError('Use 3 to 60 lowercase letters, digits and hyphens, such as energia-instantanea.');
    void save(value);
  };

  const unpublish = () => {
    if (window.confirm(`Take the page of “${channel.name}” offline? Its address stops working until you publish it again.`)) void save(null);
  };

  const sync = async () => {
    setBusy('sync');
    setError(null);
    try {
      setSynced(await api<BlogSync>('POST', '/blog/sync'));
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setBusy(null);
    }
  };

  return (
    <section aria-label={`Public page of ${channel.name}`} className="flex flex-col gap-3 rounded-md border border-line p-3">
      <div className="flex flex-wrap items-center gap-2">
        <h4 className="text-sm font-semibold">Public page</h4>
        <Badge tone={live ? 'ok' : 'neutral'}>{live ? 'Online' : 'Not published'}</Badge>
      </div>
      {live ? (
        <>
          <p className="text-sm">
            <a href={`/blog/${live}`} target="_blank" rel="noreferrer" className="font-medium text-brand underline">
              /blog/{live}
            </a>{' '}
            <span className="text-muted">
              {channel.connected
                ? 'Anyone with the address sees the identity and the videos that are public on YouTube. A new video appears after you make it public in YouTube Studio (checked every 30 minutes).'
                : 'Anyone with the address sees the page. Videos appear on it after they are posted: connect YouTube, then make them public in YouTube Studio.'}
            </span>
          </p>
          {admin && (
            <div className="flex flex-wrap gap-2">
              {channel.connected && (
                <Button onClick={() => void sync()} busy={busy === 'sync'} disabled={busy !== null}>
                  Check YouTube now
                </Button>
              )}
              <Button variant="danger" onClick={unpublish} busy={busy === 'save'} disabled={busy !== null}>
                Take offline
              </Button>
            </div>
          )}
          {synced?.busy && <Notice tone="info">YouTube is already being checked. Try again in a minute.</Notice>}
          {synced && !synced.busy && (
            <Notice tone={synced.failed > 0 ? 'warn' : 'ok'}>
              {synced.failed > 0 ? 'YouTube could not be read for a channel (expired token?). ' : ''}
              {synced.public} of {synced.checked} uploaded videos are public on YouTube.
            </Notice>
          )}
        </>
      ) : admin ? (
        <form onSubmit={publish} noValidate className="flex flex-col gap-3 sm:flex-row sm:items-end">
          <div className="flex-1">
            <TextField label="Page address" name={`slug-${channel.id}`} value={slug} onChange={(e) => setSlug(e.target.value)} maxLength={60} hint={`The page will be at /blog/${slug.trim() || '…'}`} />
          </div>
          <div className="sm:pb-6">
            <Button type="submit" variant="primary" busy={busy === 'save'}>
              Publish page
            </Button>
          </div>
        </form>
      ) : (
        <p className="text-sm text-muted">An admin can publish a page with this channel’s identity and videos.</p>
      )}
      {error && <Notice tone="danger">{error}</Notice>}
    </section>
  );
}
