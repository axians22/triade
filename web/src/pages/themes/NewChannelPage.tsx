import { type FormEvent, useCallback, useEffect, useState } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router';
import { useUser } from '../../auth/AuthContext.tsx';
import { AdminOnlyNotice } from '../../components/Layout.tsx';
import { Button, buttonClass, Card, Crumbs, Notice, PageHeader, SelectField, Spinner, TextField } from '../../components/ui.tsx';
import { api, ApiError, errorMessage, fieldErrors } from '../../lib/api.ts';
import type { Channel, Niche, NicheReferences, NorthInput, Theme } from '../../lib/types.ts';
import { ConnectForm } from '../channels/ChannelConnection.tsx';
import { ChannelPublicPage } from '../channels/ChannelPublicPage.tsx';
import { youtubeOf } from '../channels/ChannelScreen.tsx';
import { PageNameForm } from '../channels/ChannelSitePage.tsx';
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
const LANGUAGE_TAG = /^[A-Za-z]{2,3}(?:-[A-Za-z]{4})?(?:-(?:[A-Za-z]{2}|\d{3}))?$/;
const LANGUAGE_ERROR = 'A language tag such as en, es or pt-BR.';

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

function ChannelStep({ themeId, channel, go }: { themeId: string; channel: Niche | null; go: Go }) {
  const [name, setName] = useState(channel?.name ?? '');
  const [language, setLanguage] = useState('');
  const [ideas, setIdeas] = useState<{ name: string; why: string }[]>([]);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState<'save' | 'ideas' | null>(null);
  const theme = channel?.themeId ?? themeId;

  const suggest = async () => {
    setError(null);
    if (!LANGUAGE_TAG.test(language.trim())) return setErrors({ language: LANGUAGE_ERROR });
    setErrors({});
    setBusy('ideas');
    try {
      setIdeas((await api<{ names: { name: string; why: string }[] }>('POST', `/themes/${theme}/channel-names`, { language: language.trim() })).names);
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
            <TextField label="Language for name ideas" name="language" value={language} onChange={(e) => setLanguage(e.target.value)} error={errors.language} hint="Such as en, es or pt-BR." maxLength={12} />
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

function ContentStep({ channel, onSaved, go }: { channel: Niche; onSaved: () => void; go: Go }) {
  // What fills the form: the saved content, or the latest AI draft (not saved until the admin saves it).
  const [filled, setFilled] = useState<{ turn: number; north: NorthInput | null }>({ turn: 0, north: channel.north });
  const [language, setLanguage] = useState('');
  const [fieldError, setFieldError] = useState<string | undefined>();
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const draft = async (e: FormEvent) => {
    e.preventDefault();
    setError(null);
    if (!LANGUAGE_TAG.test(language.trim())) return setFieldError(LANGUAGE_ERROR);
    setFieldError(undefined);
    setBusy(true);
    try {
      const north = await api<NorthInput>('POST', `/niches/${channel.id}/content-draft`, { language: language.trim() });
      setFilled((f) => ({ turn: f.turn + 1, north }));
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setBusy(false);
    }
  };

  return (
    <Card>
      <h2 className="text-lg font-semibold">Content</h2>
      <p className="mb-3 text-sm text-muted">How the videos of {channel.name} talk about the subject. The AI can fill it; you review and save.</p>
      <form onSubmit={draft} noValidate className="mb-4 grid gap-4 sm:grid-cols-[minmax(0,16rem)_auto] sm:items-start">
        <TextField label="Language of the audience" name="draft-language" value={language} onChange={(e) => setLanguage(e.target.value)} error={fieldError} hint="Such as en, es or pt-BR." maxLength={12} />
        <div className="sm:pt-6">
          <Button type="submit" busy={busy}>
            Fill with AI
          </Button>
        </div>
      </form>
      {error && (
        <div className="mb-4">
          <Notice tone="danger">{error}</Notice>
        </div>
      )}
      {filled.turn > 0 && (
        <div className="mb-4">
          <Notice tone="info">Draft written by the AI. Review it and press “Save as a new version”.</Notice>
        </div>
      )}
      <NorthForm
        key={filled.turn}
        nicheId={channel.id}
        initial={filled.north}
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
      {!waiting && step === 'channel' && <ChannelStep themeId={themeId} channel={channel} go={go} />}
      {channel && step === 'content' && <ContentStep key={channel.id} channel={channel} onSaved={reload} go={go} />}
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
            {youtube?.active ? (
              <p className="mt-2 text-sm">
                Connected to <strong>{youtube.title}</strong> ({youtube.language}).
              </p>
            ) : (
              <>
                <p className="my-3 text-sm text-muted">
                  First create the channel on YouTube with the name <strong>{channel.name}</strong> <span className="font-mono text-xs">@{handleOf(channel.name)}</span>. Then sign in to Google with the account that owns it. You can leave this for later.
                </p>
                <ConnectForm nicheId={channel.id} />
              </>
            )}
          </Card>
          <Continue onClick={() => go('page')} label={youtube?.active ? 'Continue' : 'Leave for later'} />
        </>
      )}
      {channel && step === 'page' && (
        <>
          <Card>
            <h2 className="text-lg font-semibold">Channel page (optional)</h2>
            {youtube?.active ? (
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
            ) : (
              <p className="mt-2 text-sm text-muted">The page is set up after the channel is connected to YouTube, on its sales page tab.</p>
            )}
          </Card>
          <Continue onClick={() => navigate(`/channels/${channel.id}`)} label="Finish" />
        </>
      )}
    </div>
  );
}
