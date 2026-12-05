import { type FormEvent, useState } from 'react';
import { LanguageSelect } from '../../components/LanguageSelect.tsx';
import { Button, Notice } from '../../components/ui.tsx';
import { api, ApiError, errorMessage, fieldErrors } from '../../lib/api.ts';
import { LANGUAGE_MISSING } from '../../lib/languages.ts';

/** Starts a channel without a YouTube account (ADR 0027), so its page and videos are made before connecting. Admins only. */
export function StartChannelForm({ nicheId, language: known = '', label, onStarted }: { nicheId: string; language?: string; label: string; onStarted: () => void }) {
  const [language, setLanguage] = useState(known);
  const [fieldError, setFieldError] = useState<string | undefined>();
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    setError(null);
    setFieldError(language ? undefined : LANGUAGE_MISSING);
    if (!language) return;
    setBusy(true);
    try {
      await api('POST', '/channels', { nicheId, language });
      onStarted();
    } catch (err) {
      // Started meanwhile, in another tab or by someone else: read it.
      if (err instanceof ApiError && err.code === 'channel_exists') return onStarted();
      setFieldError(fieldErrors(err).language);
      setError(errorMessage(err));
      setBusy(false);
    }
  };

  return (
    <form onSubmit={submit} noValidate className="grid gap-4 sm:grid-cols-[minmax(0,20rem)_auto] sm:items-start">
      <LanguageSelect label="Language of the channel" name="start-language" value={language} onChange={setLanguage} error={fieldError} hint="The language of its page and videos." />
      <div className="sm:pt-6">
        <Button type="submit" variant="primary" busy={busy}>
          {label}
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
