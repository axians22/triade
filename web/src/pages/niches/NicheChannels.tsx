import { useEffect, useState } from 'react';
import { Link } from 'react-router';
import { Badge, Card, Notice, Spinner } from '../../components/ui.tsx';
import { api, errorMessage } from '../../lib/api.ts';
import type { Channel, ChannelNameIdeas } from '../../lib/types.ts';
import { ConnectForm } from '../channels/ChannelsPage.tsx';
import { handleOf } from './ChannelNames.tsx';

/** A channel in a list of its niche: the name opens its page. */
export function ChannelLine({ channel }: { channel: Channel }) {
  const state = !channel.active ? { tone: 'danger' as const, label: 'Disconnected' } : channel.tokenState === 'connected' ? { tone: 'ok' as const, label: 'Connected' } : { tone: 'warn' as const, label: 'Reconnect' };
  return (
    <li className="flex flex-wrap items-center gap-3 border-b border-line py-3 last:border-b-0">
      <div className="min-w-0 flex-1">
        <Link to={`/channels/${channel.id}`} className="font-medium text-brand underline-offset-2 hover:underline">
          {channel.title}
        </Link>
        <p className="truncate text-sm text-muted">{channel.identity?.tagline ?? 'No identity yet'}</p>
      </div>
      <span className="text-sm text-muted">{channel.language}</span>
      <Badge tone={state.tone}>{state.label}</Badge>
    </li>
  );
}

/** The channels of one niche, and the form that connects another one (a channel is born when its YouTube account is connected). */
export function NicheChannels({ niche, admin, onLoaded }: { niche: { id: string; name: string; channelNameIdeas?: ChannelNameIdeas[] }; admin: boolean; onLoaded?: (channels: Channel[]) => void }) {
  const [channels, setChannels] = useState<Channel[] | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    api<Channel[]>('GET', '/channels')
      .then((all) => {
        if (cancelled) return;
        const mine = all.filter((c) => c.nicheId === niche.id);
        setChannels(mine);
        onLoaded?.(mine);
      })
      .catch((e: unknown) => !cancelled && setError(errorMessage(e)));
    return () => {
      cancelled = true;
    };
  }, [niche.id, onLoaded]);

  // Names chosen for languages that still have no channel: what to type when creating it on YouTube.
  const toCreate = channels ? (niche.channelNameIdeas ?? []).filter((e) => e.chosen && !channels.some((c) => c.active && c.language === e.language)) : [];

  return (
    <Card>
      <h2 className="text-lg font-semibold">Channels</h2>
      <p className="mt-1 text-sm text-muted">One channel per language. Open a channel to see its videos, generate a new one, and manage its identity and public page.</p>
      {error && <Notice tone="danger">{error}</Notice>}
      {!channels && !error && <Spinner label="Loading channels…" />}
      {channels?.length === 0 && <p className="mt-3 text-sm text-muted">This niche has no channel yet.</p>}
      {channels && channels.length > 0 && (
        <ul className="mt-2">
          {channels.map((c) => (
            <ChannelLine key={c.id} channel={c} />
          ))}
        </ul>
      )}
      {admin && (
        <div className="mt-4 border-t border-line pt-4">
          <h3 className="mb-1 font-medium">Connect a channel</h3>
          <p className="mb-3 text-xs text-muted">Create the channel on YouTube first (the name ideas below help), then sign in to Google with the account that owns it.</p>
          {toCreate.length > 0 && (
            <ul aria-label="Chosen channel names" className="mb-3 flex flex-col gap-1 text-sm">
              {toCreate.map((e) => (
                <li key={e.language}>
                  Name chosen for {e.language}: <strong>{e.chosen}</strong> <span className="break-all font-mono text-xs text-muted">@{handleOf(e.chosen!)}</span>
                </li>
              ))}
            </ul>
          )}
          <ConnectForm niches={[niche]} only />
        </div>
      )}
    </Card>
  );
}
