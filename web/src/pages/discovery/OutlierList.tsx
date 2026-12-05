const compact = (n: number) => new Intl.NumberFormat('en', { notation: 'compact', maximumFractionDigits: 1 }).format(n);
const duration = (s: number) => (s >= 3600 ? `${Math.floor(s / 3600)}:${String(Math.floor((s % 3600) / 60)).padStart(2, '0')}:${String(s % 60).padStart(2, '0')}` : `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`);

export interface OutlierItem {
  videoId: string;
  title: string;
  url: string;
  thumbnail: string | null;
  views: number;
  ratio: number;
  durationSeconds: number;
  channelTitle: string;
  channelUrl?: string;
}

/** Outlier videos with their numbers; the title opens the video on YouTube. */
export function OutlierList({ videos, className = '' }: { videos: OutlierItem[]; className?: string }) {
  return (
    <ul className={`flex flex-col gap-3 ${className}`}>
      {videos.map((v) => (
        <li key={v.videoId} className="flex gap-3">
          {v.thumbnail ? (
            <img src={v.thumbnail} alt="" loading="lazy" referrerPolicy="no-referrer" className="h-[4.5rem] w-32 shrink-0 rounded object-cover" />
          ) : (
            <div className="h-[4.5rem] w-32 shrink-0 rounded bg-sunken" />
          )}
          <div className="min-w-0 flex-1">
            <a href={v.url} target="_blank" rel="noopener noreferrer" className="line-clamp-2 font-medium break-words text-info hover:underline">
              {v.title}
            </a>
            <p className="text-xs text-muted">
              {compact(v.views)} views · <span className="font-semibold text-ink">×{v.ratio.toFixed(1)}</span> · {duration(v.durationSeconds)}
            </p>
            {v.channelUrl ? (
              <a href={v.channelUrl} target="_blank" rel="noopener noreferrer" className="block truncate text-xs text-muted hover:underline">
                {v.channelTitle}
              </a>
            ) : (
              <span className="block truncate text-xs text-muted">{v.channelTitle}</span>
            )}
          </div>
        </li>
      ))}
    </ul>
  );
}
