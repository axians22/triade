import { useEffect, useState } from 'react';
import { CenteredPage, Notice, Spinner } from '../components/ui.tsx';
import { api, errorMessage } from '../lib/api.ts';
import type { AuthConfig, SetupStatus } from '../lib/types.ts';
import { GoogleSignIn } from './GoogleSignIn.tsx';

/** The screen for anyone signed out. */
export function SignInPage() {
  const [config, setConfig] = useState<AuthConfig | null>(null);
  const [setup, setSetup] = useState<SetupStatus | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    Promise.all([api<AuthConfig>('GET', '/auth/config'), api<SetupStatus>('GET', '/setup/status').catch(() => null)])
      .then(([c, s]) => {
        if (cancelled) return;
        setConfig(c);
        setSetup(s);
      })
      .catch((e: unknown) => !cancelled && setError(errorMessage(e)));
    return () => {
      cancelled = true;
    };
  }, []);

  return (
    <CenteredPage>
      <div className="rounded-lg border border-line bg-surface p-6 text-center sm:p-8">
        <h1 className="text-2xl font-semibold">Tríade</h1>
        <p className="mt-2 text-sm text-muted">Video factory control panel. Sign in with your Google account to continue.</p>
        <div className="mt-6 flex flex-col items-center gap-4">
          {error && <Notice tone="danger">{error}</Notice>}
          {!config && !error && <Spinner label="Loading…" />}
          {config && !config.googleConfigured && (
            <Notice tone="warn" title="Google sign-in is not set up">
              Set GOOGLE_CLIENT_ID (and GOOGLE_CLIENT_SECRET) in the API environment and restart it.
            </Notice>
          )}
          {config?.googleConfigured && config.googleClientId && <GoogleSignIn clientId={config.googleClientId} />}
          {setup?.setupRequired && (
            <Notice tone="info" title="First-time setup">
              There is no admin yet. Sign in, then enter the one-time setup code printed in the API log.
            </Notice>
          )}
        </div>
      </div>
    </CenteredPage>
  );
}
