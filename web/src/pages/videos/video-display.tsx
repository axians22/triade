import { Badge } from '../../components/ui.tsx';
import type { VideoState } from '../../lib/types.ts';

const STATES: Record<VideoState, { label: string; tone: 'neutral' | 'ok' | 'warn' | 'danger' | 'info' }> = {
  QUEUED: { label: 'Queued', tone: 'neutral' },
  SCRIPTING: { label: 'Writing script', tone: 'info' },
  SCRIPTED: { label: 'Script ready', tone: 'info' },
  RENDERING: { label: 'Rendering', tone: 'info' },
  RENDERED: { label: 'Rendered', tone: 'info' },
  UPLOADING: { label: 'Uploading', tone: 'info' },
  UPLOADED: { label: 'Uploaded (private)', tone: 'ok' },
  FAILED: { label: 'Failed', tone: 'danger' },
  CANCELLED: { label: 'Cancelled', tone: 'warn' },
};

/** States the worker still moves on its own: the pages refresh while any video is in one. */
export const IN_PROGRESS: readonly VideoState[] = ['QUEUED', 'SCRIPTING', 'SCRIPTED', 'RENDERING', 'RENDERED', 'UPLOADING'];

export const REFRESH_MS = 5000;

/** Still moved on by the worker: a video waiting for a YouTube account (ADR 0027) is not. */
export const isMoving = (video: { state: VideoState; waitingForYoutube: boolean }) => IN_PROGRESS.includes(video.state) && !video.waitingForYoutube;

export function StateBadge({ state, waiting = false }: { state: VideoState; waiting?: boolean }) {
  const s = waiting ? { label: 'Waiting for YouTube', tone: 'warn' as const } : STATES[state];
  return <Badge tone={s.tone}>{s.label}</Badge>;
}

/** Where an uploaded video is on YouTube, as last read (every 30 minutes). */
export function PrivacyBadge({ privacy }: { privacy: string | null }) {
  if (privacy === 'public') return <Badge tone="ok">Live</Badge>;
  if (privacy === 'unlisted') return <Badge>Unlisted</Badge>;
  if (privacy === 'removed') return <Badge tone="danger">Removed from YouTube</Badge>;
  return <Badge tone="warn">Private: watch and publish</Badge>;
}

/** The badge of a video in a list: its place on YouTube once uploaded, its state until then. */
export function VideoBadge({ video }: { video: { state: VideoState; youtubePrivacy: string | null; waitingForYoutube: boolean } }) {
  return video.state === 'UPLOADED' ? <PrivacyBadge privacy={video.youtubePrivacy} /> : <StateBadge state={video.state} waiting={video.waitingForYoutube} />;
}

/** Why a video failed (api: PermanentStepError / RetryableStepError reasons). */
export const FAILURE_REASONS: Record<string, string> = {
  script_invalid: 'The AI did not write a usable script. Retry, or change the topic.',
  script_failed: 'The script step failed.',
  ai_key_missing: 'No AI provider has a key. An admin must add one in Settings › API keys.',
  ai_key_invalid: 'The AI providers rejected their keys. Check them in Settings › API keys.',
  ai_unavailable: 'The AI providers did not answer. Retry later.',
  factory_not_configured: 'The video factory is not configured (FACTORY_URL and FACTORY_API_KEY on the API).',
  factory_unauthorized: 'The video factory refused the API key (FACTORY_API_KEY differs between the API and the factory).',
  factory_unavailable: 'The video factory did not answer. Check that the factory container is running.',
  render_failed: 'The video factory failed to render the video.',
  render_timeout: 'Rendering took too long.',
  render_rejected: 'The video factory rejected the request.',
  render_invalid: 'The rendered file is missing, empty or too large.',
  stock_key_missing: 'No Pexels key. An admin must add it in Settings › API keys.',
  token_expired: 'The channel’s YouTube token expired. Reconnect the channel, then retry.',
  token_error: 'Google refused the channel’s token. Reconnect the channel, then retry.',
  upload_failed: 'The upload to YouTube failed.',
  upload_forbidden: 'YouTube refused the upload (permissions or channel restrictions).',
  upload_rejected: 'YouTube rejected the video.',
  channel_inactive: 'The channel is disconnected. Reconnect it, then retry.',
};

export function failureText(reason: string | null): string {
  if (!reason) return 'Unknown reason.';
  return FAILURE_REASONS[reason] ?? reason;
}

export const STEP_LABELS: Record<string, string> = { SCRIPT: 'Script', RENDER: 'Render', UPLOAD: 'Upload' };
