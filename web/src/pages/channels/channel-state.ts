import type { TokenState } from '../../lib/types.ts';

type Connection = { active: boolean; connected: boolean; tokenState: TokenState | null };

/** Google refused the connection or it ran out: nothing uploads until someone reconnects. A disconnect on purpose is not a failure. */
export const connectionFailed = (c: Connection) => c.active && c.connected && (c.tokenState === 'expired' || c.tokenState === 'error');

/** How the YouTube connection of a channel is, in two words. */
export function channelState(c: Connection): { tone: 'ok' | 'warn' | 'danger'; label: string } {
  if (!c.active) return { tone: 'danger', label: 'Disconnected' };
  if (!c.connected) return { tone: 'warn', label: 'Connect YouTube' };
  if (connectionFailed(c)) return { tone: 'danger', label: 'Connection failed' };
  return c.tokenState === 'connected' ? { tone: 'ok', label: 'Connected' } : { tone: 'warn', label: 'Reconnect' };
}
