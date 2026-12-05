import { type FormEvent, useState } from 'react';
import { Button, Notice, SelectField, TextArea, TextField } from '../../components/ui.tsx';
import { api, errorMessage, fieldErrors } from '../../lib/api.ts';
import { EDGE_VOICES, type EdgeVoice } from '../../lib/edge-voices.ts';
import type { Channel, ChannelIdentity as Identity } from '../../lib/types.ts';
import { PhotoPicker, useIdentityPhoto } from './IdentityPhoto.tsx';
import { AVATAR_SIZE, avatarSvg, BANNER, bannerSvg, downloadImage, svgDataUrl } from './identity-art.ts';

/** The Edge TTS voices in the channel's language: its exact locale, or else every locale of the same language. */
export function voicesFor(language: string): EdgeVoice[] {
  const tag = language.toLowerCase();
  const exact = EDGE_VOICES.filter((v) => v.locale.toLowerCase() === tag);
  if (exact.length > 0) return exact;
  const base = tag.split('-')[0];
  return EDGE_VOICES.filter((v) => v.locale.toLowerCase().split('-')[0] === base);
}

const fileBase = (title: string) => title.toLowerCase().replaceAll(/[^a-z0-9]+/g, '-').replaceAll(/^-|-$/g, '') || 'channel';

function CopyButton({ text, label }: { text: string; label: string }) {
  const [copied, setCopied] = useState(false);
  const copy = async () => {
    await navigator.clipboard.writeText(text);
    setCopied(true);
    window.setTimeout(() => setCopied(false), 2000);
  };
  return (
    <button type="button" onClick={() => void copy()} className="text-xs font-medium text-brand underline" aria-label={`Copy the ${label}`}>
      {copied ? 'Copied' : 'Copy'}
    </button>
  );
}

function EditForm({ channel, identity, onSaved, onCancel }: { channel: Channel; identity: Identity; onSaved: () => void; onCancel: () => void }) {
  const [draft, setDraft] = useState({ tagline: identity.tagline, about: identity.about, signOff: identity.signOff, ...identity.colors });
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const set = (key: keyof typeof draft, value: string) => setDraft((d) => ({ ...d, [key]: value }));

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setError(null);
    try {
      const { tagline, about, signOff, background, primary, accent } = draft;
      await api('PUT', `/channels/${channel.id}/identity`, { tagline: tagline.trim(), about: about.trim(), signOff: signOff.trim(), colors: { background, primary, accent } });
      onSaved();
    } catch (err) {
      setErrors(fieldErrors(err));
      setError(errorMessage(err));
      setBusy(false);
    }
  };

  const colour = (key: 'background' | 'primary' | 'accent', label: string) => (
    <label className="flex items-center gap-2 text-sm">
      <input type="color" name={key} value={draft[key]} onChange={(e) => set(key, e.target.value)} className="h-9 w-12 rounded border border-line bg-transparent" />
      {label}
    </label>
  );

  return (
    <form onSubmit={submit} noValidate className="flex flex-col gap-3">
      <TextField label="Tagline" name="tagline" value={draft.tagline} onChange={(e) => set('tagline', e.target.value)} error={errors.tagline} maxLength={80} hint="The promise of the channel: on the banner and at the end of every description." />
      <TextArea label="About" name="about" rows={4} value={draft.about} onChange={(e) => set('about', e.target.value)} error={errors.about} maxLength={1000} hint="The channel description on YouTube." />
      <TextField label="Sign-off" name="signOff" value={draft.signOff} onChange={(e) => set('signOff', e.target.value)} error={errors.signOff} maxLength={160} hint="The last sentence of every video, word for word." />
      <div className="flex flex-wrap gap-4">
        {colour('background', 'Background')}
        {colour('primary', 'Name')}
        {colour('accent', 'Accent')}
      </div>
      <div className="flex flex-wrap gap-2">
        <Button type="submit" variant="primary" busy={busy}>
          Save identity
        </Button>
        <Button onClick={onCancel} disabled={busy}>
          Cancel
        </Button>
      </div>
      {error && <Notice tone="danger">{error}</Notice>}
    </form>
  );
}

/**
 * What makes the channel recognisable (ADR 0018): the same voice, a sign-off that closes every video, a tagline, the
 * About text and the avatar and banner to upload in YouTube Studio. Admins create and edit; staff read.
 */
export function ChannelIdentity({ channel, admin, onChanged }: { channel: Channel; admin: boolean; onChanged: () => void }) {
  const [busy, setBusy] = useState<'create' | 'voice' | 'avatar' | 'banner' | null>(null);
  const [editing, setEditing] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const identity = channel.identity;
  const voices = voicesFor(channel.language);
  const photo = useIdentityPhoto(channel);
  const extension = photo.url ? 'jpg' : 'png';

  const act = async (kind: NonNullable<typeof busy>, work: () => Promise<unknown>, reload = true) => {
    setBusy(kind);
    setError(null);
    try {
      await work();
      if (reload) onChanged();
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setBusy(null);
    }
  };

  const create = () => {
    if (identity && !window.confirm(`Write a new identity for “${channel.name}”? The current tagline, about, sign-off and colours are replaced, and the photo when a new one is found.`)) return;
    void act('create', () => api('POST', `/channels/${channel.id}/identity`));
  };

  return (
    <section aria-label={`Identity of ${channel.name}`} className="flex flex-col gap-3 rounded-md border border-line p-3">
      <h4 className="text-sm font-semibold">Identity</h4>
      {(admin || channel.voiceName) && (
        <SelectField
          label="Channel voice"
          name={`voice-${channel.id}`}
          value={channel.voiceName ?? ''}
          disabled={!admin || busy !== null}
          onChange={(e) => void act('voice', () => api('PATCH', `/channels/${channel.id}`, { voiceName: e.target.value || null }))}
          hint="Every video of this channel is narrated by this voice."
        >
          <option value="">Same as Settings › Video</option>
          {channel.voiceName && !voices.some((v) => v.id === channel.voiceName) && <option value={channel.voiceName}>{channel.voiceName}</option>}
          {voices.map((v) => (
            <option key={v.id} value={v.id}>
              {v.label}
            </option>
          ))}
        </SelectField>
      )}
      {!identity && <p className="text-sm text-muted">No identity yet: a tagline, the About text, the sentence that closes every video, and an avatar and a banner in the channel’s colours.</p>}
      {identity && editing && (
        <EditForm
          channel={channel}
          identity={identity}
          onCancel={() => setEditing(false)}
          onSaved={() => {
            setEditing(false);
            onChanged();
          }}
        />
      )}
      {identity && !editing && (
        <>
          <div className="flex flex-wrap items-center gap-3">
            <img src={svgDataUrl(avatarSvg(channel.name, identity, photo.url))} alt={`Avatar of ${channel.name}`} width={96} height={96} className="size-24 rounded-full" />
            <img src={svgDataUrl(bannerSvg(channel.name, identity, photo.url))} alt={`Banner of ${channel.name}`} width={256} height={96} className="h-24 w-64 rounded-md object-cover" />
          </div>
          {channel.identityPhoto && (
            <p className="text-xs text-muted">
              <a href={channel.identityPhoto.pageUrl} target="_blank" rel="noopener noreferrer" className="underline">
                Photo by {channel.identityPhoto.author} on {channel.identityPhoto.provider === 'pexels' ? 'Pexels' : 'Pixabay'}
              </a>
            </p>
          )}
          {photo.error && <Notice tone="danger">{photo.error}</Notice>}
          {admin && <PhotoPicker channel={channel} onChanged={onChanged} />}
          <dl className="flex flex-col gap-2 text-sm">
            <div>
              <dt className="text-xs font-semibold uppercase tracking-wide text-muted">Tagline</dt>
              <dd>{identity.tagline}</dd>
            </div>
            <div>
              <dt className="text-xs font-semibold uppercase tracking-wide text-muted">
                About <CopyButton text={identity.about} label="About text" />
              </dt>
              <dd className="whitespace-pre-wrap">{identity.about}</dd>
            </div>
            <div>
              <dt className="text-xs font-semibold uppercase tracking-wide text-muted">Sign-off (the last sentence of every video)</dt>
              <dd>{identity.signOff}</dd>
            </div>
          </dl>
          <div className="flex flex-wrap gap-2">
            <Button onClick={() => void act('avatar', () => downloadImage(avatarSvg(channel.name, identity, photo.url), AVATAR_SIZE, AVATAR_SIZE, `${fileBase(channel.name)}-avatar.${extension}`), false)} busy={busy === 'avatar'} disabled={busy !== null || photo.loading}>
              Download avatar
            </Button>
            <Button onClick={() => void act('banner', () => downloadImage(bannerSvg(channel.name, identity, photo.url), BANNER.width, BANNER.height, `${fileBase(channel.name)}-banner.${extension}`), false)} busy={busy === 'banner'} disabled={busy !== null || photo.loading}>
              Download banner
            </Button>
            {admin && (
              <Button onClick={() => setEditing(true)} disabled={busy !== null}>
                Edit identity
              </Button>
            )}
          </div>
          <p className="text-xs text-muted">
            In YouTube Studio › Customisation, upload the avatar as the picture and the banner as the banner image, and paste the About text as the description. The sign-off and the tagline go into every new video by themselves.
          </p>
        </>
      )}
      {admin && !editing && (
        <div>
          <Button variant={identity ? 'secondary' : 'primary'} onClick={create} busy={busy === 'create'} disabled={busy !== null}>
            {identity ? 'Write a new identity' : 'Create identity'}
          </Button>
        </div>
      )}
      {error && <Notice tone="danger">{error}</Notice>}
    </section>
  );
}
