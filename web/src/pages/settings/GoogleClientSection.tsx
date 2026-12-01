import { type FormEvent, useEffect, useState } from 'react';
import { Badge, Button, Card, Notice, Spinner, TextField } from '../../components/ui.tsx';
import { GoogleRegistration, validateGoogleClient } from '../../google/google-client.tsx';
import { api, errorMessage, fieldErrors } from '../../lib/api.ts';
import type { GoogleClientStatus } from '../../lib/types.ts';

/** The Google OAuth client for sign-in and the YouTube connection (admins). The secret is never shown again. */
export function GoogleClientSection() {
  const [status, setStatus] = useState<GoogleClientStatus | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [clientId, setClientId] = useState('');
  const [secret, setSecret] = useState('');
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [formError, setFormError] = useState<string | null>(null);
  const [busy, setBusy] = useState<'save' | 'delete' | null>(null);
  const [saved, setSaved] = useState(false);

  useEffect(() => {
    let cancelled = false;
    api<GoogleClientStatus>('GET', '/admin/google-client')
      .then((s) => {
        if (cancelled) return;
        setStatus(s);
        setClientId(s.clientId ?? '');
      })
      .catch((e: unknown) => !cancelled && setLoadError(errorMessage(e)));
    return () => {
      cancelled = true;
    };
  }, []);

  const save = async (e: FormEvent) => {
    e.preventDefault();
    setSaved(false);
    setFormError(null);
    const found = validateGoogleClient(clientId, secret);
    setErrors(found);
    if (Object.keys(found).length > 0) return;
    setBusy('save');
    try {
      setStatus(await api<GoogleClientStatus>('PUT', '/admin/google-client', { clientId: clientId.trim(), clientSecret: secret.trim() }));
      setSecret('');
      setSaved(true);
    } catch (err) {
      setErrors(fieldErrors(err));
      setFormError(errorMessage(err));
    } finally {
      setBusy(null);
    }
  };

  const remove = async () => {
    if (!window.confirm('Remove the Google OAuth client? Google sign-in and new channel connections stop working until it is set again.')) return;
    setBusy('delete');
    setFormError(null);
    setSaved(false);
    try {
      await api('DELETE', '/admin/google-client');
      setStatus((s) => (s ? { ...s, configured: false, clientId: null, secretMasked: null, unreadable: false } : s));
      setClientId('');
    } catch (err) {
      setFormError(errorMessage(err));
    } finally {
      setBusy(null);
    }
  };

  return (
    <Card>
      <h2 className="text-lg font-semibold">Google sign-in &amp; YouTube</h2>
      <p className="mt-1 text-sm text-muted">
        The OAuth client (type “Web application”) of your Google Cloud project, with the YouTube Data API v3 enabled. It is used to sign in with Google and to
        connect YouTube channels. The secret is stored encrypted and never shown again; only its last 4 characters are.
      </p>
      {loadError && (
        <div className="mt-4">
          <Notice tone="danger">{loadError}</Notice>
        </div>
      )}
      {!status && !loadError && (
        <div className="mt-4 text-muted">
          <Spinner label="Loading the Google client…" />
        </div>
      )}
      {status && (
        <div className="mt-4 flex flex-col gap-4">
          <div className="flex flex-wrap items-center gap-2">
            {status.configured ? (
              <Badge tone="ok">Saved: secret {status.secretMasked}</Badge>
            ) : status.unreadable ? (
              <Badge tone="danger">Unreadable: enter the secret again</Badge>
            ) : (
              <Badge>Not set</Badge>
            )}
          </div>
          <GoogleRegistration javascriptOrigins={status.javascriptOrigins} redirectUri={status.redirectUri} />
          <form onSubmit={save} noValidate className="flex flex-col gap-3">
            <TextField
              label="Client ID"
              name="clientId"
              autoComplete="off"
              spellCheck={false}
              value={clientId}
              onChange={(e) => setClientId(e.target.value)}
              error={errors.clientId}
              placeholder="1234-abc.apps.googleusercontent.com"
            />
            <TextField
              label={status.configured ? 'Client secret (enter it again to replace)' : 'Client secret'}
              name="clientSecret"
              type="password"
              autoComplete="off"
              spellCheck={false}
              value={secret}
              onChange={(e) => setSecret(e.target.value)}
              error={errors.clientSecret}
              placeholder="GOCSPX-…"
            />
            {formError && <Notice tone="danger">{formError}</Notice>}
            {saved && <Notice tone="ok">Google client saved.</Notice>}
            <div className="flex flex-wrap gap-2">
              <Button type="submit" variant="primary" busy={busy === 'save'} disabled={busy === 'delete'}>
                {status.configured ? 'Replace Google client' : 'Save Google client'}
              </Button>
              {(status.configured || status.unreadable) && (
                <Button variant="danger" onClick={() => void remove()} busy={busy === 'delete'} disabled={busy === 'save'}>
                  Remove
                </Button>
              )}
            </div>
          </form>
        </div>
      )}
    </Card>
  );
}
