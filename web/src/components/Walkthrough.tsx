import { createContext, type ReactNode, useContext, useEffect } from 'react';
import { Link, useLocation } from 'react-router';
import { buttonClass } from './ui.tsx';

const KEY = 'triade:walkthrough';
/** Opening one of these by the menu leaves the walkthrough. */
const LEAVES = new Set(['/', '/niches', '/settings', '/guide']);

/** The four steps from an empty panel to the first video, and the pages each one happens on. */
export const WALK_STEPS = [
  { label: 'Pick a niche', path: /^\/discovery$/ },
  { label: 'Check the content', path: /^\/niches\/[^/]+$/ },
  { label: 'Create the channel', path: /^\/channels(\/[^/]+)?$/ },
  { label: 'First video', path: /^\/videos\/[^/]+$/ },
] as const;

function stored(): boolean {
  try {
    return window.sessionStorage.getItem(KEY) === '1';
  } catch {
    return false;
  }
}

const WalkthroughContext = createContext(false);

/** True while the person is following the steps that start at Discovery. */
export function useWalkthrough(): boolean {
  return useContext(WalkthroughContext);
}

/**
 * The walkthrough starts when Discovery is opened and ends when Home, Niches, Settings or the Guide is. In between
 * it follows the person from page to page (kept in sessionStorage, so a reload keeps it).
 */
export function WalkthroughProvider({ children }: { children: ReactNode }) {
  const { pathname } = useLocation();
  const active = pathname === '/discovery' ? true : LEAVES.has(pathname) ? false : stored();

  useEffect(() => {
    try {
      if (active) window.sessionStorage.setItem(KEY, '1');
      else window.sessionStorage.removeItem(KEY);
    } catch {
      // Storage blocked: the steps show on Discovery only.
    }
  }, [active]);

  return <WalkthroughContext.Provider value={active}>{children}</WalkthroughContext.Provider>;
}

/** The strip of steps under the menu. Nothing outside the walkthrough. */
export function WalkthroughBar() {
  const active = useWalkthrough();
  const { pathname } = useLocation();
  if (!active) return null;
  const current = WALK_STEPS.findIndex((s) => s.path.test(pathname));
  return (
    <nav aria-label="Walkthrough" className="border-b border-line bg-info-soft">
      <div className="mx-auto flex max-w-6xl flex-wrap items-center gap-x-3 gap-y-2 px-4 py-2 text-sm">
        <span className="font-semibold">New content, step by step:</span>
        <ol className="flex flex-wrap items-center gap-x-2 gap-y-1">
          {WALK_STEPS.map((s, i) => (
            <li key={s.label} className="flex items-center gap-x-2">
              {i > 0 && <span aria-hidden="true">→</span>}
              <span aria-current={i === current ? 'step' : undefined} className={`rounded-full border px-3 py-0.5 ${i === current ? 'border-brand bg-brand font-medium text-on-brand' : 'border-line bg-surface text-muted'}`}>
                {i + 1} · {s.label}
              </span>
            </li>
          ))}
        </ol>
        <Link to="/niches" className="ml-auto text-brand underline">
          Exit walkthrough
        </Link>
      </div>
    </nav>
  );
}

/** The "Continue" of a walkthrough step: a link to the next page, or what to do first. Nothing outside the walkthrough. */
export function WalkthroughNext({ to, label, hint }: { to: string | null; label: string; hint: string }) {
  const active = useWalkthrough();
  if (!active) return null;
  return (
    <div className="flex flex-wrap items-center justify-end gap-3 rounded-md border border-dashed border-brand px-4 py-3">
      {to ? (
        <Link to={to} className={buttonClass('primary')}>
          {label} →
        </Link>
      ) : (
        <p className="text-sm text-muted">{hint}</p>
      )}
    </div>
  );
}
