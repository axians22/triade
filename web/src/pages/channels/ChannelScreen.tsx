import { useCallback, useEffect, useState } from 'react';
import { Link, Navigate, Outlet, useLocation, useOutletContext, useParams, useSearchParams } from 'react-router';
import { Badge, Crumbs, Notice, PageHeader, Spinner } from '../../components/ui.tsx';
import { api, ApiError, errorMessage } from '../../lib/api.ts';
import type { Channel, Niche } from '../../lib/types.ts';
import { channelState, connectionFailed } from './channel-state.ts';

export interface ChannelContext {
  /** The channel: its name, content and references. */
  niche: Niche;
  setNiche: (update: (old: Niche) => Niche) => void;
  /** Where it publishes (the active row, else the latest), with or without a YouTube account; null while not started. */
  youtube: Channel | null;
  /** Other accounts still connected or with a page online: only channels from before ADR 0025 have them. */
  others: Channel[];
  reload: () => void;
}

export const useChannel = () => useOutletContext<ChannelContext>();

/** The YouTube connection a channel shows: the active one, else the one connected last. */
export function youtubeOf(all: Channel[], nicheId: string): Channel | null {
  const mine = all.filter((c) => c.nicheId === nicheId).toSorted((a, b) => Number(b.active) - Number(a.active) || (b.connectedAt ?? '').localeCompare(a.connectedAt ?? ''));
  return mine[0] ?? null;
}

const leftOver = (all: Channel[], nicheId: string) => {
  const shown = youtubeOf(all, nicheId);
  return all.filter((c) => c.nicheId === nicheId && c.id !== shown?.id && (c.active || c.publicSlug));
};

const TABS = [
  { path: '', label: 'Videos' },
  { path: '/page', label: 'Sales page' },
  { path: '/settings', label: 'Settings' },
] as const;

/** `read` counts the readings: reload() asks for another one. */
type State = ({ id: string; niche: Niche; youtube: Channel | null; others: Channel[] } | { id: string; moved: string } | { id: string; error: string }) & { read?: number };

/** One channel, in three tabs: its videos, the page where it sells, and its settings (ADR 0025). */
export function ChannelScreen() {
  const { id = '' } = useParams();
  const { pathname } = useLocation();
  const [params] = useSearchParams();
  const [state, setState] = useState<State | null>(null);
  // A new number reads everything again.
  const [turn, setTurn] = useState(0);
  const tab = pathname.slice(`/channels/${id}`.length).replace(/\/$/, '');

  useEffect(() => {
    let cancelled = false;
    const load = async (): Promise<State> => {
      const [niche, all] = await Promise.all([
        api<Niche>('GET', `/niches/${encodeURIComponent(id)}`).catch((e: unknown) => {
          if (e instanceof ApiError && (e.status === 404 || e.status === 400)) return null;
          throw e;
        }),
        api<Channel[]>('GET', '/channels'),
      ]);
      if (niche) return { id, niche, youtube: youtubeOf(all, niche.id), others: leftOver(all, niche.id) };
      // Old addresses carried the id of the YouTube connection.
      const old = all.find((c) => c.id === id);
      return old ? { id, moved: old.nicheId } : { id, error: 'Not found. It may have been removed.' };
    };
    load()
      .then((s) => !cancelled && setState({ ...s, read: turn }))
      .catch((e: unknown) => !cancelled && setState({ id, error: errorMessage(e), read: turn }));
    return () => {
      cancelled = true;
    };
  }, [id, turn]);

  const reload = useCallback(() => setTurn((t) => t + 1), []);
  const setNiche = useCallback(
    (update: (old: Niche) => Niche) =>
      setState((s) => {
        if (!s || !('niche' in s)) return s;
        const niche = update(s.niche);
        // The connection carries the channel's name too: a rename made on this screen reaches it without another read.
        const renamed = niche.name !== s.niche.name && s.youtube;
        // Without a YouTube account its title is the channel's name too.
        return { ...s, niche, youtube: renamed ? { ...renamed, name: niche.name, nicheName: niche.name, title: renamed.connected ? renamed.title : niche.name } : s.youtube };
      }),
    [],
  );

  if (!state || state.id !== id) return <Spinner label="Loading channel…" />;
  if ('error' in state) return <Notice tone="danger">{state.error}</Notice>;
  if ('moved' in state) return <Navigate replace to={`/channels/${state.moved}${tab}${params.size ? `?${params}` : ''}`} />;

  const { niche, youtube, others } = state;
  const base = `/channels/${niche.id}`;
  const badge = channelState(youtube);
  const failed = connectionFailed(youtube);
  const crumbs = [
    { to: '/themes', label: 'Themes' },
    ...(niche.themeName ? [{ to: '/themes', label: niche.themeName, tag: 'theme' }] : []),
    ...(tab === '/page' && youtube
      ? [{ to: base, label: niche.name, tag: 'channel' }, { label: youtube.pageName ?? youtube.title, tag: 'page' }]
      : [{ label: niche.name, tag: 'channel' }]),
  ];

  return (
    <div className="flex flex-col gap-6">
      <div>
        <Crumbs items={crumbs} />
        <PageHeader title={niche.name} description={youtube?.identity?.tagline} actions={<Badge tone={badge.tone}>{badge.label}</Badge>} />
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
      <Outlet context={{ niche, setNiche, youtube, others, reload } satisfies ChannelContext} />
    </div>
  );
}
