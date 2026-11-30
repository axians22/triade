import { useState } from 'react';
import { Button, CenteredPage, Notice } from '../components/ui.tsx';
import { useAuth } from './AuthContext.tsx';

/** A signed-in account with the plain "user" role: an admin has to promote it in Users. */
export function WaitingForAccess() {
  const { user, refresh, logout } = useAuth();
  const [checking, setChecking] = useState(false);
  const [stillWaiting, setStillWaiting] = useState(false);

  const check = async () => {
    setChecking(true);
    const me = await refresh();
    setChecking(false);
    setStillWaiting(Boolean(me && !me.isStaff));
  };

  return (
    <CenteredPage>
      <div className="rounded-lg border border-line bg-surface p-6 sm:p-8">
        <h1 className="text-2xl font-semibold">Waiting for access</h1>
        <p className="mt-2 text-sm text-muted">
          You are signed in as <strong className="text-ink">{user?.email}</strong>, but an admin has not given this account access yet. Ask an admin to make
          you a moderator or admin in Users, then check again.
        </p>
        <div className="mt-6 flex flex-col gap-3">
          {stillWaiting && <Notice tone="info">Still waiting: no role yet.</Notice>}
          <Button variant="primary" busy={checking} onClick={() => void check()}>
            Check again
          </Button>
          <Button variant="ghost" onClick={() => void logout()}>
            Sign out
          </Button>
        </div>
      </div>
    </CenteredPage>
  );
}
