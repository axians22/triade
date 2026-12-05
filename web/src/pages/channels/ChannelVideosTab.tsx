import { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router';
import { useUser } from '../../auth/AuthContext.tsx';
import { Button, Card, formatDateTime, Notice, Spinner } from '../../components/ui.tsx';
import { api, errorMessage } from '../../lib/api.ts';
import type { Channel, MakeResult, NextVideo, Video, VideoPage } from '../../lib/types.ts';
import { failureText, IN_PROGRESS, isMoving, REFRESH_MS, VideoBadge } from '../videos/video-display.tsx';
import { useChannel } from './ChannelScreen.tsx';
import { NotStarted } from './NotStarted.tsx';

const PAGE_SIZE = 10;

/** Why “Generate new video” cannot make one now. */
const BLOCKED: Record<NonNullable<NextVideo['blocked']>, string> = {
  token: 'The YouTube token expired or was refused: reconnect the channel.',
  no_north: 'The channel has no content yet.',
  no_outliers: 'No unused reference video left: open the channel settings and use Find reference videos, or wait for the next Discovery run.',
  busy: 'A video is being made; the next one can start after it.',
};

/** What “Generate new video” has to work with. */
function nextText({ blocked, outliersLeft }: NextVideo): string {
  if (blocked) return BLOCKED[blocked];
  return outliersLeft === 1 ? '1 reference video left to model.' : `${outliersLeft} reference videos left to model.`;
}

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

/** The videos tab: generate a new one from a reference video, or by hand, and delete. */
export function ChannelVideosTab() {
  const { youtube } = useChannel();
  if (youtube) return <Videos channel={youtube} />;
  return <NotStarted title="Videos" text="Videos can be made now. They are posted (private) once YouTube is connected." label="Start making videos" />;
}

function Videos({ channel }: { channel: Channel }) {
  const id = channel.id;
  const user = useUser();
  const [next, setNext] = useState<NextVideo | null>(null);
  const [error, setError] = useState<string | null>(null);
  // A new object reads the videos again, even for the same page.
  const [query, setQuery] = useState({ page: 1 });
  const [videos, setVideos] = useState<VideoPage | null>(null);
  const [making, setMaking] = useState(false);
  const [made, setMade] = useState<ReturnType<typeof madeText> | null>(null);
  const busy = videos?.items.some(isMoving) ?? false;

  const loadNext = useCallback(() => {
    api<NextVideo>('GET', `/channels/${encodeURIComponent(id)}/next-video`)
      .then(setNext)
      .catch((e: unknown) => setError(errorMessage(e)));
  }, [id]);

  // Also when a video stops moving: the next one may be possible again.
  useEffect(loadNext, [loadNext, busy]);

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
    loadNext();
  };

  const make = async () => {
    setMaking(true);
    setMade(null);
    try {
      const { result } = await api<MakeResult>('POST', `/channels/${encodeURIComponent(id)}/next-video`);
      setMade(madeText(result));
      if (result === 'video') {
        setQuery({ page: 1 });
        loadNext();
      }
    } catch (err) {
      setMade({ tone: 'danger', text: errorMessage(err) });
    } finally {
      setMaking(false);
    }
  };

  const pages = videos ? Math.max(1, Math.ceil(videos.total / videos.pageSize)) : 1;

  return (
    <Card>
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h2 className="text-lg font-semibold">Videos</h2>
          <p className="mt-1 text-sm text-muted">{channel.active ? next && nextText(next) : 'This channel is disconnected, so no video is made.'}</p>
        </div>
        {channel.active && (
          <div className="flex flex-wrap gap-2">
            <Link to={`/videos/new?channel=${channel.id}`} className="inline-flex min-h-10 items-center px-2 text-sm text-brand underline">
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
      {channel.active && !channel.connected && (
        <div className="mt-3">
          <Notice tone="info">
            Videos are posted automatically (private) once YouTube is connected.{' '}
            {user.isAdmin ? (
              <Link to={`/channels/${channel.nicheId}/settings`} className="font-medium underline">
                Connect it in Settings
              </Link>
            ) : (
              'An admin connects it in Settings.'
            )}
          </Notice>
        </div>
      )}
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
      {!videos && !error && <Spinner label="Loading videos…" />}
      {videos?.total === 0 && <p className="mt-3 text-sm text-muted">No videos yet. “Generate new video” makes the first one from the best outlier among the reference videos, with nothing to type.</p>}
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
  );
}
