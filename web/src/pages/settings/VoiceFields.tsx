import { useState } from 'react';
import { SelectField, TextField } from '../../components/ui.tsx';
import { EDGE_LOCALES, edgeVoice, edgeVoicesOf } from '../../lib/edge-voices.ts';

export const DEFAULT_EDGE_VOICE = 'en-US-AriaNeural';
export const DEFAULT_KOKORO_VOICE = 'af_heart';

/** The voice to show after the provider changes: the current one when it fits the provider, else that provider's default. */
export function voiceForProvider(provider: string, current: string): string {
  const isEdge = edgeVoice(current) !== undefined;
  if (provider === 'edge') return isEdge ? current : DEFAULT_EDGE_VOICE;
  return isEdge || !current.trim() ? DEFAULT_KOKORO_VOICE : current;
}

interface Props {
  provider: string;
  value: string;
  onChange: (voice: string) => void;
  error?: string;
}

/** The voice of the narration: a language and a voice to pick for Edge TTS, a typed id for Kokoro. */
export function VoiceFields({ provider, value, onChange, error }: Props) {
  const [locale, setLocale] = useState(() => edgeVoice(value)?.locale ?? 'en-US');

  if (provider !== 'edge') {
    return <TextField label="Voice" name="voiceName" value={value} onChange={(e) => onChange(e.target.value)} hint="A Kokoro voice id, such as af_heart." error={error} maxLength={100} />;
  }

  const voices = edgeVoicesOf(locale);
  const listed = voices.some((v) => v.id === value);
  return (
    <>
      <SelectField
        label="Voice language"
        name="voiceLanguage"
        value={locale}
        onChange={(e) => {
          setLocale(e.target.value);
          const first = edgeVoicesOf(e.target.value)[0];
          if (first) onChange(first.id);
        }}
      >
        {EDGE_LOCALES.map((l) => (
          <option key={l.locale} value={l.locale}>
            {l.label}
          </option>
        ))}
      </SelectField>
      <SelectField label="Voice" name="voiceName" value={value} onChange={(e) => onChange(e.target.value)} error={error} hint="Pick a voice in the language of the channel: the script is read as written.">
        {!listed && <option value={value}>{value} (not in the list)</option>}
        {voices.map((v) => (
          <option key={v.id} value={v.id}>
            {v.label}
          </option>
        ))}
      </SelectField>
    </>
  );
}
