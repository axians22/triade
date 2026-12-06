import { type FormEvent, useCallback, useEffect, useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router';
import { Button, Card, Notice, TextField } from '../../components/ui.tsx';
import { api, errorMessage, fieldErrors } from '../../lib/api.ts';
import type { ChannelDetail, ChannelReferences } from '../../lib/types.ts';
import { CONNECT_FAILURES, ChannelConnection } from './ChannelConnection.tsx';
import { type ChannelContext, useChannel } from './ChannelScreen.tsx';
import { ChannelTextForm } from './ChannelTextForm.tsx';
import { ReferenceVideosCard } from './ReferenceVideos.tsx';

/** The channel's name. */
function NameCard({ channel, setChannel }: Pick<ChannelContext, 'channel' | 'setChannel'>) {
  const [name, setName] = useState(channel.name);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [error, setError] = useState<string | null>(null);
  const [saved, setSaved] = useState(false);
  const [busy, setBusy] = useState(false);

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    setSaved(false);
    setError(null);
    if (!name.trim()) return setErrors({ name: 'Required.' });
    setErrors({});
    setBusy(true);
    try {
      const next = await api<ChannelDetail>('PATCH', `/channels/${channel.id}`, { name: name.trim() });
      setChannel(() => next);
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
      <h2 className="mb-3 text-lg font-semibold">Name</h2>
      <form onSubmit={submit} noValidate className="grid gap-4 sm:grid-cols-[minmax(0,24rem)_auto] sm:items-start">
        <TextField label="Name of the channel" name="name" value={name} onChange={(e) => setName(e.target.value)} error={errors.name} maxLength={100} />
        <div className="flex items-center gap-3 sm:pt-6">
          <Button type="submit" variant="primary" busy={busy}>
            Save name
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

/** The settings tab: name, the text of the channel, the YouTube account and identity, and the references. */
export function ChannelSettingsTab() {
  const { channel, setChannel, reload } = useChannel();
  const navigate = useNavigate();
  const [params, setParams] = useSearchParams();
  // Google's redirect lands here with ?result=; the message stays after the address is cleaned.
  const [result] = useState(() => ({ result: params.get('result'), reason: params.get('reason') }));
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (params.has('result')) setParams({}, { replace: true });
  }, [params, setParams]);

  // Stable: the card polls a search with it, and a new function on every render would restart the wait.
  const referencesChanged = useCallback((references: ChannelReferences) => setChannel((old) => ({ ...old, references })), [setChannel]);

  const remove = async () => {
    const also = channel.identity ? ' This also deletes its identity.' : '';
    if (!window.confirm(`Delete the channel “${channel.name}”?${also}`)) return;
    setError(null);
    try {
      await api('DELETE', `/channels/${channel.id}`);
      navigate('/channels');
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
      <NameCard channel={channel} setChannel={setChannel} />
      <Card>
        <h2 className="mb-3 text-lg font-semibold">About</h2>
        <ChannelTextForm channel={channel} onSaved={(next) => setChannel(() => next)} />
      </Card>
      <ChannelConnection channel={channel} onChanged={reload} />
      <ReferenceVideosCard channel={channel} onChanged={referencesChanged} />
      {error && <Notice tone="danger">{error}</Notice>}
      <div>
        <Button variant="danger" onClick={() => void remove()}>
          Delete channel
        </Button>
      </div>
    </>
  );
}
