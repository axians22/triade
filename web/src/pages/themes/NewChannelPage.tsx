import { type FormEvent, useCallback, useEffect, useState } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router';
import { useUser } from '../../auth/AuthContext.tsx';
import { LanguageSelect } from '../../components/LanguageSelect.tsx';
import { AdminOnlyNotice } from '../../components/Layout.tsx';
import { Button, buttonClass, Card, Crumbs, Notice, PageHeader, SelectField, Spinner, TextField } from '../../components/ui.tsx';
import { api, ApiError, errorMessage, fieldErrors } from '../../lib/api.ts';
import { LANGUAGE_MISSING } from '../../lib/languages.ts';
import type { Channel, Niche, NicheReferences, Theme } from '../../lib/types.ts';
import { ConnectForm } from '../channels/ChannelConnection.tsx';
import { ChannelPublicPage } from '../channels/ChannelPublicPage.tsx';
import { youtubeOf } from '../channels/ChannelScreen.tsx';
import { PageNameForm } from '../channels/ChannelSitePage.tsx';
import { StartChannelForm } from '../channels/StartChannelForm.tsx';
import { handleOf } from '../niches/ChannelNames.tsx';
import { NorthForm } from '../niches/NorthContent.tsx';
import { ReferenceVideosCard } from '../niches/ReferenceVideos.tsx';
import { themeError } from './ThemesPage.tsx';

export const STEPS = [
  { id: 'theme', label: 'Theme' },
  { id: 'channel', label: 'Channel' },
  { id: 'content', label: 'Content' },
  { id: 'references', label: 'References' },
  { id: 'youtube', label: 'YouTube' },
  { id: 'page', label: 'Page' },
] as const;
type Step = (typeof STEPS)[number]['id'];

const NEW_THEME = 'new';

type Go = (step: Step, extra?: { theme?: string; channel?: string }) => void;

function ThemeStep({ themeId, channel, go }: { themeId: string; channel: Niche | null; go: Go }) {
  const [themes, setThemes] = useState<Theme[] | null>(null);
  const [chosen, setChosen] = useState(channel?.themeId ?? themeId);
  const [name, setName] = useState('');
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    api<Theme[]>('GET', '/themes')
      .then((list) => {
        setThemes(list);
        setChosen((c) => c || (list[0]?.id ?? NEW_THEME));
      })
      .catch((e: unknown) => setError(errorMessage(e)));
  }, []);

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    setError(null);
    if (chosen === NEW_THEME && !name.trim()) return setErrors({ name: 'Required.' });
    setErrors({});
    setBusy(true);
    try {
      let id = chosen;
      if (chosen === NEW_THEME) {
        id = (await api<Theme>('POST', '/themes', { name: name.trim() })).id;
        const made = { id, name: name.trim() };
        // Kept in the list, so a failure below does not create it twice.
        setThemes((list) => [...(list ?? []), made]);
        setChosen(id);
      }
      if (channel) {
        await api('PATCH', `/niches/${channel.id}`, { themeId: id });
        go('channel', { theme: id, channel: channel.id });
      } else go('channel', { theme: id });
    } catch (err) {
      setErrors(fieldErrors(err));
      setError(themeError(err));
      setBusy(false);
    }
  };

  if (!themes) return error ? <Notice tone="danger">{error}</Notice> : <Spinner label="Loading themes…" />;
  return (
    <>
      {!channel && (
        <Card>
          <div className="flex flex-wrap items-center gap-3">
            <div className="min-w-0 flex-1">
              <h2 className="font-semibold">Don’t know the theme?</h2>
              <p className="text-sm text-muted">Discovery searches YouTube for subjects where small channels got big videos.</p>
            </div>
            <Link to="/discovery" className={buttonClass('secondary')}>
              Find one for me
            </Link>
          </div>
        </Card>
      )}
      <Card>
        <h2 className="text-lg font-semibold">Choose the theme</h2>
        <p className="mb-3 text-sm text-muted">The broad subject, such as Sport or Comedy.</p>
        <form onSubmit={submit} noValidate className="flex flex-col gap-4">
          <SelectField label="Theme" name="themeId" value={chosen} onChange={(e) => setChosen(e.target.value)}>
            {themes.map((t) => (
              <option key={t.id} value={t.id}>
                {t.name}
              </option>
            ))}
            <option value={NEW_THEME}>Create a new theme…</option>
          </SelectField>
          {chosen === NEW_THEME && <TextField label="Name of the new theme" name="name" value={name} onChange={(e) => setName(e.target.value)} error={errors.name} maxLength={60} />}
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

function ChannelStep({ themeId, channel, language, setLanguage, go }: { themeId: string; channel: Niche | null; language: string; setLanguage: (v: string) => void; go: Go }) {
  const [name, setName] = useState(channel?.name ?? '');
  const [ideas, setIdeas] = useState<{ name: string; why: string }[]>([]);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState<'save' | 'ideas' | null>(null);
  const theme = channel?.themeId ?? themeId;

  const suggest = async () => {
    setError(null);
    if (!language) return setErrors({ language: LANGUAGE_MISSING });
    setErrors({});
    setBusy('ideas');
    try {
      setIdeas((await api<{ names: { name: string; why: string }[] }>('POST', `/themes/${theme}/channel-names`, { language })).names);
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setBusy(null);
    }
  };

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    setError(null);
    if (!name.trim()) return setErrors({ name: 'Required.' });
    setErrors({});
    setBusy('save');
    try {
      const saved = channel ? await api<Niche>('PATCH', `/niches/${channel.id}`, { name: name.trim() }) : await api<Niche>('POST', '/niches', { name: name.trim(), themeId: theme || null });
      go('content', { channel: saved.id });
    } catch (err) {
      setErrors(fieldErrors(err));
      setError(err instanceof ApiError && err.code === 'slug_taken' ? 'Another channel already has this name.' : errorMessage(err));
      setBusy(null);
    }
  };

  const picked = ideas.find((i) => i.name === name);

  return (
    <Card>
      <h2 className="text-lg font-semibold">The channel</h2>
      <p className="mb-3 text-sm text-muted">The name that will talk about this theme. Cruzeiro, for example, under Sport.</p>
      <form onSubmit={submit} noValidate className="flex flex-col gap-4">
        <TextField label="Name of the channel" name="name" value={name} onChange={(e) => setName(e.target.value)} error={errors.name} maxLength={100} />
        {theme && (
          <div className="grid gap-4 sm:grid-cols-[minmax(0,16rem)_auto] sm:items-start">
            <LanguageSelect label="Language for name ideas" name="language" value={language} onChange={setLanguage} error={errors.language} />
            <div className="sm:pt-6">
              <Button busy={busy === 'ideas'} disabled={busy !== null} onClick={() => void suggest()}>
                Suggest names
              </Button>
            </div>
          </div>
        )}
        {ideas.length > 0 && (
          <div>
            <SelectField label="Suggested names" name="idea" value={picked?.name ?? ''} onChange={(e) => e.target.value && setName(e.target.value)}>
              <option value="">Choose a name…</option>
              {ideas.map((i) => (
                <option key={i.name} value={i.name}>
                  {i.name}
                </option>
              ))}
            </SelectField>
            {picked && (
              <p className="mt-1 text-sm text-muted">
                <span className="font-mono text-xs">@{handleOf(picked.name)}</span> · {picked.why}
              </p>
            )}
          </div>
        )}
        {error && <Notice tone="danger">{error}</Notice>}
        <div>
          <Button type="submit" variant="primary" busy={busy === 'save'} disabled={busy !== null}>
            Save and continue
          </Button>
        </div>
      </form>
    </Card>
  );
}

function ContentStep({ channel, language, onSaved, go }: { channel: Niche; language: string; onSaved: () => void; go: Go }) {
  return (
    <Card>
      <h2 className="text-lg font-semibold">Content</h2>
      <p className="mb-3 text-sm text-muted">How the videos of {channel.name} talk about the subject. Write a prompt, let the AI fill the fields and save.</p>
      <NorthForm
        nicheId={channel.id}
        initial={channel.north}
        language={language}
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

/** The registration in steps (ADR 0025): theme, channel, content, reference videos, YouTube and page. Each step saves. */
export function NewChannelPage() {
  const user = useUser();
  const navigate = useNavigate();
  const [params, setParams] = useSearchParams();
  const channelId = params.get('channel') ?? '';
  const themeId = params.get('theme') ?? '';
  const asked = STEPS.find((s) => s.id === params.get('step'))?.id ?? 'theme';
  // Steps after the second need the channel to exist.
  const step: Step = !channelId && asked !== 'theme' && asked !== 'channel' ? 'channel' : asked;
  // `read` says which step and reload the data was read for: another step may have changed the channel.
  const [data, setData] = useState<{ id: string; niche: Niche; youtube: Channel | null; read: string } | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [turn, setTurn] = useState(0);
  // The language chosen for name ideas comes already filled on the later steps; null while nothing was chosen here.
  const [audience, setAudience] = useState<string | null>(null);

  useEffect(() => {
    if (!channelId) return;
    let cancelled = false;
    Promise.all([api<Niche>('GET', `/niches/${encodeURIComponent(channelId)}`), api<Channel[]>('GET', '/channels')])
      .then(([niche, all]) => {
        if (cancelled) return;
        setData({ id: channelId, niche, youtube: youtubeOf(all, niche.id), read: `${step} ${turn}` });
        setError(null);
      })
      .catch((e: unknown) => !cancelled && setError(errorMessage(e)));
    return () => {
      cancelled = true;
    };
  }, [channelId, step, turn]);

  const reload = useCallback(() => setTurn((t) => t + 1), []);
  const referencesChanged = useCallback((references: NicheReferences) => setData((d) => (d ? { ...d, niche: { ...d.niche, references } } : d)), []);

  const go: Go = (next, extra = {}) => {
    const channel = extra.channel ?? channelId;
    const theme = extra.theme ?? themeId;
    setParams({ step: next, ...(theme ? { theme } : {}), ...(channel ? { channel } : {}) });
  };

  if (!user.isAdmin) return <AdminOnlyNotice />;
  const loaded = data && data.id === channelId ? data : null;
  const waiting = channelId && !loaded;
  const channel = loaded?.niche ?? null;
  const youtube = loaded?.youtube ?? null;
  const connected = Boolean(youtube?.connected && youtube.active);
  const stored = channel?.channelNameIdeas[0]?.language ?? '';
  // What the channel already has was made in its own language.
  const language = audience ?? youtube?.language ?? stored;

  return (
    <div className="flex flex-col gap-6">
      <div>
        <Crumbs items={[{ to: '/themes', label: 'Themes' }, { label: channel ? `Setup: ${channel.name}` : 'New' }]} />
        <PageHeader title={channel ? `Setting up ${channel.name}` : 'New channel'} description="Each step is saved as you go; you can stop and come back." />
        <nav aria-label="Steps">
          <ol className="grid grid-cols-3 gap-2 sm:grid-cols-6">
            {STEPS.map((s, i) => {
              const open = s.id === 'theme' || s.id === 'channel' || Boolean(channelId);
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
      {waiting && !error && <Spinner label="Loading channel…" />}
      {!waiting && step === 'theme' && <ThemeStep themeId={themeId} channel={channel} go={go} />}
      {!waiting && step === 'channel' && <ChannelStep themeId={themeId} channel={channel} language={language} setLanguage={setAudience} go={go} />}
      {channel && step === 'content' && <ContentStep key={channel.id} channel={channel} language={youtube?.language ?? (audience || stored)} onSaved={reload} go={go} />}
      {channel && step === 'references' && (
        <>
          <ReferenceVideosCard niche={channel} canEdit onChanged={referencesChanged} />
          <Continue onClick={() => go('youtube')} />
        </>
      )}
      {channel && step === 'youtube' && (
        <>
          <Card>
            <h2 className="text-lg font-semibold">Connect YouTube</h2>
            {youtube && connected ? (
              <p className="mt-2 text-sm">
                Connected to <strong>{youtube.title}</strong> ({youtube.language}).
              </p>
            ) : (
              <>
                <p className="my-3 text-sm text-muted">
                  First create the channel on YouTube with the name <strong>{channel.name}</strong> <span className="font-mono text-xs">@{handleOf(channel.name)}</span>. Then sign in to Google with the account that owns it. You can leave this for later.
                </p>
                <ConnectForm nicheId={channel.id} fixed={youtube && !youtube.connected ? youtube.language : undefined} />
              </>
            )}
          </Card>
          <Continue onClick={() => go('page')} label={connected ? 'Continue' : 'Leave for later'} />
        </>
      )}
      {channel && step === 'page' && (
        <>
          <Card>
            <h2 className="text-lg font-semibold">Channel page (optional)</h2>
            {!youtube && (
              <div className="mt-2 flex flex-col gap-4">
                <p className="text-sm text-muted">The page can be made now, before YouTube is connected.</p>
                <StartChannelForm nicheId={channel.id} language={language} label="Create the page" onStarted={reload} />
              </div>
            )}
            {youtube && !youtube.active && (
              <p className="mt-2 text-sm text-muted">
                This channel is disconnected. Reconnect it on the{' '}
                <Link to={`/channels/${channel.id}/settings`} className="text-brand underline">
                  settings tab
                </Link>
                .
              </p>
            )}
            {youtube?.active && (
              <div className="mt-3 flex flex-col gap-4">
                <PageNameForm key={youtube.id} channel={youtube} onChanged={reload} />
                <ChannelPublicPage channel={youtube} admin onChanged={reload} />
                <p className="text-sm text-muted">
                  Products and cards are added on the{' '}
                  <Link to={`/channels/${channel.id}/page`} className="text-brand underline">
                    sales page tab
                  </Link>
                  .
                </p>
              </div>
            )}
          </Card>
          <Continue onClick={() => navigate(`/channels/${channel.id}`)} label="Finish" />
        </>
      )}
    </div>
  );
}
