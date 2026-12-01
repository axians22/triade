import { type ReactNode, useEffect, useState } from 'react';
import { Button, CenteredPage, Notice, Spinner } from '../components/ui.tsx';
import { api } from '../lib/api.ts';
import type { SetupStatus } from '../lib/types.ts';
import { useAuth } from './AuthContext.tsx';
import { SetupCodePage } from './SetupCodePage.tsx';
import { SignInPage } from './SignInPage.tsx';
import { WaitingForAccess } from './WaitingForAccess.tsx';

/**
 * Who sees what: signed out → sign-in; a plain user → the setup code screen while no admin exists, otherwise
 * "waiting for access"; staff (moderator, admin) → the panel. In local mode the API answers with the built-in local
 * admin, so the panel opens directly (no sign-in, waiting or setup screens).
 */
export function AuthGate({ children }: { children: ReactNode }) {
  const { user, loading, localMode, refresh } = useAuth();
  // The answer is kept with the user it was asked for, so a different account never sees a stale one.
  const [checked, setChecked] = useState<{ userId: string; status: SetupStatus } | null>(null);
  const waitingUserId = user && !user.isStaff ? user.id : null;
  const setup = checked && checked.userId === waitingUserId ? checked.status : null;
  const needsSetupCheck = waitingUserId !== null && !localMode;

  useEffect(() => {
    if (!waitingUserId || localMode) return;
    let cancelled = false;
    api<SetupStatus>('GET', '/setup/status')
      .catch(() => ({ setupRequired: false }))
      .then((status) => !cancelled && setChecked({ userId: waitingUserId, status }));
    return () => {
      cancelled = true;
    };
  }, [waitingUserId, localMode]);

  if (loading || (needsSetupCheck && !setup)) {
    return (
      <CenteredPage>
        <div className="flex justify-center text-muted">
          <Spinner label="Loading…" />
        </div>
      </CenteredPage>
    );
  }
  if (localMode) {
    if (user) return <>{children}</>;
    return (
      <CenteredPage>
        <Notice tone="danger" title="The API did not answer">
          Local mode: the panel opens without sign-in, but the API could not be reached.
        </Notice>
        <div className="mt-4 flex justify-center">
          <Button variant="primary" onClick={() => void refresh()}>
            Try again
          </Button>
        </div>
      </CenteredPage>
    );
  }
  if (!user) return <SignInPage />;
  if (!user.isStaff) return setup?.setupRequired ? <SetupCodePage /> : <WaitingForAccess />;
  return <>{children}</>;
}
