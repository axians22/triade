import { createContext, type ReactNode, use, useCallback, useEffect, useMemo, useState } from 'react';
import { api, ApiError, UNAUTHENTICATED_EVENT } from '../lib/api.ts';
import type { AuthConfig, AuthUser } from '../lib/types.ts';

interface AuthState {
  /** The signed-in user, or null. */
  user: AuthUser | null;
  /** True until the first GET /api/auth/me answers. */
  loading: boolean;
  /** Reads /api/auth/me again; resolves with the user, or null when signed out. */
  refresh: () => Promise<AuthUser | null>;
  /** Sets the user from an answer that already carries it (sign-in, setup claim). */
  setUser: (user: AuthUser | null) => void;
  logout: () => Promise<void>;
  /** Local mode (LOCAL_MODE on the API): no sign-in, the user is the built-in local admin. */
  localMode: boolean;
}

const AuthContext = createContext<AuthState | null>(null);

async function fetchMe(): Promise<AuthUser | null> {
  try {
    return (await api<{ user: AuthUser }>('GET', '/auth/me')).user;
  } catch (err) {
    if (err instanceof ApiError && err.status === 401) return null;
    throw err;
  }
}

async function fetchLocalMode(): Promise<boolean> {
  try {
    return (await api<AuthConfig>('GET', '/auth/config')).localMode === true;
  } catch {
    return false;
  }
}

export function AuthProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<AuthUser | null>(null);
  const [loading, setLoading] = useState(true);
  const [localMode, setLocalMode] = useState(false);

  const refresh = useCallback(async () => {
    const me = await fetchMe().catch(() => null);
    setUser(me);
    return me;
  }, []);

  const logout = useCallback(async () => {
    await api('POST', '/auth/logout').catch(() => undefined);
    setUser(null);
  }, []);

  useEffect(() => {
    let cancelled = false;
    void Promise.all([fetchMe().catch(() => null), fetchLocalMode()]).then(([me, local]) => {
      if (cancelled) return;
      setUser(me);
      setLocalMode(local);
      setLoading(false);
    });
    // Any 401 from the API: the session ended (expired, revoked). Back to the sign-in screen.
    const onUnauth = () => setUser(null);
    window.addEventListener(UNAUTHENTICATED_EVENT, onUnauth);
    return () => {
      cancelled = true;
      window.removeEventListener(UNAUTHENTICATED_EVENT, onUnauth);
    };
  }, []);

  const value = useMemo(() => ({ user, loading, refresh, setUser, logout, localMode }), [user, loading, refresh, logout, localMode]);
  return <AuthContext value={value}>{children}</AuthContext>;
}

export function useAuth(): AuthState {
  const ctx = use(AuthContext);
  if (!ctx) throw new Error('useAuth must be used inside AuthProvider');
  return ctx;
}

/** The signed-in staff user (pages behind the gate only). */
export function useUser(): AuthUser {
  const { user } = useAuth();
  if (!user) throw new Error('useUser needs a signed-in user');
  return user;
}
