import { type FormEvent, useEffect, useState } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router';
import { Button, Card, Notice, PageHeader, SelectField, Spinner, TextArea, TextField } from '../../components/ui.tsx';
import { api, errorMessage, fieldErrors } from '../../lib/api.ts';
import type { Channel, Video } from '../../lib/types.ts';

export const THEME_MAX = 200;
export const HOW_MAX = 1000;

/** Staff ask for a video: a channel, a topic and how it should be. */
export function NewVideoPage() {
  const navigate = useNavigate();
  const [params] = useSearchParams();
  // The channel (its YouTube connection) the person came from.
  const asked = params.get('channel') ?? '';
  const [channels, setChannels] = useState<Channel[] | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [channelId, setChannelId] = useState('');
  const [theme, setTheme] = useState('');
  const [how, setHow] = useState('');
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    let cancelled = false;
    api<Channel[]>('GET', '/channels')
      .then((list) => {
        if (cancelled) return;
        const active = list.filter((c) => c.active);
        setChannels(active);
        setChannelId((id) => id || (active.find((c) => c.id === asked)?.id ?? active[0]?.id ?? ''));
      })
      .catch((e: unknown) => !cancelled && setLoadError(errorMessage(e)));
    return () => {
      cancelled = true;
    };
  }, [asked]);

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    const found: Record<string, string> = {};
    if (!channelId) found.channelId = 'Pick a channel.';
    if (!theme.trim()) found.theme = 'Required.';
    else if (theme.trim().length > THEME_MAX) found.theme = `At most ${THEME_MAX} characters.`;
    if (how.trim().length > HOW_MAX) found.howItShouldBe = `At most ${HOW_MAX.toLocaleString('en')} characters.`;
    setErrors(found);
    setError(null);
    if (Object.keys(found).length) return;
    setBusy(true);
    try {
      const video = await api<Video>('POST', '/videos', { channelId, theme: theme.trim(), howItShouldBe: how.trim() });
      navigate(`/videos/${video.id}`);
    } catch (err) {
      setErrors(fieldErrors(err));
      setError(errorMessage(err));
      setBusy(false);
    }
  };

  if (loadError) return <Notice tone="danger">{loadError}</Notice>;
  if (!channels) return <Spinner label="Loading channels…" />;

  return (
    <div>
      <PageHeader title="New video" description="The script follows the content of the channel. The video is uploaded to YouTube as private, once the channel is connected." />
      <Card>
        {channels.length === 0 ? (
          <p className="text-sm text-muted">
            No channel is ready for videos yet.{' '}
            <Link to="/channels" className="text-brand underline">
              Open a channel in Channels
            </Link>{' '}
            to start its videos or connect YouTube.
          </p>
        ) : (
          <form onSubmit={submit} noValidate className="flex flex-col gap-4">
            <SelectField
              label="Channel"
              name="channelId"
              value={channelId}
              onChange={(e) => setChannelId(e.target.value)}
              error={errors.channelId}
              hint={channels.find((c) => c.id === channelId)?.connected === false ? 'Not connected to YouTube yet: the video is made now and posted once it is.' : undefined}
            >
              {channels.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name} · {c.language}
                  {c.connected ? '' : ' · not on YouTube yet'}
                </option>
              ))}
            </SelectField>
            <TextField
              label="Topic"
              name="theme"
              value={theme}
              onChange={(e) => setTheme(e.target.value)}
              error={errors.theme}
              hint={`${theme.trim().length} of ${THEME_MAX} characters. What the video is about.`}
            />
            <TextArea
              label="How it should be"
              name="howItShouldBe"
              rows={5}
              value={how}
              onChange={(e) => setHow(e.target.value)}
              error={errors.howItShouldBe}
              hint={`Optional. ${how.trim().length} of ${HOW_MAX.toLocaleString('en')} characters. Angle, points to cover, things to avoid.`}
            />
            {error && <Notice tone="danger">{error}</Notice>}
            <div>
              <Button type="submit" variant="primary" busy={busy}>
                Create video
              </Button>
            </div>
          </form>
        )}
      </Card>
    </div>
  );
}
