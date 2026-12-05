import { type FormEvent, useState } from 'react';
import { useUser } from '../../auth/AuthContext.tsx';
import { Button, buttonClass, Card, Notice, TextField } from '../../components/ui.tsx';
import { api, errorMessage, fieldErrors } from '../../lib/api.ts';
import type { Channel } from '../../lib/types.ts';
import { ChannelOffers } from './ChannelOffers.tsx';
import { ChannelProduct } from './ChannelProduct.tsx';
import { ChannelPublicPage } from './ChannelPublicPage.tsx';
import { useChannel } from './ChannelScreen.tsx';
import { NotStarted } from './NotStarted.tsx';

/** What the page is called: the name an admin gave it, else the YouTube title. */
export const pageNameOf = (c: Channel) => c.pageName ?? c.title;

/** The name of the page; saving it empty goes back to the YouTube title. */
export function PageNameForm({ channel, onChanged }: { channel: Channel; onChanged: () => void }) {
  const [value, setValue] = useState(channel.pageName ?? '');
  const [error, setError] = useState<string | undefined>();
  const [saved, setSaved] = useState(false);
  const [busy, setBusy] = useState(false);
  // Publishing a page without a YouTube account fixes its name (ADR 0027): the field follows.
  const [seen, setSeen] = useState(channel.pageName);
  if (seen !== channel.pageName) {
    setSeen(channel.pageName);
    setValue(channel.pageName ?? '');
  }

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
      <TextField label="Name of the page" name="pageName" value={value} onChange={(e) => setValue(e.target.value)} error={error} hint={`Shown at the top of the page and on what it sells. Leave empty to use ${channel.connected ? `“${channel.title}”` : 'the YouTube title once connected'}.`} maxLength={100} />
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
  const { youtube, reload } = useChannel();
  const user = useUser();
  if (!youtube) return <NotStarted title="Sales page" text="The page can be made and can sell now, before YouTube is connected." label="Create the page" />;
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
