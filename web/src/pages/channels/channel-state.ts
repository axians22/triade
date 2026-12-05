import type { TokenState } from '../../lib/types.ts';

type Connection = { active: boolean; connected: boolean; tokenState: TokenState | null } | null;

/** Google refused the connection or it ran out: nothing uploads until someone reconnects. A disconnect on purpose is not a failure. */
export const connectionFailed = (youtube: Connection) => Boolean(youtube?.active && youtube.connected && (youtube.tokenState === 'expired' || youtube.tokenState === 'error'));

/** How the YouTube connection of a channel is, in two words. */
export function channelState(youtube: Connection): { tone: 'ok' | 'warn' | 'danger'; label: string } {
  if (!youtube || (youtube.active && !youtube.connected)) return { tone: 'warn', label: 'Connect YouTube' };
  if (!youtube.active) return { tone: 'danger', label: 'Disconnected' };
  if (connectionFailed(youtube)) return { tone: 'danger', label: 'Connection failed' };
  return youtube.tokenState === 'connected' ? { tone: 'ok', label: 'Connected' } : { tone: 'warn', label: 'Reconnect' };
}
