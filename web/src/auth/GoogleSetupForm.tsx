import { type FormEvent, useState } from 'react';
import { Button, TextField } from '../components/ui.tsx';
import { GoogleRegistration, validateGoogleClient } from '../google/google-client.tsx';
import { api, errorMessage, fieldErrors } from '../lib/api.ts';
import type { SetupStatus } from '../lib/types.ts';

/**
 * First-time setup with no Google client yet: whoever has the one-time setup code from the API log saves the Google
 * OAuth client (POST /api/setup/google). The code is not used up: after signing in with Google it is entered again
 * to become the first admin.
 */
export function GoogleSetupForm({ setup, onSaved }: { setup: SetupStatus; onSaved: () => void }) {
  const [code, setCode] = useState('');
  const [clientId, setClientId] = useState('');
  const [secret, setSecret] = useState('');
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState(false);

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    const found = validateGoogleClient(clientId, secret);
    if (!code.trim()) found.code = 'Enter the setup code from the API log.';
    setErrors(found);
    if (Object.keys(found).length > 0) return;
    setBusy(true);
    try {
      await api('POST', '/setup/google', { code: code.trim(), clientId: clientId.trim(), clientSecret: secret.trim() });
      onSaved();
    } catch (err) {
      const fields = fieldErrors(err);
      setErrors(Object.keys(fields).length > 0 ? fields : { code: errorMessage(err) });
      setBusy(false);
    }
  };

  return (
    <form onSubmit={submit} noValidate className="flex w-full flex-col gap-4 text-left">
      <div>
        <h2 className="text-lg font-semibold">Set up Google sign-in</h2>
        <p className="mt-1 text-sm text-muted">
          There is no admin and no Google OAuth client yet. In Google Cloud, create an OAuth client (“Web application”) with the YouTube Data API v3 enabled,
          register the values below, then paste its id and secret here with the one-time setup code printed in the API log (“First-admin setup code”).
        </p>
      </div>
      {setup.javascriptOrigins && setup.redirectUri && <GoogleRegistration javascriptOrigins={setup.javascriptOrigins} redirectUri={setup.redirectUri} />}
      <TextField
        label="Setup code"
        name="code"
        autoComplete="one-time-code"
        spellCheck={false}
        value={code}
        onChange={(e) => setCode(e.target.value)}
        error={errors.code}
        maxLength={64}
      />
      <TextField label="Client ID" name="clientId" autoComplete="off" spellCheck={false} value={clientId} onChange={(e) => setClientId(e.target.value)} error={errors.clientId} />
      <TextField
        label="Client secret"
        name="clientSecret"
        type="password"
        autoComplete="off"
        spellCheck={false}
        value={secret}
        onChange={(e) => setSecret(e.target.value)}
        error={errors.clientSecret}
      />
      <Button type="submit" variant="primary" busy={busy}>
        Save Google client
      </Button>
    </form>
  );
}
