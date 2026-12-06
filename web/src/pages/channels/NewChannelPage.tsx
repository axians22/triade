import { type FormEvent, useCallback, useEffect, useState } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router';
import { LanguageSelect } from '../../components/LanguageSelect.tsx';
import { Button, buttonClass, Card, Crumbs, Notice, PageHeader, Spinner, TextField } from '../../components/ui.tsx';
import { api, errorMessage, fieldErrors } from '../../lib/api.ts';
import { LANGUAGE_MISSING } from '../../lib/languages.ts';
import type { ChannelDetail, ChannelReferences } from '../../lib/types.ts';
import { ConnectSteps } from './ChannelConnection.tsx';
import { ChannelTextForm } from './ChannelTextForm.tsx';
import { ReferenceVideosCard } from './ReferenceVideos.tsx';

export const STEPS = [
  { id: 'channel', label: 'Channel' },
  { id: 'content', label: 'About' },
  { id: 'references', label: 'References' },
  { id: 'youtube', label: 'YouTube' },
] as const;
type Step = (typeof STEPS)[number]['id'];

type Go = (step: Step, extra?: { channel?: string }) => void;

function ChannelStep({ channel, go }: { channel: ChannelDetail | null; go: Go }) {
  const [name, setName] = useState(channel?.name ?? '');
  const [language, setLanguage] = useState(channel?.language ?? '');
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    setError(null);
    const found: Record<string, string> = {};
    if (!name.trim()) found.name = 'Required.';
    if (!language) found.language = LANGUAGE_MISSING;
    setErrors(found);
    if (Object.keys(found).length) return;
    setBusy(true);
    try {
      // The language is sent only when it changed: it is fixed once the channel has a video or YouTube.
      const saved = channel
        ? await api<ChannelDetail>('PATCH', `/channels/${channel.id}`, { name: name.trim(), ...(language !== channel.language ? { language } : {}) })
        : await api<ChannelDetail>('POST', '/channels', { name: name.trim(), language });
      go('content', { channel: saved.id });
    } catch (err) {
      setErrors(fieldErrors(err));
      setError(errorMessage(err));
      setBusy(false);
    }
  };

  return (
    <>
      {!channel && (
        <Card>
          <div className="flex flex-wrap items-center gap-3">
            <div className="min-w-0 flex-1">
              <h2 className="font-semibold">No idea yet?</h2>
              <p className="text-sm text-muted">Discovery searches YouTube for subjects where small channels got big videos.</p>
            </div>
            <Link to="/discovery" className={buttonClass('secondary')}>
              Find one for me
            </Link>
          </div>
        </Card>
      )}
      <Card>
        <h2 className="text-lg font-semibold">The channel</h2>
        <p className="mb-3 text-sm text-muted">The name the videos will be published under, and the language they are in.</p>
        <form onSubmit={submit} noValidate className="flex flex-col gap-4">
          <TextField label="Name of the channel" name="name" value={name} onChange={(e) => setName(e.target.value)} error={errors.name} maxLength={100} />
          <LanguageSelect label="Language of the videos" name="language" value={language} onChange={setLanguage} error={errors.language} />
          {error && <Notice tone="danger">{error}</Notice>}
          <div>
            <Button type="submit" variant="primary" busy={busy}>
              Save and continue
            </Button>
          </div>
        </form>
      </Card>
    </>
  );
}

function AboutStep({ channel, onSaved, go }: { channel: ChannelDetail; onSaved: () => void; go: Go }) {
  return (
    <Card>
      <h2 className="text-lg font-semibold">About {channel.name}</h2>
      <p className="mb-3 text-sm text-muted">What the channel is and how its videos talk. It can be changed at any time.</p>
      <ChannelTextForm
        channel={channel}
        saveLabel="Save and continue"
        onSaved={() => {
          onSaved();
          go('references', { channel: channel.id });
        }}
      />
      <div className="mt-4">
        <Button variant="ghost" onClick={() => go('references', { channel: channel.id })}>
          Skip for now
        </Button>
      </div>
    </Card>
  );
}

function Continue({ onClick, label = 'Continue' }: { onClick: () => void; label?: string }) {
  return (
    <div>
      <Button variant="primary" onClick={onClick}>
        {label}
      </Button>
    </div>
  );
}

/** The registration in steps: channel, what it is about, reference videos and YouTube. Each step saves. */
export function NewChannelPage() {
  const navigate = useNavigate();
  const [params, setParams] = useSearchParams();
  const channelId = params.get('channel') ?? '';
  const asked = STEPS.find((s) => s.id === params.get('step'))?.id ?? 'channel';
  // Steps after the first need the channel to exist.
  const step: Step = !channelId ? 'channel' : asked;
  // `read` says which step and reload the data was read for: another step may have changed the channel.
  const [data, setData] = useState<{ channel: ChannelDetail; read: string } | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [turn, setTurn] = useState(0);

  useEffect(() => {
    if (!channelId) return;
    let cancelled = false;
    api<ChannelDetail>('GET', `/channels/${encodeURIComponent(channelId)}`)
      .then((channel) => {
        if (cancelled) return;
        setData({ channel, read: `${step} ${turn}` });
        setError(null);
      })
      .catch((e: unknown) => !cancelled && setError(errorMessage(e)));
    return () => {
      cancelled = true;
    };
  }, [channelId, step, turn]);

  const reload = useCallback(() => setTurn((t) => t + 1), []);
  const referencesChanged = useCallback((references: ChannelReferences) => setData((d) => (d ? { ...d, channel: { ...d.channel, references } } : d)), []);

  const go: Go = (next, extra = {}) => {
    const channel = extra.channel ?? channelId;
    setParams({ step: next, ...(channel ? { channel } : {}) });
  };

  const channel = data && data.channel.id === channelId ? data.channel : null;
  // A form must start from what is stored now, not from what another step read.
  const stale = Boolean(channelId) && (!channel || data!.read !== `${step} ${turn}`);
  const connected = Boolean(channel?.connected && channel.active);

  return (
    <div className="flex flex-col gap-6">
      <div>
        <Crumbs items={[{ to: '/channels', label: 'Channels' }, { label: channel ? `Setup: ${channel.name}` : 'New' }]} />
        <PageHeader title={channel ? `Setting up ${channel.name}` : 'New channel'} description="Each step is saved as you go; you can stop and come back." />
        <nav aria-label="Steps">
          <ol className="grid grid-cols-2 gap-2 sm:grid-cols-4">
            {STEPS.map((s, i) => {
              const open = s.id === 'channel' || Boolean(channelId);
              const current = s.id === step;
              const look = `block w-full border-t-4 pt-1 text-left text-sm ${current ? 'border-brand font-semibold' : 'border-line text-muted'}`;
              return (
                <li key={s.id}>
                  {open ? (
                    <button type="button" aria-current={current ? 'step' : undefined} className={look} onClick={() => go(s.id)}>
                      {i + 1}. {s.label}
                    </button>
                  ) : (
                    <span className={look}>
                      {i + 1}. {s.label}
                    </span>
                  )}
                </li>
              );
            })}
          </ol>
        </nav>
      </div>
      {error && <Notice tone="danger">{error}</Notice>}
      {stale && !error && <Spinner label="Loading channel…" />}
      {!stale && step === 'channel' && <ChannelStep channel={channel} go={go} />}
      {!stale && channel && step === 'content' && <AboutStep key={channel.id} channel={channel} onSaved={reload} go={go} />}
      {!stale && channel && step === 'references' && (
        <>
          <ReferenceVideosCard channel={channel} onChanged={referencesChanged} />
          <Continue onClick={() => go('youtube')} />
        </>
      )}
      {!stale && channel && step === 'youtube' && (
        <>
          <Card>
            <h2 className="mb-3 text-lg font-semibold">Connect YouTube</h2>
            {connected ? (
              <p className="text-sm">
                Connected to <strong>{channel.youtubeTitle}</strong> ({channel.language}).
              </p>
            ) : (
              <ConnectSteps channel={channel} />
            )}
          </Card>
          <Continue onClick={() => navigate(`/channels/${channel.id}`)} label={connected ? 'Finish' : 'Leave for later'} />
        </>
      )}
    </div>
  );
}
