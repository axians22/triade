import { type FormEvent, useState } from 'react';
import { LanguageSelect } from '../../components/LanguageSelect.tsx';
import { Badge, Button, formatDateTime, Notice, TextField } from '../../components/ui.tsx';
import { api, ApiError, errorMessage, fieldErrors } from '../../lib/api.ts';
import { browser } from '../../lib/browser.ts';
import { ChannelIdentity } from './ChannelIdentity.tsx';
import { LANGUAGE_ERROR, LANGUAGE_MISSING, LANGUAGE_TAG, LANGUAGES } from '../../lib/languages.ts';
import type { Channel, TokenState } from '../../lib/types.ts';

const DAY_MS = 86_400_000;

/** Why Google's round trip failed (?result=error&reason=..., api ChannelsService.completeConnection). */
export const CONNECT_FAILURES: Record<string, string> = {
  invalid_state: 'The connection link expired or was changed. Start again with “Connect channel”.',
  session_mismatch: 'Finish the connection in the same browser, signed in as the admin who started it. Start again with “Connect channel”.',
  denied: 'The Google consent was cancelled or denied.',
  google_error: 'Google refused the connection. Try again in a moment.',
  no_refresh_token: 'Google did not send a refresh token. Remove Tríade’s access in your Google account permissions, then connect again.',
  no_channel: 'That Google account has no YouTube channel.',
  channel_exists: 'This channel already has a connected YouTube account.',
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

/**
 * Starts Google's consent for the YouTube account of a channel. `fixed` is the language of a channel started without an
 * account (ADR 0027): its page and videos are already in it.
 */
export function ConnectForm({ nicheId, fixed }: { nicheId: string; fixed?: string }) {
  const [typed, setLanguage] = useState('');
  const language = fixed ?? typed;
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    const found: Record<string, string> = {};
    if (!LANGUAGE_TAG.test(language.trim())) found.language = LANGUAGE_ERROR;
    setErrors(found);
    setError(null);
    if (Object.keys(found).length) return;
    setBusy(true);
    try {
      const { url } = await api<{ url: string }>('POST', '/channels/connect', { nicheId, language: language.trim() });
      browser.assign(url);
    } catch (err) {
      setErrors(fieldErrors(err));
      setError(errorMessage(err));
      setBusy(false);
    }
  };

  return (
    <form onSubmit={submit} noValidate className="grid gap-4 sm:grid-cols-[1fr_auto] sm:items-start">
      {fixed ? (
        <p className="text-sm sm:self-center">
          Language: <strong>{fixed}</strong>. What this channel already has was made in it.
        </p>
      ) : (
        <div>
          <TextField label="Language" name="language" list="channel-languages" value={language} onChange={(e) => setLanguage(e.target.value)} error={errors.language} hint="The language of the channel’s videos." maxLength={12} />
          <datalist id="channel-languages">
            {LANGUAGES.map((l) => (
              <option key={l} value={l}>
                {l}
              </option>
            ))}
          </datalist>
        </div>
      )}
      <div className="sm:pt-6">
        <Button type="submit" variant="primary" busy={busy}>
          Connect channel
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

type RowProps = { channel: Channel; admin: boolean; onChanged: () => void };

/** The language of a channel without an account; the API refuses once there is a video or an e-book. */
function LanguageForm({ channel, onChanged }: Omit<RowProps, 'admin'>) {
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
      setError(err instanceof ApiError && err.code === 'invalid_state' ? 'The language can no longer change: the channel has a video or an e-book.' : errorMessage(err));
    } finally {
      setBusy(false);
    }
  };

  return (
    <form onSubmit={submit} noValidate className="grid gap-4 sm:grid-cols-[minmax(0,20rem)_auto] sm:items-start">
      <LanguageSelect
        label="Language of the page and videos"
        name={`language-${channel.id}`}
        value={language}
        onChange={setLanguage}
        hint="It can change while there is no video and no e-book. Another language clears the voice and the identity."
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

/** A channel started without a YouTube account (ADR 0027): no token to show, but its identity and voice work. */
function UnconnectedRow({ channel, admin, onChanged }: RowProps) {
  return (
    <li className="flex flex-col gap-3 border-b border-line py-4 last:border-b-0">
      <h3 className="font-medium">Not connected to YouTube yet</h3>
      <p className="text-sm text-muted">
        {channel.language} · the page and the videos can be made now; videos are posted (private) once YouTube is connected.
      </p>
      {admin && !channel.ebook && <LanguageForm key={`language:${channel.language}`} channel={channel} onChanged={onChanged} />}
      {/* Another language clears the identity: an editor left open would have nothing to edit. */}
      <ChannelIdentity key={`identity:${channel.language}`} channel={channel} admin={admin} onChanged={onChanged} />
    </li>
  );
}

/** Where a channel publishes: its YouTube account with the token state, or none yet; and its identity. */
export function ChannelRow(props: RowProps) {
  return props.channel.connected ? <AccountRow {...props} /> : <UnconnectedRow {...props} />;
}

function AccountRow({ channel, admin, onChanged }: RowProps) {
  const [busy, setBusy] = useState<'reconnect' | 'disconnect' | null>(null);
  const [error, setError] = useState<string | null>(null);
  const badge = channel.active ? STATE_BADGE[channel.tokenState ?? 'expired'] : { tone: 'danger' as const, label: 'Disconnected' };
  const expiry = expiryText(channel);
  const soon = channel.active && (channel.tokenState === 'expiring' || (channel.expiresAt !== null && daysLeft(channel.expiresAt) <= 2));

  const reconnect = async () => {
    setBusy('reconnect');
    setError(null);
    try {
      browser.assign((await api<{ url: string }>('POST', `/channels/${channel.id}/reconnect`)).url);
    } catch (err) {
      setError(errorMessage(err));
      setBusy(null);
    }
  };

  const disconnect = async () => {
    if (!window.confirm(`Disconnect “${channel.name}”? Its tokens are deleted; videos already made stay.`)) return;
    setBusy('disconnect');
    setError(null);
    try {
      await api('DELETE', `/channels/${channel.id}`);
      onChanged();
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setBusy(null);
    }
  };

  return (
    <li className="flex flex-col gap-3 border-b border-line py-4 last:border-b-0">
      <div className="flex flex-wrap items-center gap-2">
        <h3 className="font-medium">{channel.title} on YouTube</h3>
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
      {channel.active && <ChannelIdentity channel={channel} admin={admin} onChanged={onChanged} />}
      {admin && (
        <div className="flex flex-wrap gap-2">
          <Button onClick={() => void reconnect()} busy={busy === 'reconnect'} disabled={busy !== null}>
            Reconnect
          </Button>
          {channel.active && (
            <Button variant="danger" onClick={() => void disconnect()} busy={busy === 'disconnect'} disabled={busy !== null}>
              Disconnect
            </Button>
          )}
        </div>
      )}
      {error && <Notice tone="danger">{error}</Notice>}
    </li>
  );
}
