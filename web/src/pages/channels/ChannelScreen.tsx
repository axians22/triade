import { useCallback, useEffect, useState } from 'react';
import { Link, Outlet, useLocation, useOutletContext, useParams } from 'react-router';
import { Badge, Crumbs, Notice, PageHeader, Spinner } from '../../components/ui.tsx';
import { api, ApiError, errorMessage } from '../../lib/api.ts';
import type { ChannelDetail } from '../../lib/types.ts';
import { channelState, connectionFailed } from './channel-state.ts';

export interface ChannelContext {
  channel: ChannelDetail;
  setChannel: (update: (old: ChannelDetail) => ChannelDetail) => void;
  reload: () => void;
}

export const useChannel = () => useOutletContext<ChannelContext>();

const TABS = [
  { path: '', label: 'Videos' },
  { path: '/settings', label: 'Settings' },
] as const;

/** `read` counts the readings: reload() asks for another one. */
type State = ({ id: string; channel: ChannelDetail } | { id: string; error: string }) & { read?: number };

/** One channel, in two tabs: its videos and its settings. */
export function ChannelScreen() {
  const { id = '' } = useParams();
  const { pathname } = useLocation();
  const [state, setState] = useState<State | null>(null);
  // A new number reads everything again.
  const [turn, setTurn] = useState(0);
  const tab = pathname.slice(`/channels/${id}`.length).replace(/\/$/, '');

  useEffect(() => {
    let cancelled = false;
    api<ChannelDetail>('GET', `/channels/${encodeURIComponent(id)}`)
      .then((channel) => !cancelled && setState({ id, channel, read: turn }))
      .catch((e: unknown) => {
        const gone = e instanceof ApiError && (e.status === 404 || e.status === 400);
        if (!cancelled) setState({ id, error: gone ? 'Not found. It may have been removed.' : errorMessage(e), read: turn });
      });
    return () => {
      cancelled = true;
    };
  }, [id, turn]);

  const reload = useCallback(() => setTurn((t) => t + 1), []);
  const setChannel = useCallback((update: (old: ChannelDetail) => ChannelDetail) => setState((s) => (s && 'channel' in s ? { ...s, channel: update(s.channel) } : s)), []);

  if (!state || state.id !== id) return <Spinner label="Loading channel…" />;
  if ('error' in state) return <Notice tone="danger">{state.error}</Notice>;

  const { channel } = state;
  const base = `/channels/${channel.id}`;
  const badge = channelState(channel);
  const failed = connectionFailed(channel);

  return (
    <div className="flex flex-col gap-6">
      <div>
        <Crumbs items={[{ to: '/channels', label: 'Channels' }, { label: channel.name, tag: 'channel' }]} />
        <PageHeader title={channel.name} description={channel.identity?.tagline} actions={<Badge tone={badge.tone}>{badge.label}</Badge>} />
        <nav aria-label="Channel" className="flex flex-wrap gap-1 border-b border-line">
          {TABS.map((t) => {
            // The connection is mended in Settings, so its tab carries the warning.
            const alert = failed && t.path === '/settings';
            const current = tab === t.path;
            const look = alert ? `text-danger ${current ? 'border-danger' : 'border-transparent'}` : current ? 'border-brand text-ink' : 'border-transparent text-muted hover:text-ink';
            return (
              <Link key={t.label} to={`${base}${t.path}`} aria-current={current ? 'page' : undefined} className={`flex items-center gap-2 border-b-2 px-4 py-2 text-sm font-medium ${look}`}>
                {t.label}
                {alert && <Badge tone="danger">YouTube failed</Badge>}
              </Link>
            );
          })}
        </nav>
      </div>
      <Outlet context={{ channel, setChannel, reload } satisfies ChannelContext} />
    </div>
  );
}
