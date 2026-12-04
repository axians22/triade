import { type FormEvent, useCallback, useEffect, useState } from 'react';
import { Link, useParams } from 'react-router';
import { useUser } from '../../auth/AuthContext.tsx';
import { Badge, Button, buttonClass, Card, Crumbs, Notice, PageHeader, Spinner, TextField } from '../../components/ui.tsx';
import { api, errorMessage, fieldErrors } from '../../lib/api.ts';
import type { Channel } from '../../lib/types.ts';
import { ChannelProduct } from './ChannelProduct.tsx';
import { ChannelPublicPage } from './ChannelPublicPage.tsx';

/** What the page is called: the name an admin gave it, else the YouTube title. */
export const pageNameOf = (c: Channel) => c.pageName ?? c.title;

/** One of the two names of a channel; saving it empty goes back to the YouTube title. */
export function NameForm({ channel, field, label, hint, onChanged }: { channel: Channel; field: 'displayName' | 'pageName'; label: string; hint: string; onChanged: () => void }) {
  const [value, setValue] = useState(channel[field] ?? '');
  const [error, setError] = useState<string | undefined>();
  const [saved, setSaved] = useState(false);
  const [busy, setBusy] = useState(false);

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    const name = value.trim();
    setSaved(false);
    if (/[<>]/.test(name)) return setError('Plain text, without < >.');
    setError(undefined);
    setBusy(true);
    try {
      await api('PATCH', `/channels/${channel.id}`, { [field]: name || null });
      setValue(name);
      setSaved(true);
      onChanged();
    } catch (err) {
      setError(fieldErrors(err)[field] ?? errorMessage(err));
    } finally {
      setBusy(false);
    }
  };

  return (
    <form onSubmit={submit} noValidate className="grid gap-4 sm:grid-cols-[minmax(0,24rem)_auto] sm:items-start">
      <TextField label={label} name={field} value={value} onChange={(e) => setValue(e.target.value)} error={error} hint={hint} maxLength={100} />
      <div className="flex items-center gap-3 sm:pt-6">
        <Button type="submit" busy={busy}>
          Save name
        </Button>
        {saved && (
          <output className="text-sm text-muted">Saved.</output>
        )}
      </div>
    </form>
  );
}

function PageState({ channel }: { channel: Channel }) {
  return channel.publicSlug ? <Badge tone="ok">Public</Badge> : <Badge tone="warn">Not public</Badge>;
}

/** On the channel page: the way into its page. */
export function PageCard({ channel }: { channel: Channel }) {
  return (
    <Card>
      <div className="flex flex-wrap items-center gap-3">
        <div className="min-w-0 flex-1">
          <h2 className="text-lg font-semibold">Channel page</h2>
          <p className="break-words text-sm text-muted">
            <strong>{pageNameOf(channel)}</strong>
            {channel.publicSlug ? ` · /blog/${channel.publicSlug}` : ''} · the single page where the channel sells its things and shows its videos.
          </p>
        </div>
        <PageState channel={channel} />
        <Link to={`/channels/${channel.id}/page`} className={buttonClass('secondary')}>
          Open page
        </Link>
      </div>
    </Card>
  );
}

/** The single page of a channel: its name, its public address and what it sells. */
export function ChannelSitePage() {
  const { id = '' } = useParams();
  const user = useUser();
  const [channel, setChannel] = useState<Channel | null>(null);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(() => {
    api<Channel[]>('GET', '/channels')
      .then((all) => {
        const found = all.find((c) => c.id === id);
        if (!found) return setError('Not found. It may have been removed.');
        setChannel(found);
        setError(null);
      })
      .catch((e: unknown) => setError(errorMessage(e)));
  }, [id]);

  useEffect(load, [load]);

  if (error && !channel) return <Notice tone="danger">{error}</Notice>;
  if (!channel) return <Spinner label="Loading page…" />;
  const name = pageNameOf(channel);

  return (
    <div className="flex flex-col gap-6">
      <div>
        <Crumbs
          items={[
            { to: '/themes', label: 'Themes' },
            { to: `/themes/${channel.nicheId}`, label: channel.nicheName, tag: 'theme' },
            { to: `/channels/${channel.id}`, label: channel.name, tag: 'channel' },
            { label: name, tag: 'page' },
          ]}
        />
        <PageHeader
          title={name}
          description="The single page of the channel: what it sells and its videos."
          actions={
            <>
              <PageState channel={channel} />
              {channel.publicSlug && (
                <a href={`/blog/${channel.publicSlug}`} target="_blank" rel="noreferrer" className={buttonClass('primary')}>
                  View page
                </a>
              )}
            </>
          }
        />
      </div>
      {error && <Notice tone="danger">{error}</Notice>}
      {!channel.active && <Notice tone="warn">This channel is disconnected: its page sells nothing. Reconnect it on the channel page.</Notice>}
      {user.isAdmin && (
        <Card>
          <h2 className="mb-3 text-lg font-semibold">Page name</h2>
          <NameForm key={channel.id} channel={channel} field="pageName" label="Name of the page" hint={`Shown at the top of the page and on what it sells. Leave empty to use “${channel.title}”.`} onChanged={load} />
        </Card>
      )}
      {channel.active && (
        <Card>
          <h2 className="text-lg font-semibold">Address and products</h2>
          <div className="flex flex-col gap-3 pt-3">
            <ChannelPublicPage channel={channel} admin={user.isAdmin} onChanged={load} />
            <ChannelProduct channel={channel} admin={user.isAdmin} onChanged={load} />
          </div>
        </Card>
      )}
    </div>
  );
}
