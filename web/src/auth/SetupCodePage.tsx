import { type FormEvent, useState } from 'react';
import { Button, CenteredPage, TextField } from '../components/ui.tsx';
import { api, errorMessage } from '../lib/api.ts';
import type { AuthUser } from '../lib/types.ts';
import { useAuth } from './AuthContext.tsx';

/** No admin exists yet: the signed-in user may become the first admin with the code from the API log. */
export function SetupCodePage() {
  const { user, setUser, logout } = useAuth();
  const [code, setCode] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    if (!code.trim()) {
      setError('Enter the setup code.');
      return;
    }
    setBusy(true);
    setError(null);
    try {
      const res = await api<{ user: AuthUser }>('POST', '/setup/claim', { code: code.trim() });
      setUser(res.user);
    } catch (err) {
      setError(errorMessage(err));
      setBusy(false);
    }
  };

  return (
    <CenteredPage>
      <form onSubmit={submit} noValidate className="rounded-lg border border-line bg-surface p-6 sm:p-8">
        <h1 className="text-2xl font-semibold">Become the first admin</h1>
        <p className="mt-2 text-sm text-muted">
          Signed in as <strong className="text-ink">{user?.email}</strong>. There is no admin yet. The API printed a one-time setup code in its log when it
          started (look for “First-admin setup code”). Enter it here to become the admin.
        </p>
        <div className="mt-6 flex flex-col gap-4">
          <TextField
            label="Setup code"
            name="code"
            autoComplete="one-time-code"
            spellCheck={false}
            value={code}
            onChange={(e) => setCode(e.target.value)}
            error={error ?? undefined}
            maxLength={64}
            required
          />
          <Button type="submit" variant="primary" busy={busy}>
            Become admin
          </Button>
          <Button variant="ghost" onClick={() => void logout()}>
            Sign out
          </Button>
        </div>
      </form>
    </CenteredPage>
  );
}
