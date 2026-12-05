import { type FormEvent, Fragment, useCallback, useEffect, useState } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router';
import { useUser } from '../../auth/AuthContext.tsx';
import { Button, Card, Notice, SelectField, TextField } from '../../components/ui.tsx';
import { api, errorMessage, fieldErrors } from '../../lib/api.ts';
import type { Niche, NicheReferences, North, Theme } from '../../lib/types.ts';
import { ChannelNamesCard, handleOf } from '../niches/ChannelNames.tsx';
import { ContentCards } from '../niches/NorthContent.tsx';
import { ReferenceVideosCard } from '../niches/ReferenceVideos.tsx';
import { CONNECT_FAILURES, ChannelRow, ConnectForm } from './ChannelConnection.tsx';
import { ChannelPublicPage } from './ChannelPublicPage.tsx';
import { type ChannelContext, useChannel } from './ChannelScreen.tsx';

/** The channel's name and the theme it is under. */
function NameAndTheme({ niche, setNiche }: Pick<ChannelContext, 'niche' | 'setNiche'>) {
  const [name, setName] = useState(niche.name);
  const [themeId, setThemeId] = useState(niche.themeId ?? '');
  const [themes, setThemes] = useState<Theme[] | null>(null);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [error, setError] = useState<string | null>(null);
  const [saved, setSaved] = useState(false);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    api<Theme[]>('GET', '/themes')
      .then(setThemes)
      .catch((e: unknown) => setError(errorMessage(e)));
  }, []);
  // A name picked among the ideas renames the channel while this form is open.
  const [seen, setSeen] = useState(niche.name);
  if (seen !== niche.name) {
    setSeen(niche.name);
    setName(niche.name);
  }

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    setSaved(false);
    setError(null);
    if (!name.trim()) return setErrors({ name: 'Required.' });
    setErrors({});
    setBusy(true);
    try {
      const n = await api<Niche>('PATCH', `/niches/${niche.id}`, { name: name.trim(), themeId: themeId || null });
      setNiche(() => n);
      setSaved(true);
    } catch (err) {
      setErrors(fieldErrors(err));
      setError(errorMessage(err));
    } finally {
      setBusy(false);
    }
  };

  return (
    <Card>
      <h2 className="mb-3 text-lg font-semibold">Name and theme</h2>
      <form onSubmit={submit} noValidate className="grid gap-4 sm:grid-cols-[1fr_1fr_auto] sm:items-start">
        <TextField label="Name of the channel" name="name" value={name} onChange={(e) => setName(e.target.value)} error={errors.name} maxLength={100} />
        <SelectField label="Theme" name="themeId" value={themeId} onChange={(e) => setThemeId(e.target.value)} error={errors.themeId} disabled={!themes}>
          <option value="">No theme</option>
          {themes?.map((t) => (
            <option key={t.id} value={t.id}>
              {t.name}
            </option>
          ))}
        </SelectField>
        <div className="flex items-center gap-3 sm:pt-6">
          <Button type="submit" variant="primary" busy={busy}>
            Save
          </Button>
          {saved && <output className="text-sm text-muted">Saved.</output>}
        </div>
      </form>
      {error && (
        <div className="mt-3">
          <Notice tone="danger">{error}</Notice>
        </div>
      )}
    </Card>
  );
}

/** The settings tab: name and theme, the YouTube account and identity, references, name ideas and content. */
export function ChannelSettingsTab() {
  const { niche, setNiche, youtube, others, reload } = useChannel();
  const user = useUser();
  const navigate = useNavigate();
  const [params, setParams] = useSearchParams();
  // Google's redirect lands here with ?result=; the message stays after the address is cleaned.
  const [result] = useState(() => ({ result: params.get('result'), reason: params.get('reason') }));
  const [versions, setVersions] = useState<North[]>([]);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (params.has('result')) setParams({}, { replace: true });
  }, [params, setParams]);

  useEffect(() => {
    let cancelled = false;
    api<North[]>('GET', `/niches/${niche.id}/norths`)
      .then((v) => !cancelled && setVersions(v))
      .catch((e: unknown) => !cancelled && setError(errorMessage(e)));
    return () => {
      cancelled = true;
    };
  }, [niche.id]);

  // Stable: the card polls a search with it, and a new function on every render would restart the wait.
  const referencesChanged = useCallback((references: NicheReferences) => setNiche((old) => ({ ...old, references })), [setNiche]);

  const rename = async (name: string) => {
    if (name === niche.name) return;
    try {
      const n = await api<Niche>('PATCH', `/niches/${niche.id}`, { name });
      setNiche(() => n);
    } catch (err) {
      setError(errorMessage(err));
    }
  };

  const connected = Boolean(youtube?.connected && youtube.active);

  const remove = async () => {
    // Without a YouTube account the API deletes what was already made for the channel too (ADR 0027).
    const made = youtube && !youtube.connected ? [youtube.ebook && 'the e-book', youtube.product && 'the product', youtube.offers.length > 0 && 'the page cards', youtube.identity && 'the identity'].filter(Boolean) : [];
    const also = made.length > 0 ? ` This also deletes ${made.join(', ')}.` : '';
    if (!window.confirm(`Delete the channel “${niche.name}” and its content?${also}`)) return;
    setError(null);
    try {
      await api('DELETE', `/niches/${niche.id}`);
      navigate('/themes');
    } catch (err) {
      setError(errorMessage(err));
    }
  };

  return (
    <>
      {result.result === 'connected' && <Notice tone="ok">YouTube account connected.</Notice>}
      {result.result === 'error' && (
        <Notice tone="danger" title="The YouTube account was not connected">
          {CONNECT_FAILURES[result.reason ?? ''] ?? 'Something went wrong with Google. Try again.'}
        </Notice>
      )}
      {error && <Notice tone="danger">{error}</Notice>}
      {user.isAdmin && <NameAndTheme niche={niche} setNiche={setNiche} />}
      <Card>
        <h2 className="text-lg font-semibold">YouTube</h2>
        {youtube && (
          <ul>
            <ChannelRow channel={youtube} admin={user.isAdmin} onChanged={reload} />
          </ul>
        )}
        {others.length > 0 && (
          <div className="mt-4">
            <Notice tone="warn">A channel takes one YouTube account. Disconnect these others and take their pages offline.</Notice>
            <ul>
              {others.map((o) => (
                <Fragment key={o.id}>
                  <ChannelRow channel={o} admin={user.isAdmin} onChanged={reload} />
                  {o.publicSlug && (
                    <li className="pb-3">
                      <ChannelPublicPage channel={o} admin={user.isAdmin} onChanged={reload} />
                    </li>
                  )}
                </Fragment>
              ))}
            </ul>
          </div>
        )}
        {!connected && !user.isAdmin && <p className="mt-2 text-sm text-muted">An admin connects the YouTube account here.</p>}
        {!connected && user.isAdmin && (
          <div className="mt-3">
            <p className="mb-3 text-sm text-muted">
              Create the channel on YouTube with the name <strong>{niche.name}</strong> <span className="break-all font-mono text-xs">@{handleOf(niche.name)}</span>, then sign in to Google with the account that owns it.
            </p>
            <ConnectForm nicheId={niche.id} fixed={youtube && !youtube.connected ? youtube.language : undefined} />
          </div>
        )}
        <p className="mt-3 text-xs text-muted">
          Automatic videos follow one setting for every channel:{' '}
          <Link to="/settings?tab=automation" className="text-brand underline">
            Settings › Automation
          </Link>
          .
        </p>
      </Card>
      <ContentCards
        niche={niche}
        versions={versions}
        canEdit={user.isAdmin}
        language={youtube?.language}
        onSaved={(saved) => {
          setNiche((n) => ({ ...n, north: saved }));
          setVersions((v) => [saved, ...v.filter((x) => x.version !== saved.version)]);
        }}
      />
      <ReferenceVideosCard niche={niche} canEdit={user.isAdmin} onChanged={referencesChanged} />
      <ChannelNamesCard niche={niche} canEdit={user.isAdmin} onChanged={(n) => setNiche((old) => ({ ...old, channelNameIdeas: n.channelNameIdeas }))} onChosen={rename} />
      {user.isAdmin && (
        <div>
          <Button variant="danger" onClick={() => void remove()}>
            Delete channel
          </Button>
        </div>
      )}
    </>
  );
}
