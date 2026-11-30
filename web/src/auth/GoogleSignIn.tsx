import { useEffect, useRef, useState } from 'react';
import { Notice, Spinner } from '../components/ui.tsx';
import { api, errorMessage } from '../lib/api.ts';
import { resolvedTheme } from '../lib/theme.ts';
import type { AuthUser } from '../lib/types.ts';
import { useAuth } from './AuthContext.tsx';

interface GoogleId {
  initialize: (o: { client_id: string; callback: (r: { credential: string }) => void }) => void;
  renderButton: (el: HTMLElement, o: Record<string, unknown>) => void;
}

declare global {
  interface Window {
    google?: { accounts: { id: GoogleId } };
  }
}

/** hl=en: the button text follows the panel's language (English), not the browser's. */
export const GIS_SRC = 'https://accounts.google.com/gsi/client?hl=en';

function loadGoogleScript(): Promise<void> {
  if (window.google?.accounts?.id) return Promise.resolve();
  return new Promise((resolve, reject) => {
    const existing = document.querySelector<HTMLScriptElement>(`script[src="${GIS_SRC}"]`);
    const script = existing ?? Object.assign(document.createElement('script'), { src: GIS_SRC, async: true, defer: true });
    script.addEventListener('load', () => resolve(), { once: true });
    script.addEventListener('error', () => reject(new Error('Google script failed to load')), { once: true });
    if (!existing) document.head.append(script);
  });
}

/** GIS is initialized once per page; the credential goes to whichever button is on screen. */
let initialized: { id: GoogleId; clientId: string } | null = null;
let onCredential: ((credential: string) => void) | null = null;

function initializeOnce(id: GoogleId, clientId: string) {
  if (initialized?.id === id && initialized.clientId === clientId) return;
  id.initialize({ client_id: clientId, callback: ({ credential }) => onCredential?.(credential) });
  initialized = { id, clientId };
}

/**
 * "Sign in with Google" (Google Identity Services, adapted from scalex): loads the GIS script, renders Google's
 * button with the client id from GET /api/auth/config and posts the ID token to /api/auth/google, which sets the
 * session cookie.
 */
export function GoogleSignIn({ clientId }: { clientId: string }) {
  const { setUser } = useAuth();
  const [error, setError] = useState<string | null>(null);
  const [signingIn, setSigningIn] = useState(false);
  const buttonRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    let cancelled = false;
    const handle = (credential: string) => {
      setError(null);
      setSigningIn(true);
      api<{ user: AuthUser }>('POST', '/auth/google', { credential })
        .then((res) => {
          if (!cancelled) setUser(res.user);
        })
        .catch((e: unknown) => {
          if (cancelled) return;
          setSigningIn(false);
          setError(errorMessage(e));
        });
    };
    onCredential = handle;
    return () => {
      cancelled = true;
      if (onCredential === handle) onCredential = null;
    };
  }, [setUser]);

  useEffect(() => {
    let cancelled = false;
    loadGoogleScript()
      .then(() => {
        const el = buttonRef.current;
        if (cancelled || !el || !window.google) return;
        initializeOnce(window.google.accounts.id, clientId);
        el.replaceChildren();
        window.google.accounts.id.renderButton(el, {
          type: 'standard',
          theme: resolvedTheme() === 'dark' ? 'filled_black' : 'outline',
          size: 'large',
          text: 'signin_with',
          shape: 'pill',
          width: Math.max(200, Math.min(320, el.clientWidth || 320)),
          locale: 'en',
        });
      })
      .catch(() => !cancelled && setError('Could not load Google sign-in. Check your connection.'));
    return () => {
      cancelled = true;
    };
  }, [clientId]);

  return (
    <div className="flex w-full flex-col items-center gap-3">
      <div ref={buttonRef} data-testid="google-button" className="flex min-h-11 w-full max-w-[320px] justify-center [color-scheme:light]" />
      {signingIn && <Spinner label="Signing in…" />}
      {error && <Notice tone="danger">{error}</Notice>}
    </div>
  );
}
