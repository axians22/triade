import { type ReactNode, useEffect, useState } from 'react';
import { Link } from 'react-router';
import { Pager } from '../../components/Pager.tsx';
import { Badge, buttonClass, Card, Notice } from '../../components/ui.tsx';
import { api, errorMessage } from '../../lib/api.ts';
import type { ChannelPage } from '../../lib/types.ts';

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

const PAGE_SIZE = 10;

/** What depends on the person: accounts to reconnect (expired, refused, or about to expire). Nothing, no card. */
export function NeedsYou() {
  const [page, setPage] = useState(1);
  const [channels, setChannels] = useState<ChannelPage | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    api<ChannelPage>('GET', `/channels?attention=true&page=${page}&pageSize=${PAGE_SIZE}`)
      .then((list) => !cancelled && setChannels(list))
      .catch((e: unknown) => !cancelled && setError(errorMessage(e)));
    return () => {
      cancelled = true;
    };
  }, [page]);

  if (error) return <Notice tone="danger">{error}</Notice>;
  if (!channels || channels.total === 0) return null;

  return (
    <Card className="border-warn">
      <h2 className="text-lg font-semibold">Needs you</h2>
      <ul className="mt-1">
        {channels.items.map((c) => (
          <Todo key={c.id} tone="danger" tag="Reconnect" to={`/channels/${c.id}/settings`} action="Open channel">
            {c.name} · {c.tokenState === 'expiring' ? 'the YouTube connection expires soon' : 'the YouTube connection stopped working'}
          </Todo>
        ))}
      </ul>
      <Pager label="Pages of what needs you" page={page} total={channels.total} pageSize={channels.pageSize} onPage={setPage} />
    </Card>
  );
}
