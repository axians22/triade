import { type FormEvent, useState } from 'react';
import { Link } from 'react-router';
import { useUser } from '../../auth/AuthContext.tsx';
import { Button, buttonClass, Card, Notice, TextField } from '../../components/ui.tsx';
import { api, errorMessage, fieldErrors } from '../../lib/api.ts';
import type { Channel } from '../../lib/types.ts';
import { ChannelOffers } from './ChannelOffers.tsx';
import { ChannelProduct } from './ChannelProduct.tsx';
import { ChannelPublicPage } from './ChannelPublicPage.tsx';
import { useChannel } from './ChannelScreen.tsx';

/** What the page is called: the name an admin gave it, else the YouTube title. */
export const pageNameOf = (c: Channel) => c.pageName ?? c.title;

/** The name of the page; saving it empty goes back to the YouTube title. */
export function PageNameForm({ channel, onChanged }: { channel: Channel; onChanged: () => void }) {
  const [value, setValue] = useState(channel.pageName ?? '');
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
      await api('PATCH', `/channels/${channel.id}`, { pageName: name || null });
      setValue(name);
      setSaved(true);
      onChanged();
    } catch (err) {
      setError(fieldErrors(err).pageName ?? errorMessage(err));
    } finally {
      setBusy(false);
    }
  };

  return (
    <form onSubmit={submit} noValidate className="grid gap-4 sm:grid-cols-[minmax(0,24rem)_auto] sm:items-start">
      <TextField label="Name of the page" name="pageName" value={value} onChange={(e) => setValue(e.target.value)} error={error} hint={`Shown at the top of the page and on what it sells. Leave empty to use “${channel.title}”.`} maxLength={100} />
      <div className="flex items-center gap-3 sm:pt-6">
        <Button type="submit" busy={busy}>
          Save name
        </Button>
        {saved && <output className="text-sm text-muted">Saved.</output>}
      </div>
    </form>
  );
}

/** The sales page tab: the single page of the channel, its name, its public address and what it sells. */
export function ChannelPageTab() {
  const { niche, youtube, reload } = useChannel();
  const user = useUser();
  if (!youtube) {
    return (
      <Card>
        <h2 className="text-lg font-semibold">Sales page</h2>
        <p className="mt-1 text-sm text-muted">The page of the channel is set up once the channel is connected to its YouTube account.</p>
        <div className="mt-3">
          <Link to={`/channels/${niche.id}/settings`} className={buttonClass('primary')}>
            Connect YouTube
          </Link>
        </div>
      </Card>
    );
  }
  return (
    <>
      {!youtube.active && <Notice tone="warn">This channel is disconnected: its page sells nothing. Reconnect it in Settings.</Notice>}
      <Card>
        <div className="mb-3 flex flex-wrap items-center gap-3">
          <h2 className="min-w-0 flex-1 break-words text-lg font-semibold">{pageNameOf(youtube)}</h2>
          {youtube.publicSlug && (
            <a href={`/blog/${youtube.publicSlug}`} target="_blank" rel="noreferrer" className={buttonClass('primary')}>
              View page
            </a>
          )}
        </div>
        {user.isAdmin && <PageNameForm key={youtube.id} channel={youtube} onChanged={reload} />}
      </Card>
      {youtube.active && (
        <Card>
          <h2 className="text-lg font-semibold">Address and products</h2>
          <div className="flex flex-col gap-3 pt-3">
            <ChannelPublicPage channel={youtube} admin={user.isAdmin} onChanged={reload} />
            <ChannelProduct channel={youtube} admin={user.isAdmin} onChanged={reload} />
            <ChannelOffers key={youtube.id} channel={youtube} admin={user.isAdmin} onChanged={reload} />
          </div>
        </Card>
      )}
    </>
  );
}
