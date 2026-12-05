import { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router';
import { useUser } from '../../auth/AuthContext.tsx';
import { Badge, Button, Card, formatDateTime, Notice } from '../../components/ui.tsx';
import { api, errorMessage } from '../../lib/api.ts';
import type { Automation, AutomationChannel, VideoIdea, VideoSource } from '../../lib/types.ts';

const MODE_TEXT: Record<Automation['mode'], string> = {
  auto: 'Automatic: each channel gets a new video by itself, modelled on an outlier video of its references.',
  suggest: 'Suggest: each channel gets a topic modelled on an outlier video of its references; it becomes a video when you approve it.',
  direct: 'Direct: videos are made only when someone types a topic in New video.',
};

export const BLOCKED: Record<NonNullable<AutomationChannel['reason']>, string> = {
  off: 'Automation is off (Direct mode).',
  unconnected: 'Automatic videos start once YouTube is connected. Until then, videos are made when you ask for one.',
  token: 'The YouTube token expired or was refused: reconnect the channel.',
  no_north: 'The channel has no content yet.',
  pending: 'A topic is waiting for your approval.',
  no_outliers: 'No unused reference (outlier) videos left: open the channel settings and use Find reference videos, or wait for the next Discovery run.',
  busy: 'A video is being made; the next topic comes after it.',
};

export function channelText(c: AutomationChannel): string {
  if (c.state === 'due') return 'The next topic is written within 10 minutes.';
  if (c.state === 'waiting') return `Next video on ${formatDateTime(c.nextAt)}.`;
  return BLOCKED[c.reason ?? 'off'];
}

export function SourceLine({ source }: { source: VideoSource }) {
  return (
    <>
      <a href={source.url} target="_blank" rel="noreferrer" className="text-brand underline">
        {source.title}
      </a>{' '}
      · {source.channelTitle} · {Math.round(source.views).toLocaleString('en')} views · {source.ratio.toFixed(1)}× its channel median
    </>
  );
}

export function IdeaRow({ idea, onDecided }: { idea: VideoIdea; onDecided: (accepted: boolean) => void }) {
  const [busy, setBusy] = useState<'accept' | 'dismiss' | null>(null);
  const [error, setError] = useState<string | null>(null);

  const decide = async (action: 'accept' | 'dismiss') => {
    setBusy(action);
    setError(null);
    try {
      await api('POST', `/automation/ideas/${idea.id}/${action}`);
      onDecided(action === 'accept');
    } catch (err) {
      setError(errorMessage(err));
      setBusy(null);
    }
  };

  return (
    <li className="flex flex-col gap-2 border-t border-line py-3">
      <p className="font-medium">{idea.theme}</p>
      {idea.howItShouldBe && <p className="whitespace-pre-wrap text-sm">{idea.howItShouldBe}</p>}
      <p className="text-sm text-muted">
        {idea.channelTitle}
        {idea.source && (
          <>
            {' '}
            · modelled on <SourceLine source={idea.source} />
          </>
        )}
      </p>
      <div className="flex flex-wrap gap-2">
        <Button variant="primary" onClick={() => void decide('accept')} busy={busy === 'accept'} disabled={busy !== null} aria-label={`Make the video: ${idea.theme}`}>
          Make this video
        </Button>
        <Button onClick={() => void decide('dismiss')} busy={busy === 'dismiss'} disabled={busy !== null} aria-label={`Dismiss: ${idea.theme}`}>
          Dismiss
        </Button>
      </div>
      {error && <Notice tone="danger">{error}</Notice>}
    </li>
  );
}

/** What the automation will do for each channel, and the themes waiting for approval (Suggest mode). */
export function AutomationCard({ onVideoCreated }: { onVideoCreated: () => void }) {
  const user = useUser();
  const [data, setData] = useState<Automation | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [running, setRunning] = useState(false);

  const load = useCallback(() => {
    api<Automation>('GET', '/automation')
      .then((d) => {
        setData(d);
        setError(null);
      })
      .catch((e: unknown) => setError(errorMessage(e)));
  }, []);

  useEffect(load, [load]);

  const run = async () => {
    setRunning(true);
    setError(null);
    try {
      setData(await api<Automation>('POST', '/automation/run'));
      onVideoCreated();
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setRunning(false);
    }
  };

  if (!data && !error) return null;
  return (
    <Card className="mb-6">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h2 className="text-lg font-semibold">Automation</h2>
          {data && (
            <p className="mt-1 text-sm text-muted">
              {MODE_TEXT[data.mode]}
              {user.isAdmin && (
                <>
                  {' '}
                  <Link to="/settings?tab=automation" className="text-brand underline">
                    Change in Settings
                  </Link>
                  .
                </>
              )}
            </p>
          )}
        </div>
        {user.isAdmin && data && data.mode !== 'direct' && (
          <Button onClick={() => void run()} busy={running}>
            Check now
          </Button>
        )}
      </div>
      {error && <Notice tone="danger">{error}</Notice>}
      {data && data.mode !== 'direct' && (
        <>
          {data.channels.length === 0 && <p className="mt-3 text-sm text-muted">No channel is set up for videos yet.</p>}
          <ul className="mt-3 flex flex-col gap-2">
            {data.channels.map((c) => (
              <li key={c.channelId} className="text-sm">
                <span className="font-medium">{c.channelTitle}</span> <Badge tone={c.state === 'blocked' && c.reason !== 'busy' && c.reason !== 'pending' ? 'warn' : 'ok'}>{c.outliersLeft === 1 ? '1 outlier left' : `${c.outliersLeft} outliers left`}</Badge>{' '}
                <span className="text-muted">{channelText(c)}</span>
              </li>
            ))}
          </ul>
          {data.ideas.length > 0 && (
            <section aria-label="Topics waiting for approval" className="mt-4">
              <h3 className="text-sm font-semibold uppercase tracking-wide text-muted">Topics waiting for approval</h3>
              <ul className="mt-2">
                {data.ideas.map((i) => (
                  <IdeaRow
                    key={i.id}
                    idea={i}
                    onDecided={(accepted) => {
                      load();
                      if (accepted) onVideoCreated();
                    }}
                  />
                ))}
              </ul>
            </section>
          )}
        </>
      )}
    </Card>
  );
}
