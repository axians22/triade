import { type ReactNode, useEffect, useState } from 'react';
import { Link } from 'react-router';
import { Badge, buttonClass, Card, Notice } from '../../components/ui.tsx';
import { api, errorMessage } from '../../lib/api.ts';
import type { Channel } from '../../lib/types.ts';

function Todo({ tone, tag, to, action, children }: { tone: 'warn' | 'danger'; tag: string; to: string; action: string; children: ReactNode }) {
  return (
    <li className="flex flex-wrap items-center gap-3 border-b border-line py-3 last:border-b-0">
      <Badge tone={tone}>{tag}</Badge>
      <span className="min-w-0 flex-1 text-sm">{children}</span>
      <Link to={to} className={buttonClass('secondary')}>
        {action}
      </Link>
    </li>
  );
}

/** The channels whose YouTube connection needs a click: expired, refused, or about to expire. */
const needsReconnect = (c: Channel) => c.connected && c.active && c.tokenState !== 'connected';

/** What depends on the person: accounts to reconnect. Nothing, no card. */
export function NeedsYou() {
  const [channels, setChannels] = useState<Channel[] | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    api<Channel[]>('GET', '/channels')
      .then((list) => !cancelled && setChannels(list))
      .catch((e: unknown) => !cancelled && setError(errorMessage(e)));
    return () => {
      cancelled = true;
    };
  }, []);

  if (error) return <Notice tone="danger">{error}</Notice>;
  const reconnect = channels?.filter(needsReconnect) ?? [];
  if (reconnect.length === 0) return null;

  return (
    <Card className="border-warn">
      <h2 className="text-lg font-semibold">Needs you</h2>
      <ul className="mt-1">
        {reconnect.map((c) => (
          <Todo key={c.id} tone="danger" tag="Reconnect" to={`/channels/${c.nicheId}/settings`} action="Open channel">
            {c.name} · {c.tokenState === 'expiring' ? 'the YouTube connection expires soon' : 'the YouTube connection stopped working'}
          </Todo>
        ))}
      </ul>
    </Card>
  );
}
