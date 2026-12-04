import { useCallback, useEffect, useState } from 'react';
import { Link, useParams } from 'react-router';
import { useUser } from '../../auth/AuthContext.tsx';
import { WalkthroughNext } from '../../components/Walkthrough.tsx';
import { Button, Card, Crumbs, formatDateTime, Notice, PageHeader, Spinner } from '../../components/ui.tsx';
import { api, errorMessage } from '../../lib/api.ts';
import type { Automation, Channel, MakeResult, Video, VideoPage } from '../../lib/types.ts';
import { BLOCKED, channelText, IdeaRow } from '../videos/AutomationCard.tsx';
import { failureText, IN_PROGRESS, REFRESH_MS, VideoBadge } from '../videos/video-display.tsx';
import { ChannelRow } from './ChannelsPage.tsx';
import { NameForm, PageCard } from './ChannelSitePage.tsx';

const PAGE_SIZE = 10;

/** What to say after "Generate new video". */
function madeText(r: MakeResult['result']): { tone: 'ok' | 'warn' | 'danger'; text: string } {
  if (r === 'video') return { tone: 'ok', text: 'A new video is being made. It shows in the list below.' };
  if (r === 'failed') return { tone: 'danger', text: 'The AI could not write a topic now. Try again in a moment.' };
  return { tone: 'warn', text: BLOCKED[r] };
}

function VideoRow({ video, admin, onDeleted }: { video: Video; admin: boolean; onDeleted: () => void }) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const name = video.title ?? video.theme;
  const inProgress = IN_PROGRESS.includes(video.state);

  const remove = async () => {
    const onYoutube = video.youtubeVideoId ? ' It stays on YouTube: delete it there in YouTube Studio.' : '';
    if (!window.confirm(`Delete “${name}” from Tríade?${onYoutube}`)) return;
    setBusy(true);
    setError(null);
    try {
      await api('DELETE', `/videos/${encodeURIComponent(video.id)}`);
      onDeleted();
    } catch (err) {
      setError(errorMessage(err));
      setBusy(false);
    }
  };

  return (
    <li className="flex flex-col gap-2 border-b border-line py-3 last:border-b-0 sm:flex-row sm:items-center sm:gap-4">
      <div className="min-w-0 flex-1">
        <Link to={`/videos/${video.id}`} className="font-medium text-brand underline-offset-2 hover:underline">
          {name}
        </Link>
        <p className="truncate text-sm text-muted">
          {formatDateTime(video.createdAt)}
          {video.source && ` · modelled on “${video.source.title}”`}
        </p>
        {video.state === 'FAILED' && <p className="text-sm text-danger">{failureText(video.failureReason)}</p>}
        {error && <p className="text-sm text-danger">{error}</p>}
      </div>
      <VideoBadge video={video} />
      {admin && !inProgress && (
        <Button variant="danger" busy={busy} onClick={() => void remove()} aria-label={`Delete: ${name}`}>
          Delete
        </Button>
      )}
    </li>
  );
}

/** One channel: its videos (generate a new one, delete), what the automation will do, its identity and its public page. */
export function ChannelPage() {
  const { id = '' } = useParams();
  const user = useUser();
  const [channel, setChannel] = useState<Channel | null>(null);
  const [automation, setAutomation] = useState<Automation | null>(null);
  const [error, setError] = useState<string | null>(null);
  // A new object reads the videos again, even for the same page.
  const [query, setQuery] = useState({ page: 1 });
  const [videos, setVideos] = useState<VideoPage | null>(null);
  const [making, setMaking] = useState(false);
  const [made, setMade] = useState<ReturnType<typeof madeText> | null>(null);
  const busy = videos?.items.some((v) => IN_PROGRESS.includes(v.state)) ?? false;

  const loadChannel = useCallback(() => {
    Promise.all([api<Channel[]>('GET', '/channels'), api<Automation>('GET', '/automation')])
      .then(([all, auto]) => {
        const found = all.find((c) => c.id === id);
        if (!found) return setError('Not found. It may have been removed.');
        setChannel(found);
        setAutomation(auto);
        setError(null);
      })
      .catch((e: unknown) => setError(errorMessage(e)));
  }, [id]);

  useEffect(loadChannel, [loadChannel]);

  useEffect(() => {
    let cancelled = false;
    const load = () =>
      api<VideoPage>('GET', `/videos?channelId=${encodeURIComponent(id)}&page=${query.page}&pageSize=${PAGE_SIZE}`)
        .then((d) => {
          if (cancelled) return;
          // The last video of the last page was deleted: step back instead of showing an empty page.
          if (d.items.length === 0 && d.total > 0 && query.page > 1) return setQuery({ page: Math.ceil(d.total / d.pageSize) });
          setVideos(d);
        })
        .catch((e: unknown) => !cancelled && setError(errorMessage(e)));
    void load();
    const timer = busy ? window.setInterval(() => void load(), REFRESH_MS) : undefined;
    return () => {
      cancelled = true;
      window.clearInterval(timer);
    };
  }, [id, query, busy]);

  const reload = () => {
    setQuery((q) => ({ ...q }));
    loadChannel();
  };

  const make = async () => {
    setMaking(true);
    setMade(null);
    try {
      const { result } = await api<MakeResult>('POST', `/automation/channels/${encodeURIComponent(id)}/make`);
      setMade(madeText(result));
      if (result === 'video') {
        setQuery({ page: 1 });
        loadChannel();
      }
    } catch (err) {
      setMade({ tone: 'danger', text: errorMessage(err) });
    } finally {
      setMaking(false);
    }
  };

  if (error && !channel) return <Notice tone="danger">{error}</Notice>;
  if (!channel) return <Spinner label="Loading channel…" />;

  const plan = automation?.channels.find((c) => c.channelId === channel.id);
  const ideas = automation?.ideas.filter((i) => i.channelId === channel.id) ?? [];
  const pages = videos ? Math.max(1, Math.ceil(videos.total / videos.pageSize)) : 1;
  const first = videos?.items[0];

  return (
    <div className="flex flex-col gap-6">
      <div>
        <Crumbs items={[{ to: '/themes', label: 'Themes' }, { to: `/themes/${channel.nicheId}`, label: channel.nicheName, tag: 'theme' }, { label: channel.name, tag: 'channel' }]} />
        <PageHeader title={channel.name} description={channel.identity?.tagline ?? `${channel.nicheName} · ${channel.language}`} />
      </div>
      <Card>
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <h2 className="text-lg font-semibold">Videos</h2>
            {automation && (
              <p className="mt-1 text-sm text-muted">
                {automation.mode === 'direct' ? 'Automation is off: videos are made when you ask for one.' : plan ? channelText(plan) : 'This channel is disconnected, so no video is made.'}
                {plan && automation.mode !== 'direct' && ` ${plan.outliersLeft === 1 ? '1 outlier left.' : `${plan.outliersLeft} outliers left.`}`}
              </p>
            )}
          </div>
          {channel.active && (
            <div className="flex flex-wrap gap-2">
              <Link to="/videos/new" className="inline-flex min-h-10 items-center px-2 text-sm text-brand underline">
                Write a topic by hand
              </Link>
              {user.isAdmin && (
                <Button variant="primary" busy={making} onClick={() => void make()}>
                  Generate new video
                </Button>
              )}
            </div>
          )}
        </div>
        {made && (
          <div className="mt-3">
            <Notice tone={made.tone}>{made.text}</Notice>
          </div>
        )}
        {error && (
          <div className="mt-3">
            <Notice tone="danger">{error}</Notice>
          </div>
        )}
        {ideas.length > 0 && (
          <section aria-label="Topics waiting for approval" className="mt-4">
            <h3 className="text-sm font-semibold uppercase tracking-wide text-muted">Topics waiting for approval</h3>
            <ul className="mt-2">
              {ideas.map((i) => (
                <IdeaRow key={i.id} idea={i} onDecided={reload} />
              ))}
            </ul>
          </section>
        )}
        {!videos && !error && <Spinner label="Loading videos…" />}
        {videos?.total === 0 && <p className="mt-3 text-sm text-muted">No videos yet. “Generate new video” makes the first one from the best outlier of the theme, with nothing to type.</p>}
        {videos && videos.items.length > 0 && (
          <ul className="mt-2">
            {videos.items.map((v) => (
              <VideoRow key={v.id} video={v} admin={user.isAdmin} onDeleted={reload} />
            ))}
          </ul>
        )}
        {videos && pages > 1 && (
          <nav aria-label="Pages" className="mt-4 flex items-center justify-between gap-2">
            <Button disabled={query.page <= 1} onClick={() => setQuery((q) => ({ page: q.page - 1 }))}>
              Previous
            </Button>
            <span className="text-sm text-muted">
              Page {query.page} of {pages} · {videos.total} videos
            </span>
            <Button disabled={query.page >= pages} onClick={() => setQuery((q) => ({ page: q.page + 1 }))}>
              Next
            </Button>
          </nav>
        )}
      </Card>
      <WalkthroughNext to={first ? `/videos/${first.id}` : null} label="Continue: open the video" hint="Press “Generate new video” above to continue." />
      <PageCard channel={channel} />
      {user.isAdmin && (
        <Card>
          <h2 className="mb-3 text-lg font-semibold">Channel name</h2>
          <NameForm key={channel.id} channel={channel} field="displayName" label="Name of the channel" hint={`On YouTube it is “${channel.title}”. Leave empty to use that name here.`} onChanged={loadChannel} />
        </Card>
      )}
      <Card>
        <h2 className="text-lg font-semibold">Connection and identity</h2>
        <ul>
          <ChannelRow channel={channel} admin={user.isAdmin} onChanged={loadChannel} linked={false} />
        </ul>
      </Card>
    </div>
  );
}
