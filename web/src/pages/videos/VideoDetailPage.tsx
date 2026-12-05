import { useEffect, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router';
import { useUser } from '../../auth/AuthContext.tsx';
import { Badge, Button, Card, Crumbs, formatDateTime, Notice, PageHeader, Spinner } from '../../components/ui.tsx';
import { api, errorMessage } from '../../lib/api.ts';
import type { Video } from '../../lib/types.ts';
import { SourceLine } from './AutomationCard.tsx';
import { failureText, IN_PROGRESS, isMoving, REFRESH_MS, StateBadge, STEP_LABELS } from './video-display.tsx';

function Field({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div>
      <dt className="text-sm font-medium text-muted">{label}</dt>
      <dd className="mt-1 text-sm">{children}</dd>
    </div>
  );
}

/** The rendered MP4, played from Tríade itself: it can be watched before (or without) YouTube. */
function Player({ id, title }: { id: string; title: string }) {
  const [missing, setMissing] = useState(false);
  const src = `/api/videos/${encodeURIComponent(id)}/file`;
  return (
    <div className="mt-6">
      <h2 className="text-lg font-semibold">Video</h2>
      {missing ? (
        <p className="mt-2 text-sm text-muted">The video file is not available any more.</p>
      ) : (
        <>
          {/* The subtitles are burned into the picture by the factory: there is no separate caption track. */}
          {/* oxlint-disable-next-line jsx-a11y/media-has-caption */}
          <video src={src} controls playsInline preload="metadata" aria-label={title} onError={() => setMissing(true)} className="mt-3 max-h-[50vh] max-w-full rounded-md border border-line bg-sunken" />
          <p className="mt-2 text-sm">
            <a href={src} download className="text-brand underline">
              Download the MP4
            </a>
          </p>
        </>
      )}
    </div>
  );
}

/** What YouTube says about the video now (read every 30 minutes); a public one shows on the channel's public page. */
const PRIVACY_TITLE: Record<string, string> = {
  public: 'Public on YouTube',
  unlisted: 'Unlisted on YouTube (not on the public page)',
  private: 'Private on YouTube: make it public in YouTube Studio to show it on the public page',
  removed: 'Removed from YouTube',
};

/** One video: what was asked, what the AI wrote, the video itself, where it is, and Retry / Cancel. */
export function VideoDetailPage() {
  const { id = '' } = useParams();
  const user = useUser();
  const navigate = useNavigate();
  const [video, setVideo] = useState<Video | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);
  const [busy, setBusy] = useState<'retry' | 'cancel' | 'delete' | null>(null);
  const inProgress = video ? IN_PROGRESS.includes(video.state) : false;
  const moving = video ? isMoving(video) : false;

  useEffect(() => {
    let cancelled = false;
    const load = () =>
      api<Video>('GET', `/videos/${id}`)
        .then((v) => {
          if (cancelled) return;
          setVideo(v);
          setError(null);
        })
        .catch((e: unknown) => !cancelled && setError(errorMessage(e)));
    void load();
    const timer = moving ? window.setInterval(() => void load(), REFRESH_MS) : undefined;
    return () => {
      cancelled = true;
      window.clearInterval(timer);
    };
  }, [id, moving]);

  const act = async (action: 'retry' | 'cancel') => {
    if (action === 'cancel' && !window.confirm('Cancel this video?')) return;
    setBusy(action);
    setActionError(null);
    try {
      setVideo(await api<Video>('POST', `/videos/${id}/${action}`));
    } catch (err) {
      setActionError(errorMessage(err));
    } finally {
      setBusy(null);
    }
  };

  const remove = async () => {
    if (!video) return;
    const onYoutube = video.youtubeVideoId ? ' It stays on YouTube: delete it there in YouTube Studio.' : '';
    if (!window.confirm(`Delete this video from Tríade?${onYoutube}`)) return;
    setBusy('delete');
    setActionError(null);
    try {
      await api('DELETE', `/videos/${encodeURIComponent(id)}`);
      navigate(`/channels/${video.nicheId}`);
    } catch (err) {
      setActionError(errorMessage(err));
      setBusy(null);
    }
  };

  if (error && !video) return <Notice tone="danger">{error}</Notice>;
  if (!video) return <Spinner label="Loading video…" />;

  const canRetry = video.state === 'FAILED';
  const canCancel = video.state === 'QUEUED' || video.state === 'RENDERED' || video.state === 'FAILED';

  return (
    <div className="flex flex-col gap-6">
      <div>
        <Crumbs items={[{ to: '/themes', label: 'Themes' }, { to: `/channels/${video.nicheId}`, label: video.nicheName }, { label: video.title ?? video.theme }]} />
      <PageHeader
        title={video.title ?? video.theme}
        description={`${video.language} · content v${video.northVersion}`}
        actions={
          <>
            {canRetry && (
              <Button variant="primary" busy={busy === 'retry'} disabled={busy !== null} onClick={() => void act('retry')}>
                Retry
              </Button>
            )}
            {canCancel && (
              <Button variant="danger" busy={busy === 'cancel'} disabled={busy !== null} onClick={() => void act('cancel')}>
                Cancel video
              </Button>
            )}
            {user.isAdmin && !inProgress && (
              <Button variant="danger" busy={busy === 'delete'} disabled={busy !== null} onClick={() => void remove()}>
                Delete video
              </Button>
            )}
          </>
        }
      />
      </div>
      {actionError && <Notice tone="danger">{actionError}</Notice>}
      <Card>
        <div className="flex flex-wrap items-center gap-3">
          <StateBadge state={video.state} waiting={video.waitingForYoutube} />
          {moving && <span className="text-sm text-muted">Refreshing every few seconds…</span>}
        </div>
        {video.waitingForYoutube && (
          <div className="mt-4">
            <Notice tone="info">
              This video is ready. It is posted automatically (private) once YouTube is connected, in the{' '}
              <Link to={`/channels/${video.nicheId}/settings`} className="font-medium underline">
                settings of the channel
              </Link>
              .
            </Notice>
          </div>
        )}
        {video.state === 'FAILED' && (
          <div className="mt-4">
            <Notice tone="danger" title={`Failed at the ${STEP_LABELS[video.failedStep ?? ''] ?? 'unknown'} step`}>
              {failureText(video.failureReason)}
            </Notice>
          </div>
        )}
        {video.youtubeVideoId && (
          <div className="mt-4">
            <Notice tone="ok" title={PRIVACY_TITLE[video.youtubePrivacy ?? ''] ?? 'Uploaded to YouTube as private'}>
              <a href={`https://www.youtube.com/watch?v=${encodeURIComponent(video.youtubeVideoId)}`} target="_blank" rel="noreferrer" className="font-medium underline">
                Open on YouTube
              </a>{' '}
              ·{' '}
              <a href={`https://studio.youtube.com/video/${encodeURIComponent(video.youtubeVideoId)}/edit`} target="_blank" rel="noreferrer" className="font-medium underline">
                Edit in YouTube Studio
              </a>
              {video.uploadedAt && <span> · {formatDateTime(video.uploadedAt)}</span>}
            </Notice>
          </div>
        )}
        {video.hasFile && <Player id={video.id} title={video.title ?? video.theme} />}
        <dl className="mt-6 grid gap-4">
          <Field label="Topic">{video.theme}</Field>
          {video.source && (
            <Field label="Modelled on">
              <SourceLine source={video.source} />
            </Field>
          )}
          {video.howItShouldBe && <Field label="How it should be">{<span className="whitespace-pre-wrap">{video.howItShouldBe}</span>}</Field>}
          <Field label="Title">{video.title ?? <span className="text-muted">Not written yet</span>}</Field>
          {video.description && <Field label="Description">{<span className="whitespace-pre-wrap">{video.description}</span>}</Field>}
          <Field label="Search terms">
            {video.searchTerms.length ? (
              <span className="flex flex-wrap gap-1">
                {video.searchTerms.map((t) => (
                  <Badge key={t}>{t}</Badge>
                ))}
              </span>
            ) : (
              <span className="text-muted">None yet</span>
            )}
          </Field>
          {video.tags.length > 0 && <Field label="Tags">{video.tags.join(', ')}</Field>}
          <Field label="Created">{formatDateTime(video.createdAt)}</Field>
        </dl>
      </Card>
      <Card>
        <h2 className="text-lg font-semibold">Script</h2>
        {video.script ? <p className="mt-3 whitespace-pre-wrap text-sm leading-relaxed">{video.script}</p> : <p className="mt-2 text-sm text-muted">Not written yet.</p>}
      </Card>
      {video.jobs && video.jobs.length > 0 && (
        <Card>
          <h2 className="text-lg font-semibold">Steps</h2>
          <ul className="mt-3">
            {video.jobs.map((j, i) => (
              <li key={`${j.step}-${i}`} className="flex flex-col gap-1 border-b border-line py-2 last:border-b-0 sm:flex-row sm:items-center sm:gap-4">
                <span className="w-20 font-medium">{STEP_LABELS[j.step]}</span>
                <Badge tone={j.status === 'DONE' ? 'ok' : j.status === 'DEAD' ? 'danger' : j.status === 'RUNNING' ? 'info' : 'neutral'}>{j.status.toLowerCase()}</Badge>
                <span className="text-sm text-muted">
                  {j.attempts} attempt{j.attempts === 1 ? '' : 's'}
                  {j.status === 'PENDING' && (video.waitingForYoutube && j.step === 'UPLOAD' ? ' · waits for YouTube' : ` · next run ${formatDateTime(j.runAfter)}`)}
                </span>
                {j.lastError && <span className="min-w-0 break-words text-sm text-muted sm:flex-1">{j.lastError}</span>}
              </li>
            ))}
          </ul>
        </Card>
      )}
    </div>
  );
}
