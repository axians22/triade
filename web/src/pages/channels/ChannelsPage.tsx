import { useEffect, useState } from 'react';
import { Link, useSearchParams } from 'react-router';
import { useUser } from '../../auth/AuthContext.tsx';
import { Badge, Button, buttonClass, Card, Notice, PageHeader, Spinner } from '../../components/ui.tsx';
import { api, errorMessage } from '../../lib/api.ts';
import type { ChannelLine, ChannelLinePage } from '../../lib/types.ts';
import { CONNECT_FAILURES } from './ChannelConnection.tsx';
import { channelState } from './channel-state.ts';
import { NeedsYou } from './NeedsYou.tsx';

export const CHANNELS_PAGE_SIZE = 50;

function Line({ channel, admin }: { channel: ChannelLine; admin: boolean }) {
  const state = channelState(channel.youtube);
  return (
    <li className="flex flex-wrap items-center gap-3 border-b border-line py-3 last:border-b-0">
      <div className="min-w-0 flex-1">
        <Link to={`/channels/${channel.id}`} className="break-words font-medium text-brand underline-offset-2 hover:underline">
          {channel.name}
        </Link>
        <p className="text-sm text-muted">{!channel.youtube ? 'Not on YouTube yet' : channel.youtube.connected ? channel.youtube.language : `${channel.youtube.language} · not on YouTube yet`}</p>
      </div>
      {!channel.hasContent && admin && (
        <Link to={`/channels/new?channel=${channel.id}&step=content`} className="text-sm text-brand underline" aria-label={`Continue setup: ${channel.name}`}>
          Continue setup
        </Link>
      )}
      <Badge tone={state.tone}>{state.label}</Badge>
    </li>
  );
}

/** The first page: what depends on the person, then every channel. */
export function ChannelsPage() {
  const user = useUser();
  const [params, setParams] = useSearchParams();
  // Google's redirect lands here when it cannot tell which channel it was for.
  const [result] = useState(() => ({ result: params.get('result'), reason: params.get('reason') }));
  const [query, setQuery] = useState({ page: 1 });
  const [list, setList] = useState<ChannelLinePage | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (params.has('result')) setParams({}, { replace: true });
  }, [params, setParams]);

  useEffect(() => {
    let cancelled = false;
    api<ChannelLinePage>('GET', `/niches/lines?page=${query.page}&pageSize=${CHANNELS_PAGE_SIZE}`)
      .then((l) => {
        if (cancelled) return;
        if (l.items.length === 0 && l.total > 0 && query.page > 1) return setQuery({ page: Math.ceil(l.total / l.pageSize) });
        setList(l);
        setError(null);
      })
      .catch((e: unknown) => !cancelled && setError(errorMessage(e)));
    return () => {
      cancelled = true;
    };
  }, [query]);

  const pages = list ? Math.max(1, Math.ceil(list.total / list.pageSize)) : 1;

  return (
    <div className="flex flex-col gap-6">
      <PageHeader
        title="Channels"
        description="Each channel has its videos and settings."
        actions={
          <>
            <Link to="/discovery" className={buttonClass('secondary')}>
              Discovery
            </Link>
            {user.isAdmin && (
              <Link to="/channels/new" className={buttonClass('primary')}>
                + New
              </Link>
            )}
          </>
        }
      />
      {result.result === 'error' && (
        <Notice tone="danger" title="The YouTube account was not connected">
          {CONNECT_FAILURES[result.reason ?? ''] ?? 'Something went wrong with Google. Try again.'}
        </Notice>
      )}
      <NeedsYou />
      {error && <Notice tone="danger">{error}</Notice>}
      {!list && !error && <Spinner label="Loading channels…" />}
      {list?.total === 0 && (
        <Card>
          <p className="text-sm text-muted">{user.isAdmin ? 'No channels yet. Press “+ New” to create the first one.' : 'No channels yet.'}</p>
        </Card>
      )}
      {list && list.items.length > 0 && (
        <Card>
          <ul aria-label="Channels">
            {list.items.map((c) => (
              <Line key={c.id} channel={c} admin={user.isAdmin} />
            ))}
          </ul>
          {pages > 1 && (
            <nav aria-label="Pages" className="mt-4 flex items-center justify-between gap-2">
              <Button disabled={query.page <= 1} onClick={() => setQuery((q) => ({ page: q.page - 1 }))}>
                Previous
              </Button>
              <span className="text-sm text-muted">
                Page {query.page} of {pages}
              </span>
              <Button disabled={query.page >= pages} onClick={() => setQuery((q) => ({ page: q.page + 1 }))}>
                Next
              </Button>
            </nav>
          )}
        </Card>
      )}
    </div>
  );
}
