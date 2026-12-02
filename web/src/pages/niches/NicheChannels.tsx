import { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router';
import { Card, Notice, Spinner } from '../../components/ui.tsx';
import { api, errorMessage } from '../../lib/api.ts';
import type { Channel } from '../../lib/types.ts';
import { ChannelRow } from '../channels/ChannelsPage.tsx';

/** The channels of one niche, managed in place: token, identity, voice and public page (the same rows as Channels). */
export function NicheChannels({ nicheId, admin }: { nicheId: string; admin: boolean }) {
  const [channels, setChannels] = useState<Channel[] | null>(null);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(() => {
    api<Channel[]>('GET', '/channels')
      .then((all) => {
        setChannels(all.filter((c) => c.nicheId === nicheId));
        setError(null);
      })
      .catch((e: unknown) => setError(errorMessage(e)));
  }, [nicheId]);

  useEffect(load, [load]);

  return (
    <Card>
      <h2 className="text-lg font-semibold">Channels</h2>
      <p className="mt-1 text-sm text-muted">
        One channel per language. Connect another one on{' '}
        <Link to="/channels" className="text-brand underline">
          Channels
        </Link>
        .
      </p>
      {error && <Notice tone="danger">{error}</Notice>}
      {!channels && !error && <Spinner label="Loading channels…" />}
      {channels?.length === 0 && <p className="mt-3 text-sm text-muted">This niche has no channel yet.</p>}
      {channels && channels.length > 0 && (
        <ul className="mt-2">
          {channels.map((c) => (
            <ChannelRow key={c.id} channel={c} admin={admin} onChanged={load} />
          ))}
        </ul>
      )}
    </Card>
  );
}
