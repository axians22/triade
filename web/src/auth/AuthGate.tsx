import { type ReactNode, useEffect, useState } from 'react';
import { CenteredPage, Spinner } from '../components/ui.tsx';
import { api } from '../lib/api.ts';
import type { SetupStatus } from '../lib/types.ts';
import { useAuth } from './AuthContext.tsx';
import { SetupCodePage } from './SetupCodePage.tsx';
import { SignInPage } from './SignInPage.tsx';
import { WaitingForAccess } from './WaitingForAccess.tsx';

/**
 * Who sees what: signed out → sign-in; a plain user → the setup code screen while no admin exists, otherwise
 * "waiting for access"; staff (moderator, admin) → the panel.
 */
export function AuthGate({ children }: { children: ReactNode }) {
  const { user, loading } = useAuth();
  // The answer is kept with the user it was asked for, so a different account never sees a stale one.
  const [checked, setChecked] = useState<{ userId: string; status: SetupStatus } | null>(null);
  const waitingUserId = user && !user.isStaff ? user.id : null;
  const setup = checked && checked.userId === waitingUserId ? checked.status : null;
  const needsSetupCheck = waitingUserId !== null;

  useEffect(() => {
    if (!waitingUserId) return;
    let cancelled = false;
    api<SetupStatus>('GET', '/setup/status')
      .catch(() => ({ setupRequired: false }))
      .then((status) => !cancelled && setChecked({ userId: waitingUserId, status }));
    return () => {
      cancelled = true;
    };
  }, [waitingUserId]);

  if (loading || (needsSetupCheck && !setup)) {
    return (
      <CenteredPage>
        <div className="flex justify-center text-muted">
          <Spinner label="Loading…" />
        </div>
      </CenteredPage>
    );
  }
  if (!user) return <SignInPage />;
  if (!user.isStaff) return setup?.setupRequired ? <SetupCodePage /> : <WaitingForAccess />;
  return <>{children}</>;
}
