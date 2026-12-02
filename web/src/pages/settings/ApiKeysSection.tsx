import { type FormEvent, useCallback, useEffect, useState } from 'react';
import { Badge, Button, Card, Notice, Spinner, TextField } from '../../components/ui.tsx';
import { api, errorMessage, fieldErrors } from '../../lib/api.ts';
import type { KeySlot, KeyStatus, KeyTestResult } from '../../lib/types.ts';
import { PROVIDER_LABELS } from './settings-form.ts';

const TEST_FAILURES: Record<string, string> = {
  ai_key_missing: 'No key saved.',
  key_missing: 'No key saved.',
  ai_key_invalid: 'The provider rejected the key.',
  key_invalid: 'The provider rejected the key.',
  ai_rate_limited: 'Rate limited or out of quota. Try again later.',
  rate_limited: 'Rate limited or out of quota. Try again later.',
  ai_timeout: 'The provider took too long.',
  timeout: 'The provider took too long.',
  ai_bad_output: 'The model answered, but not correctly. Try another model.',
  ai_unavailable: 'The provider did not answer.',
  unavailable: 'The provider did not answer.',
};

/** Where each key comes from: the page that creates it and a one-line how-to. All of them are free. */
export const KEY_SOURCES: Readonly<Record<KeySlot, { url: string; how: string }>> = {
  gemini: { url: 'https://aistudio.google.com/apikey', how: 'Sign in with Google and press "Create API key". Free tier, no card.' },
  groq: { url: 'https://console.groq.com/keys', how: 'Create an account and press "Create API Key". Free tier.' },
  cerebras: { url: 'https://cloud.cerebras.ai', how: 'Create an account, then API Keys in the menu. Free tier.' },
  openrouter: { url: 'https://openrouter.ai/settings/keys', how: 'Create a key; only the ":free" models are used.' },
  zai: { url: 'https://z.ai/manage-apikey/apikey-list', how: 'Create a key; GLM-4.7-Flash is free.' },
  nvidia: { url: 'https://build.nvidia.com/settings/api-keys', how: 'Generate an API key. Fallback only.' },
  cloudflare: { url: 'https://dash.cloudflare.com/profile/api-tokens', how: 'Create a token with Workers AI permission; paste it as shown in the field. Fallback only.' },
  pexels: { url: 'https://www.pexels.com/api/', how: 'Sign up and press "Your API Key". Free. Rendering needs this key or the Pixabay one.' },
  pixabay: { url: 'https://pixabay.com/api/docs/', how: 'Sign in; the key is shown under "Parameters" on that page. Free. Enough to render when there is no Pexels key.' },
  youtube: { url: 'https://console.cloud.google.com/apis/credentials', how: 'Enable YouTube Data API v3, then Create credentials › API key and restrict it to that API.' },
};

function testText(r: KeyTestResult): string {
  const model = r.model ? ` with ${r.model}` : '';
  return r.ok ? `Works${model} (${r.ms} ms).` : `Failed${model}: ${TEST_FAILURES[r.code] ?? r.code}`;
}

function KeyRow({ status, onChanged }: { status: KeyStatus; onChanged: (s: KeyStatus | null) => void }) {
  const [key, setKey] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState<'save' | 'delete' | 'test' | null>(null);
  const [result, setResult] = useState<KeyTestResult | null>(null);
  const label = PROVIDER_LABELS[status.slot] ?? status.slot;

  const save = async (e: FormEvent) => {
    e.preventDefault();
    const value = key.trim();
    if (value.length < 8 || /\s/.test(value)) {
      setError('Paste the whole key: at least 8 characters, no spaces.');
      return;
    }
    if (status.slot === 'cloudflare' && !/^[0-9a-f]{32}:\S{8,}$/i.test(value)) {
      setError('Use "<account id>:<API token>" (the account id has 32 characters).');
      return;
    }
    setBusy('save');
    setError(null);
    setResult(null);
    try {
      onChanged(await api<KeyStatus>('PUT', `/admin/keys/${status.slot}`, { key: value }));
      setKey('');
    } catch (err) {
      setError(fieldErrors(err).key ?? errorMessage(err));
    } finally {
      setBusy(null);
    }
  };

  const remove = async () => {
    if (!window.confirm(`Delete the ${label} key?`)) return;
    setBusy('delete');
    setError(null);
    setResult(null);
    try {
      await api('DELETE', `/admin/keys/${status.slot}`);
      onChanged(null);
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setBusy(null);
    }
  };

  const test = async () => {
    setBusy('test');
    setError(null);
    setResult(null);
    try {
      setResult(await api<KeyTestResult>('POST', `/admin/keys/${status.slot}/test`));
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setBusy(null);
    }
  };

  return (
    <li className="flex flex-col gap-3 border-b border-line py-4 last:border-b-0">
      <div className="flex flex-wrap items-center gap-2">
        <h3 className="font-medium">{label}</h3>
        {status.configured ? <Badge tone="ok">Saved {status.masked}</Badge> : status.unreadable ? <Badge tone="danger">Unreadable: enter it again</Badge> : <Badge>Not set</Badge>}
      </div>
      {KEY_SOURCES[status.slot] && (
        <p className="text-sm text-muted">
          <a href={KEY_SOURCES[status.slot].url} target="_blank" rel="noopener noreferrer" className="font-medium text-info underline underline-offset-2">
            Get a {label} key ↗
          </a>{' '}
          {KEY_SOURCES[status.slot].how}
        </p>
      )}
      <form onSubmit={save} noValidate className="flex flex-col gap-2 sm:flex-row sm:items-start">
        <div className="flex-1">
          <TextField
            label={status.configured ? `Replace the ${label} key` : `${label} key`}
            type="password"
            autoComplete="off"
            spellCheck={false}
            value={key}
            onChange={(e) => setKey(e.target.value)}
            error={error ?? undefined}
            placeholder={status.slot === 'cloudflare' ? '<account id>:<API token>' : 'Paste the key'}
          />
        </div>
        <div className="flex flex-wrap gap-2 sm:pt-6">
          <Button type="submit" variant="primary" busy={busy === 'save'} disabled={busy !== null && busy !== 'save'}>
            {status.configured ? 'Replace' : 'Save'}
          </Button>
          <Button onClick={() => void test()} busy={busy === 'test'} disabled={!status.configured || (busy !== null && busy !== 'test')}>
            Test key
          </Button>
          {(status.configured || status.unreadable) && (
            <Button variant="danger" onClick={() => void remove()} busy={busy === 'delete'} disabled={busy !== null && busy !== 'delete'}>
              Delete
            </Button>
          )}
        </div>
      </form>
      {result && <Notice tone={result.ok ? 'ok' : 'danger'}>{testText(result)}</Notice>}
    </li>
  );
}

/** Third-party keys (AI providers, Pexels, Pixabay): stored encrypted, shown masked, never sent back. */
export function ApiKeysSection() {
  const [keys, setKeys] = useState<KeyStatus[] | null>(null);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(() => {
    api<KeyStatus[]>('GET', '/admin/keys')
      .then(setKeys)
      .catch((e: unknown) => setError(errorMessage(e)));
  }, []);
  useEffect(load, [load]);

  const replace = (slot: KeySlot, next: KeyStatus | null) =>
    setKeys((list) => list?.map((k) => (k.slot === slot ? (next ?? { slot, kind: k.kind, configured: false, masked: null }) : k)) ?? list);

  const group = (kind: KeyStatus['kind']) => keys?.filter((k) => k.kind === kind) ?? [];

  return (
    <Card>
      <h2 className="text-lg font-semibold">API keys</h2>
      <p className="mt-1 text-sm text-muted">Keys are stored encrypted and never shown again; only the last 4 characters are. Rendering needs one stock footage key: Pexels, or Pixabay when there is no Pexels key. The YouTube Data API key is used by Discovery.</p>
      {error && (
        <div className="mt-4">
          <Notice tone="danger">{error}</Notice>
        </div>
      )}
      {!keys && !error && (
        <div className="mt-4 text-muted">
          <Spinner label="Loading keys…" />
        </div>
      )}
      {keys && (
        <>
          <h3 className="mt-6 text-sm font-semibold uppercase tracking-wide text-muted">Stock footage</h3>
          <ul>
            {group('stock').map((k) => (
              <KeyRow key={k.slot} status={k} onChanged={(s) => replace(k.slot, s)} />
            ))}
          </ul>
          <h3 className="mt-6 text-sm font-semibold uppercase tracking-wide text-muted">YouTube data (Discovery)</h3>
          <p className="mt-1 text-xs text-muted">
            Use the same Google Cloud project as the Google client.{' '}
            <a href="https://console.cloud.google.com/apis/library/youtube.googleapis.com" target="_blank" rel="noopener noreferrer" className="text-info underline underline-offset-2">
              Enable YouTube Data API v3 ↗
            </a>{' '}
            first. Testing the key spends 1 of the 10,000 daily quota units.
          </p>
          <ul>
            {group('data').map((k) => (
              <KeyRow key={k.slot} status={k} onChanged={(s) => replace(k.slot, s)} />
            ))}
          </ul>
          <h3 className="mt-6 text-sm font-semibold uppercase tracking-wide text-muted">AI providers</h3>
          <ul>
            {group('ai').map((k) => (
              <KeyRow key={k.slot} status={k} onChanged={(s) => replace(k.slot, s)} />
            ))}
          </ul>
        </>
      )}
    </Card>
  );
}
