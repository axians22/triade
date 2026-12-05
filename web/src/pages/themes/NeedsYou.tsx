import { type ReactNode, useEffect, useState } from 'react';
import { Link } from 'react-router';
import { Badge, buttonClass, Card, Notice } from '../../components/ui.tsx';
import { api, errorMessage } from '../../lib/api.ts';
import type { Automation, Channel, Overview } from '../../lib/types.ts';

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

/** What depends on the person: videos to watch and publish, topics to approve, accounts to reconnect. Nothing, no card. */
export function NeedsYou() {
  const [data, setData] = useState<{ overview: Overview; automation: Automation; channels: Channel[] } | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    Promise.all([api<Overview>('GET', '/overview'), api<Automation>('GET', '/automation'), api<Channel[]>('GET', '/channels')])
      .then(([overview, automation, channels]) => !cancelled && setData({ overview, automation, channels }))
      .catch((e: unknown) => !cancelled && setError(errorMessage(e)));
    return () => {
      cancelled = true;
    };
  }, []);

  if (error) return <Notice tone="danger">{error}</Notice>;
  if (!data) return null;
  const { overview, automation, channels } = data;
  const { toPublish } = overview;
  const reconnect = channels.filter(needsReconnect);
  if (toPublish.total === 0 && automation.ideas.length === 0 && reconnect.length === 0) return null;
  /** The channel (niche) of a YouTube connection; its own id redirects when the list does not have it. */
  const channelOf = (youtubeId: string) => `/channels/${channels.find((c) => c.id === youtubeId)?.nicheId ?? youtubeId}`;

  return (
    <Card className="border-warn">
      <h2 className="text-lg font-semibold">Needs you</h2>
      <ul className="mt-1">
        {toPublish.items.map((v) => (
          <Todo key={v.id} tone="warn" tag="Watch" to={`/videos/${v.id}`} action="Open video">
            “{v.title ?? v.theme}” · {v.channelTitle}
          </Todo>
        ))}
        {automation.ideas.map((i) => (
          <Todo key={i.id} tone="warn" tag="Choose topic" to={channelOf(i.channelId)} action="Open channel">
            {i.channelTitle} · “{i.theme}” is waiting for your approval
          </Todo>
        ))}
        {reconnect.map((c) => (
          <Todo key={c.id} tone="danger" tag="Reconnect" to={`/channels/${c.nicheId}/settings`} action="Open channel">
            {c.name} · {c.tokenState === 'expiring' ? 'the YouTube connection expires soon' : 'the YouTube connection stopped working'}
          </Todo>
        ))}
      </ul>
      {toPublish.total > toPublish.items.length && <p className="mt-2 text-sm text-muted">And {toPublish.total - toPublish.items.length} more videos waiting to be published, on their channel pages.</p>}
    </Card>
  );
}
