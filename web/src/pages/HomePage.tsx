import { type ReactNode, useEffect, useState } from 'react';
import { Link } from 'react-router';
import { Badge, buttonClass, Card, Notice, PageHeader, Spinner } from '../components/ui.tsx';
import { api, errorMessage } from '../lib/api.ts';
import type { Automation, Channel, Overview } from '../lib/types.ts';
import { channelText } from './videos/AutomationCard.tsx';
import { VideoBadge } from './videos/video-display.tsx';

interface HomeData {
  overview: Overview;
  automation: Automation;
  channels: Channel[];
}

function Stat({ label, value, to }: { label: string; value: number; to?: string }) {
  const body = (
    <>
      <p className="text-sm text-muted">{label}</p>
      <p className="text-3xl font-semibold">{value}</p>
    </>
  );
  const box = 'block rounded-lg border border-line bg-surface p-4';
  return <li>{to ? <Link to={to} className={`${box} hover:border-brand`} aria-label={`${label}: ${value}`}>{body}</Link> : <div className={box}>{body}</div>}</li>;
}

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
function needsReconnect(c: Channel): boolean {
  return c.active && c.tokenState !== 'connected';
}

/** The first page: what is happening and what depends on the person. */
export function HomePage() {
  const [data, setData] = useState<HomeData | null>(null);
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
  if (!data) return <Spinner label="Loading…" />;
  const { overview, automation, channels } = data;
  const { counts, toPublish } = overview;
  const reconnect = channels.filter(needsReconnect);
  const nothing = toPublish.total === 0 && automation.ideas.length === 0 && reconnect.length === 0;

  return (
    <div className="flex flex-col gap-6">
      <PageHeader title="Home" description="What is happening and what depends on you." />
      {counts.niches === 0 && (
        <Notice tone="info" title="Start with Discovery">
          Discovery finds niches where small channels got big videos. Pick one and Tríade walks you to the first video.{' '}
          <Link to="/discovery" className="font-medium underline">
            Open Discovery
          </Link>
        </Notice>
      )}
      <ul className="grid grid-cols-2 gap-4 lg:grid-cols-4" aria-label="Numbers">
        <Stat label="Niches" value={counts.niches} to="/niches" />
        <Stat label="Channels" value={counts.channels} to="/niches" />
        <Stat label="Videos live" value={counts.videosLive} />
        <Stat label="Being made now" value={counts.videosInProgress} />
      </ul>
      <Card>
        <h2 className="text-lg font-semibold">Needs you</h2>
        {nothing && <p className="mt-2 text-sm text-muted">Nothing needs you right now.</p>}
        <ul className="mt-1">
          {toPublish.items.map((v) => (
            <Todo key={v.id} tone="warn" tag="Watch" to={`/videos/${v.id}`} action="Open video">
              “{v.title ?? v.theme}” · {v.channelTitle}
            </Todo>
          ))}
          {automation.ideas.map((i) => (
            <Todo key={i.id} tone="warn" tag="Choose theme" to={`/channels/${i.channelId}`} action="Open channel">
              {i.channelTitle} · “{i.theme}” is waiting for your approval
            </Todo>
          ))}
          {reconnect.map((c) => (
            <Todo key={c.id} tone="danger" tag="Reconnect" to={`/channels/${c.id}`} action="Open channel">
              {c.title} · {c.tokenState === 'expiring' ? 'the YouTube connection expires soon' : 'the YouTube connection stopped working'}
            </Todo>
          ))}
        </ul>
        {toPublish.total > toPublish.items.length && <p className="mt-2 text-sm text-muted">And {toPublish.total - toPublish.items.length} more videos waiting to be published, on their channel pages.</p>}
      </Card>
      <div className="grid gap-6 lg:grid-cols-2">
        <Card>
          <h2 className="text-lg font-semibold">Next automatic videos</h2>
          {automation.mode === 'direct' && (
            <p className="mt-2 text-sm text-muted">
              Automation is off. Videos are made only when you press “Generate new video” on a channel.{' '}
              <Link to="/settings?tab=automation" className="text-brand underline">
                Change in Settings
              </Link>
            </p>
          )}
          {automation.mode !== 'direct' && automation.channels.length === 0 && <p className="mt-2 text-sm text-muted">No channel connected yet.</p>}
          {automation.mode !== 'direct' && (
            <ul className="mt-1">
              {automation.channels.map((c) => (
                <li key={c.channelId} className="border-b border-line py-2 text-sm last:border-b-0">
                  <Link to={`/channels/${c.channelId}`} className="font-medium text-brand underline-offset-2 hover:underline">
                    {c.channelTitle}
                  </Link>{' '}
                  <span className="text-muted">{channelText(c)}</span>
                </li>
              ))}
            </ul>
          )}
        </Card>
        <Card>
          <h2 className="text-lg font-semibold">Latest videos</h2>
          {overview.latest.length === 0 && <p className="mt-2 text-sm text-muted">No videos yet.</p>}
          <ul className="mt-1">
            {overview.latest.map((v) => (
              <li key={v.id} className="flex flex-wrap items-center gap-3 border-b border-line py-2 text-sm last:border-b-0">
                <span className="min-w-0 flex-1">
                  <Link to={`/videos/${v.id}`} className="font-medium text-brand underline-offset-2 hover:underline">
                    {v.title ?? v.theme}
                  </Link>{' '}
                  <span className="text-muted">· {v.channelTitle}</span>
                </span>
                <VideoBadge video={v} />
              </li>
            ))}
          </ul>
        </Card>
      </div>
      <div className="flex flex-wrap gap-2">
        <Link to="/discovery" className={buttonClass('primary')}>
          Find a new niche
        </Link>
        <Link to="/niches" className={buttonClass('secondary')}>
          See niches and channels
        </Link>
      </div>
    </div>
  );
}
