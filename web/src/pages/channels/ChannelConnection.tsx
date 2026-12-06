import { type FormEvent, useState } from 'react';
import { LanguageSelect } from '../../components/LanguageSelect.tsx';
import { Badge, Button, Card, formatDateTime, Notice } from '../../components/ui.tsx';
import { api, ApiError, errorMessage } from '../../lib/api.ts';
import { browser } from '../../lib/browser.ts';
import { ChannelIdentity } from './ChannelIdentity.tsx';
import { handleOf } from '../../lib/handle.ts';
import { LANGUAGE_MISSING } from '../../lib/languages.ts';
import type { Channel, TokenState } from '../../lib/types.ts';

const DAY_MS = 86_400_000;

/** Why Google's round trip failed (?result=error&reason=..., api ChannelsService.completeConnection). */
export const CONNECT_FAILURES: Record<string, string> = {
  invalid_state: 'The connection link expired or was changed. Start again with “Connect channel”.',
  other_browser: 'Finish the connection in the same browser that started it. Start again with “Connect channel”.',
  denied: 'The Google consent was cancelled or denied.',
  google_error: 'Google refused the connection. Try again in a moment.',
  no_refresh_token: 'Google did not send a refresh token. Remove Tríade’s access in your Google account permissions, then connect again.',
  no_channel: 'That Google account has no YouTube channel.',
  channel_taken: 'That YouTube channel is already connected to another channel.',
  channel_mismatch: 'You reconnected a different YouTube channel. Sign in to Google with the channel’s own account.',
  not_found: 'The channel to connect no longer exists.',
};

const STATE_BADGE: Record<TokenState, { tone: 'ok' | 'warn' | 'danger'; label: string }> = {
  connected: { tone: 'ok', label: 'Connected' },
  expiring: { tone: 'warn', label: 'Expiring soon' },
  expired: { tone: 'danger', label: 'Expired' },
  error: { tone: 'danger', label: 'Error' },
};

export function daysLeft(expiresAt: string, now = Date.now()): number {
  return Math.ceil((new Date(expiresAt).getTime() - now) / DAY_MS);
}

function expiryText(c: Channel): string | null {
  if (!c.active || !c.expiresAt || c.tokenState === 'expired') return null;
  const d = daysLeft(c.expiresAt);
  if (d <= 0) return 'Expires today';
  return d === 1 ? 'Expires in 1 day' : `Expires in ${d} days`;
}

/** Starts Google's consent for the YouTube account of a channel. */
export function ConnectButton({ channelId, label = 'Connect channel', primary = true }: { channelId: string; label?: string; primary?: boolean }) {
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const connect = async () => {
    setBusy(true);
    setError(null);
    try {
      browser.assign((await api<{ url: string }>('POST', `/channels/${channelId}/connect`)).url);
    } catch (err) {
      setError(errorMessage(err));
      setBusy(false);
    }
  };

  return (
    <div className="flex flex-col items-start gap-3">
      <Button variant={primary ? 'primary' : undefined} onClick={() => void connect()} busy={busy}>
        {label}
      </Button>
      {error && <Notice tone="danger">{error}</Notice>}
    </div>
  );
}

/** How to get the YouTube account: made on YouTube, then connected here. */
export function ConnectSteps({ channel }: { channel: Channel }) {
  return (
    <div className="flex flex-col gap-3">
      <p className="text-sm text-muted">
        Create the channel on YouTube with the name <strong>{channel.name}</strong> <span className="break-all font-mono text-xs">@{handleOf(channel.name)}</span>, then sign in to Google with the account that owns it. You can leave this for later.
      </p>
      <ConnectButton channelId={channel.id} />
    </div>
  );
}

type RowProps = { channel: Channel; onChanged: () => void };

/** The language of a channel without an account; the API refuses once there is a video. */
function LanguageForm({ channel, onChanged }: RowProps) {
  const [language, setLanguage] = useState(channel.language);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    if (!language) return setError(LANGUAGE_MISSING);
    setBusy(true);
    setError(null);
    try {
      await api('PATCH', `/channels/${channel.id}`, { language });
      onChanged();
    } catch (err) {
      setError(err instanceof ApiError && err.code === 'invalid_state' ? 'The language can no longer change: the channel has a video.' : errorMessage(err));
    } finally {
      setBusy(false);
    }
  };

  return (
    <form onSubmit={submit} noValidate className="grid gap-4 sm:grid-cols-[minmax(0,20rem)_auto] sm:items-start">
      <LanguageSelect
        label="Language of the videos"
        name={`language-${channel.id}`}
        value={language}
        onChange={setLanguage}
        hint="It can change while there is no video. Another language clears the voice and the identity."
      />
      <div className="sm:pt-6">
        <Button type="submit" busy={busy} disabled={language === channel.language}>
          Change language
        </Button>
      </div>
      {error && (
        <div className="sm:col-span-2">
          <Notice tone="danger">{error}</Notice>
        </div>
      )}
    </form>
  );
}

/** A channel without a YouTube account: its language can still change, and its identity and voice work. */
function Unconnected({ channel, onChanged }: RowProps) {
  return (
    <div className="flex flex-col gap-3">
      <h3 className="font-medium">Not connected to YouTube yet</h3>
      <p className="text-sm text-muted">{channel.language} · videos can be made now; they are posted (private) once YouTube is connected.</p>
      <ConnectSteps channel={channel} />
      <LanguageForm key={`language:${channel.language}`} channel={channel} onChanged={onChanged} />
      {/* Another language clears the identity: an editor left open would have nothing to edit. */}
      <ChannelIdentity key={`identity:${channel.language}`} channel={channel} onChanged={onChanged} />
    </div>
  );
}

function Account({ channel, onChanged }: RowProps) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const badge = channel.active ? STATE_BADGE[channel.tokenState ?? 'expired'] : { tone: 'danger' as const, label: 'Disconnected' };
  const expiry = expiryText(channel);
  const soon = channel.active && (channel.tokenState === 'expiring' || (channel.expiresAt !== null && daysLeft(channel.expiresAt) <= 2));

  const disconnect = async () => {
    if (!window.confirm(`Disconnect “${channel.name}” from YouTube? Its tokens are deleted; videos already made stay.`)) return;
    setBusy(true);
    setError(null);
    try {
      await api('DELETE', `/channels/${channel.id}/youtube`);
      onChanged();
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="flex flex-col gap-3">
      <div className="flex flex-wrap items-center gap-2">
        <h3 className="font-medium">{channel.youtubeTitle} on YouTube</h3>
        <Badge tone={badge.tone}>{badge.label}</Badge>
        {expiry && <span className={`text-sm ${soon ? 'font-medium text-warn' : 'text-muted'}`}>{expiry}</span>}
      </div>
      <p className="text-sm text-muted">
        {channel.language} · connected {formatDateTime(channel.connectedAt)}
        {channel.dailyUploadCap !== null && ` · ${channel.dailyUploadCap} uploads a day`}
      </p>
      {soon && <Notice tone="warn">The YouTube token expires soon (Google’s Testing mode allows 7 days). Reconnect to keep uploading.</Notice>}
      {channel.active && channel.tokenState === 'expired' && <Notice tone="danger">The YouTube token expired. Reconnect the channel to upload again.</Notice>}
      {channel.lastError && channel.tokenState === 'error' && <Notice tone="danger">Google refused the token: {channel.lastError}</Notice>}
      <ChannelIdentity channel={channel} onChanged={onChanged} />
      <div className="flex flex-wrap items-start gap-2">
        <ConnectButton channelId={channel.id} label="Reconnect" primary={false} />
        {channel.active && (
          <Button variant="danger" onClick={() => void disconnect()} busy={busy}>
            Disconnect
          </Button>
        )}
      </div>
      {error && <Notice tone="danger">{error}</Notice>}
    </div>
  );
}

/** Where a channel publishes: its YouTube account with the token state, or none yet; and its identity. */
export function ChannelConnection(props: RowProps) {
  return (
    <Card>
      <h2 className="mb-3 text-lg font-semibold">YouTube</h2>
      {props.channel.connected ? <Account {...props} /> : <Unconnected {...props} />}
    </Card>
  );
}
