import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { Button, Notice, Spinner } from '../../components/ui.tsx';
import { api, errorMessage } from '../../lib/api.ts';
import type { ReferenceVideoPage } from '../../lib/types.ts';
import { OutlierList } from '../discovery/OutlierList.tsx';

const PAGE_SIZE = 10;

/** A pop-up over the page with the channel's reference videos, to watch on YouTube. Mounted only while open. */
export function ReferenceDialog({ channelId, onClose }: { channelId: string; onClose: () => void }) {
  const ref = useRef<HTMLDialogElement>(null);
  const [page, setPage] = useState(1);
  const [videos, setVideos] = useState<ReferenceVideoPage | null>(null);
  const [error, setError] = useState<string | null>(null);

  // A layout effect: it closes the dialog while it is still on the page, so the focus goes back to what opened it.
  useLayoutEffect(() => {
    const dialog = ref.current!;
    // showModal keeps the focus inside and closes on Escape; where it is missing (tests), the dialog is just shown.
    if (typeof dialog.showModal === 'function') dialog.showModal();
    else dialog.setAttribute('open', '');
    return () => dialog.close?.();
  }, []);

  useEffect(() => {
    let stale = false;
    api<ReferenceVideoPage>('GET', `/channels/${channelId}/reference-videos?page=${page}&pageSize=${PAGE_SIZE}`)
      .then((d) => {
        if (stale) return;
        setError(null);
        setVideos(d);
        ref.current?.scrollTo?.(0, 0);
      })
      .catch((err: unknown) => {
        if (!stale) setError(errorMessage(err));
      });
    return () => {
      stale = true;
    };
  }, [channelId, page]);

  const pages = videos ? Math.max(1, Math.ceil(videos.total / videos.pageSize)) : 1;
  const loading = !error && videos?.page !== page;

  return (
    <dialog
      ref={ref}
      aria-labelledby="reference-dialog-title"
      onCancel={(e) => {
        e.preventDefault();
        onClose();
      }}
      className="m-auto max-h-[85vh] w-[min(46rem,calc(100vw-2rem))] overflow-y-auto rounded-lg border border-line bg-surface p-0 text-ink backdrop:bg-black/60"
    >
      <div className="flex flex-col gap-4 p-4 sm:p-6">
        <div className="flex items-start justify-between gap-4">
          <div>
            <h2 id="reference-dialog-title" className="text-lg font-semibold">
              Watch reference videos
            </h2>
            <p className="text-sm text-muted">Best first: ×10 means ten times the views its channel usually gets. A title opens the video on YouTube.</p>
          </div>
          <Button onClick={onClose}>Close</Button>
        </div>
        {error && <Notice tone="danger">{error}</Notice>}
        {loading && <Spinner label="Loading…" />}
        {videos && <OutlierList videos={videos.items} />}
        {videos && pages > 1 && (
          <nav aria-label="Pages" className="flex items-center justify-between gap-3 text-sm">
            <Button disabled={loading || page <= 1} onClick={() => setPage(page - 1)}>
              Previous
            </Button>
            <span className="text-muted">
              Page {videos.page} of {pages}
            </span>
            <Button disabled={loading || page >= pages} onClick={() => setPage(page + 1)}>
              Next
            </Button>
          </nav>
        )}
      </div>
    </dialog>
  );
}
