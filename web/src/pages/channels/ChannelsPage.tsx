import { type FormEvent, useCallback, useEffect, useState } from 'react';
import { Link, useSearchParams } from 'react-router';
import { useUser } from '../../auth/AuthContext.tsx';
import { Badge, Button, Card, formatDateTime, Notice, PageHeader, SelectField, Spinner, TextField } from '../../components/ui.tsx';
import { api, errorMessage, fieldErrors } from '../../lib/api.ts';
import { browser } from '../../lib/browser.ts';
import { ChannelPublicPage } from './ChannelPublicPage.tsx';
import { ChannelIdentity } from './ChannelIdentity.tsx';
import { ChannelProduct } from './ChannelProduct.tsx';
import type { Channel, NicheSummary, TokenState } from '../../lib/types.ts';

const DAY_MS = 86_400_000;

/** Why Google's round trip failed (?result=error&reason=..., api ChannelsService.completeConnection). */
export const CONNECT_FAILURES: Record<string, string> = {
  invalid_state: 'The connection link expired or was changed. Start again with “Connect channel”.',
  session_mismatch: 'Finish the connection in the same browser, signed in as the admin who started it. Start again with “Connect channel”.',
  denied: 'The Google consent was cancelled or denied.',
  google_error: 'Google refused the connection. Try again in a moment.',
  no_refresh_token: 'Google did not send a refresh token. Remove Tríade’s access in your Google account permissions, then connect again.',
  no_channel: 'That Google account has no YouTube channel.',
  channel_exists: 'This niche already has a connected channel in that language.',
  channel_taken: 'That YouTube channel is already connected to another niche or language.',
  channel_mismatch: 'You reconnected a different YouTube channel. Sign in to Google with the channel’s own account.',
  not_found: 'The niche or the channel to reconnect no longer exists.',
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
  if (!c.active || c.tokenState === 'expired') return null;
  const d = daysLeft(c.expiresAt);
  if (d <= 0) return 'Expires today';
  return d === 1 ? 'Expires in 1 day' : `Expires in ${d} days`;
}

/** Common YouTube audience languages, suggested in the language field (any BCP-47 tag is accepted). */
const LANGUAGES = ['en', 'es', 'pt-BR', 'pt-PT', 'fr', 'de', 'it', 'hi', 'ja', 'ko', 'id', 'ar', 'ru', 'tr', 'pl', 'nl'];

/** Starts Google's consent for a new channel. With `only`, the niche is fixed and only the language is asked. */
export function ConnectForm({ niches, only }: { niches: Pick<NicheSummary, 'id' | 'name'>[]; only?: boolean }) {
  const [nicheId, setNicheId] = useState(niches[0]?.id ?? '');
  const [language, setLanguage] = useState('');
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    const found: Record<string, string> = {};
    if (!nicheId) found.nicheId = 'Pick a niche.';
    if (!/^[A-Za-z]{2,3}(?:-[A-Za-z]{4})?(?:-(?:[A-Za-z]{2}|\d{3}))?$/.test(language.trim())) found.language = 'A language tag such as en, es or pt-BR.';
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

  if (niches.length === 0) return <p className="text-sm text-muted">Create a niche first: each channel belongs to one niche and one language.</p>;

  return (
    <form onSubmit={submit} noValidate className={`grid gap-4 sm:items-start ${only ? 'sm:grid-cols-[1fr_auto]' : 'sm:grid-cols-[1fr_1fr_auto]'}`}>
      {!only && (
        <SelectField label="Niche" name="nicheId" value={nicheId} onChange={(e) => setNicheId(e.target.value)} error={errors.nicheId}>
          {niches.map((n) => (
            <option key={n.id} value={n.id}>
              {n.name}
            </option>
          ))}
        </SelectField>
      )}
      <TextField label="Language" name="language" list="channel-languages" value={language} onChange={(e) => setLanguage(e.target.value)} error={errors.language} hint="The language of the channel’s videos." maxLength={12} />
      <datalist id="channel-languages">
        {LANGUAGES.map((l) => (
          <option key={l} value={l}>
            {l}
          </option>
        ))}
      </datalist>
      <div className="sm:pt-6">
        <Button type="submit" variant="primary" busy={busy}>
          Connect channel
        </Button>
      </div>
      {error && (
        <div className="sm:col-span-3">
          <Notice tone="danger">{error}</Notice>
        </div>
      )}
    </form>
  );
}

/** One channel with its token, identity and public page. `linked` (the default) makes the title open the channel page. */
export function ChannelRow({ channel, admin, onChanged, linked = true }: { channel: Channel; admin: boolean; onChanged: () => void; linked?: boolean }) {
  const [busy, setBusy] = useState<'reconnect' | 'disconnect' | null>(null);
  const [error, setError] = useState<string | null>(null);
  const badge = channel.active ? STATE_BADGE[channel.tokenState] : { tone: 'danger' as const, label: 'Disconnected' };
  const expiry = expiryText(channel);
  const soon = channel.active && (channel.tokenState === 'expiring' || daysLeft(channel.expiresAt) <= 2);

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
    if (!window.confirm(`Disconnect “${channel.title}”? Its tokens are deleted; videos already made stay.`)) return;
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
        <h3 className="font-medium">
          {linked ? (
            <Link to={`/channels/${channel.id}`} className="text-brand underline-offset-2 hover:underline">
              {channel.title}
            </Link>
          ) : (
            channel.title
          )}
        </h3>
        <Badge tone={badge.tone}>{badge.label}</Badge>
        {expiry && <span className={`text-sm ${soon ? 'font-medium text-warn' : 'text-muted'}`}>{expiry}</span>}
      </div>
      <p className="text-sm text-muted">
        {channel.nicheName} · {channel.language} · connected {formatDateTime(channel.connectedAt)}
        {channel.dailyUploadCap !== null && ` · ${channel.dailyUploadCap} uploads a day`}
      </p>
      {soon && <Notice tone="warn">The YouTube token expires soon (Google’s Testing mode allows 7 days). Reconnect to keep uploading.</Notice>}
      {channel.active && channel.tokenState === 'expired' && <Notice tone="danger">The YouTube token expired. Reconnect the channel to upload again.</Notice>}
      {channel.lastError && channel.tokenState === 'error' && <Notice tone="danger">Google refused the token: {channel.lastError}</Notice>}
      {channel.active && <ChannelIdentity channel={channel} admin={admin} onChanged={onChanged} />}
      {channel.active && <ChannelPublicPage channel={channel} admin={admin} onChanged={onChanged} />}
      {channel.active && <ChannelProduct channel={channel} admin={admin} onChanged={onChanged} />}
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

/** YouTube channels (one per niche and language) and their token state. Admins connect and disconnect. */
export function ChannelsPage() {
  const user = useUser();
  const [params, setParams] = useSearchParams();
  // Google's redirect lands here with ?result=; the message stays after the address is cleaned.
  const [result] = useState(() => ({ result: params.get('result'), reason: params.get('reason') }));
  const [channels, setChannels] = useState<Channel[] | null>(null);
  const [niches, setNiches] = useState<NicheSummary[]>([]);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (params.has('result')) setParams({}, { replace: true });
  }, [params, setParams]);

  const load = useCallback(() => {
    api<Channel[]>('GET', '/channels')
      .then((c) => {
        setChannels(c);
        setError(null);
      })
      .catch((e: unknown) => setError(errorMessage(e)));
  }, []);

  useEffect(() => {
    load();
    if (user.isAdmin)
      api<NicheSummary[]>('GET', '/niches')
        .then(setNiches)
        .catch(() => setNiches([]));
  }, [load, user.isAdmin]);

  const active = channels?.filter((c) => c.active) ?? [];
  const inactive = channels?.filter((c) => !c.active) ?? [];

  return (
    <div className="flex flex-col gap-6">
      <PageHeader title="Channels" description="Each channel belongs to one niche and one language. Videos are uploaded as private." />
      {result.result === 'connected' && <Notice tone="ok">Channel connected.</Notice>}
      {result.result === 'error' && (
        <Notice tone="danger" title="The channel was not connected">
          {CONNECT_FAILURES[result.reason ?? ''] ?? 'Something went wrong with Google. Try again.'}
        </Notice>
      )}
      {user.isAdmin && (
        <Card>
          <h2 className="mb-4 text-lg font-semibold">Connect a channel</h2>
          <ConnectForm key={niches.length} niches={niches} />
          <p className="mt-3 text-xs text-muted">You will sign in to Google with the account that owns the YouTube channel and allow upload access.</p>
        </Card>
      )}
      <Card>
        {error && <Notice tone="danger">{error}</Notice>}
        {!channels && !error && <Spinner label="Loading channels…" />}
        {channels?.length === 0 && <p className="text-sm text-muted">No channels connected yet.</p>}
        {active.length > 0 && (
          <ul>
            {active.map((c) => (
              <ChannelRow key={c.id} channel={c} admin={user.isAdmin} onChanged={load} />
            ))}
          </ul>
        )}
        {inactive.length > 0 && (
          <>
            <h2 className="mt-6 text-sm font-semibold uppercase tracking-wide text-muted">Disconnected</h2>
            <ul>
              {inactive.map((c) => (
                <ChannelRow key={c.id} channel={c} admin={user.isAdmin} onChanged={load} />
              ))}
            </ul>
          </>
        )}
      </Card>
    </div>
  );
}
