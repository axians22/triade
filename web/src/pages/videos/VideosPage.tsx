import { useEffect, useState } from 'react';
import { Link } from 'react-router';
import { Button, buttonClass, Card, formatDateTime, Notice, PageHeader, Spinner } from '../../components/ui.tsx';
import { api, errorMessage } from '../../lib/api.ts';
import type { VideoPage } from '../../lib/types.ts';
import { AutomationCard } from './AutomationCard.tsx';
import { failureText, IN_PROGRESS, REFRESH_MS, StateBadge } from './video-display.tsx';

const PAGE_SIZE = 20;

/** Every video, newest first. Refreshes by itself while any video on the page is still being made. */
export function VideosPage() {
  // A new object reads the list again, even for the same page (the Automation card created a video).
  const [query, setQuery] = useState({ page: 1 });
  const page = query.page;
  const setPage = (next: (p: number) => number) => setQuery((q) => ({ page: next(q.page) }));
  const [data, setData] = useState<VideoPage | null>(null);
  const [error, setError] = useState<string | null>(null);
  const busy = data?.items.some((v) => IN_PROGRESS.includes(v.state)) ?? false;

  useEffect(() => {
    let cancelled = false;
    const load = () =>
      api<VideoPage>('GET', `/videos?page=${query.page}&pageSize=${PAGE_SIZE}`)
        .then((d) => {
          if (cancelled) return;
          setData(d);
          setError(null);
        })
        .catch((e: unknown) => !cancelled && setError(errorMessage(e)));
    void load();
    const timer = busy ? window.setInterval(() => void load(), REFRESH_MS) : undefined;
    return () => {
      cancelled = true;
      window.clearInterval(timer);
    };
  }, [query, busy]);

  const pages = data ? Math.max(1, Math.ceil(data.total / data.pageSize)) : 1;

  return (
    <div>
      <PageHeader
        title="Videos"
        description={busy ? 'Videos in progress: this list refreshes every few seconds.' : 'Every video, newest first.'}
        actions={
          <Link to="/videos/new" className={buttonClass('primary')}>
            New video
          </Link>
        }
      />
      <AutomationCard onVideoCreated={() => setQuery((q) => ({ ...q }))} />
      <Card>
        {error && <Notice tone="danger">{error}</Notice>}
        {!data && !error && <Spinner label="Loading videos…" />}
        {data?.items.length === 0 && (
          <p className="text-sm text-muted">
            No videos yet.{' '}
            <Link to="/videos/new" className="text-brand underline">
              Create the first one
            </Link>
            .
          </p>
        )}
        {data && data.items.length > 0 && (
          <ul>
            {data.items.map((v) => (
              <li key={v.id} className="flex flex-col gap-1 border-b border-line py-3 last:border-b-0 sm:flex-row sm:items-center sm:gap-4">
                <div className="min-w-0 flex-1">
                  <Link to={`/videos/${v.id}`} className="font-medium text-brand underline-offset-2 hover:underline">
                    {v.title ?? v.theme}
                  </Link>
                  <p className="truncate text-sm text-muted">
                    {v.channelTitle} · {v.language} · {formatDateTime(v.createdAt)}
                  </p>
                  {v.state === 'FAILED' && <p className="text-sm text-danger">{failureText(v.failureReason)}</p>}
                </div>
                <StateBadge state={v.state} />
              </li>
            ))}
          </ul>
        )}
        {data && pages > 1 && (
          <nav aria-label="Pages" className="mt-4 flex items-center justify-between gap-2">
            <Button disabled={page <= 1} onClick={() => setPage((p) => p - 1)}>
              Previous
            </Button>
            <span className="text-sm text-muted">
              Page {page} of {pages}
            </span>
            <Button disabled={page >= pages} onClick={() => setPage((p) => p + 1)}>
              Next
            </Button>
          </nav>
        )}
      </Card>
    </div>
  );
}
