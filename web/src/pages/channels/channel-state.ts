import type { TokenState } from '../../lib/types.ts';

/** How the YouTube connection of a channel is, in two words. */
export function channelState(youtube: { active: boolean; tokenState: TokenState } | null): { tone: 'ok' | 'warn' | 'danger'; label: string } {
  if (!youtube) return { tone: 'warn', label: 'Connect YouTube' };
  if (!youtube.active) return { tone: 'danger', label: 'Disconnected' };
  return youtube.tokenState === 'connected' ? { tone: 'ok', label: 'Connected' } : { tone: 'warn', label: 'Reconnect' };
}
