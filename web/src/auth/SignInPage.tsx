import { useEffect, useState } from 'react';
import { CenteredPage, Notice, Spinner } from '../components/ui.tsx';
import { api, errorMessage } from '../lib/api.ts';
import type { AuthConfig, SetupStatus } from '../lib/types.ts';
import { GoogleSetupForm } from './GoogleSetupForm.tsx';
import { GoogleSignIn } from './GoogleSignIn.tsx';

async function load(): Promise<{ config: AuthConfig; setup: SetupStatus | null } | { error: string }> {
  try {
    const [config, setup] = await Promise.all([api<AuthConfig>('GET', '/auth/config'), api<SetupStatus>('GET', '/setup/status').catch(() => null)]);
    return { config, setup };
  } catch (e) {
    return { error: errorMessage(e) };
  }
}

/** The screen for anyone signed out. */
export function SignInPage() {
  const [config, setConfig] = useState<AuthConfig | null>(null);
  const [setup, setSetup] = useState<SetupStatus | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    void load().then((r) => {
      if (cancelled) return;
      if ('error' in r) setError(r.error);
      else {
        setConfig(r.config);
        setSetup(r.setup);
      }
    });
    return () => {
      cancelled = true;
    };
  }, []);

  /** After the Google client was saved on the setup screen: read both again, so the Google button shows. */
  const reload = async () => {
    const r = await load();
    if ('error' in r) setError(r.error);
    else {
      setConfig(r.config);
      setSetup(r.setup);
    }
  };

  const firstSetup = Boolean(setup?.setupRequired);

  return (
    <CenteredPage>
      <div className="rounded-lg border border-line bg-surface p-6 text-center sm:p-8">
        <h1 className="text-2xl font-semibold">Tríade</h1>
        <p className="mt-2 text-sm text-muted">Video factory control panel. Sign in with your Google account to continue.</p>
        <div className="mt-6 flex flex-col items-center gap-4">
          {error && <Notice tone="danger">{error}</Notice>}
          {!config && !error && <Spinner label="Loading…" />}
          {config && !config.googleConfigured && firstSetup && setup && <GoogleSetupForm setup={setup} onSaved={() => void reload()} />}
          {config && !config.googleConfigured && !firstSetup && (
            <Notice tone="warn" title="Google sign-in is not set up">
              An admin sets the Google OAuth client in Settings › Google sign-in &amp; YouTube.
            </Notice>
          )}
          {config?.googleConfigured && config.googleClientId && <GoogleSignIn clientId={config.googleClientId} />}
          {firstSetup && config?.googleConfigured && (
            <Notice tone="info" title="First-time setup">
              There is no admin yet. Sign in, then enter the one-time setup code printed in the API log (the same code works until it is claimed).
            </Notice>
          )}
        </div>
      </div>
    </CenteredPage>
  );
}
