import { useState } from 'react';
import { Link, Outlet, useLocation } from 'react-router';
import { useUser, useAuth } from '../auth/AuthContext.tsx';
import { type Theme, useTheme } from '../lib/theme.ts';
import { Badge, Button } from './ui.tsx';
import { WalkthroughBar, WalkthroughProvider } from './Walkthrough.tsx';

export interface NavItem {
  to: string;
  label: string;
  /** The addresses that light this item up. */
  match: RegExp;
}

/** The panel's sections, in menu order: the pages follow niche › channel › video, all under Niches. */
export const NAV: readonly NavItem[] = [
  { to: '/', label: 'Home', match: /^\/$/ },
  { to: '/discovery', label: 'Discovery', match: /^\/discovery/ },
  { to: '/niches', label: 'Niches', match: /^\/(niches|channels|videos)(\/|$)/ },
];

/** Set up once, then rarely opened: icons on the right of the menu. Users is a tab of Settings. */
export const SIDE_NAV: readonly (NavItem & { icon: string })[] = [
  { to: '/guide', label: 'Guide', icon: '?', match: /^\/guide/ },
  { to: '/settings', label: 'Settings', icon: '⚙', match: /^\/(settings|users)/ },
];

const THEMES: { id: Theme; label: string }[] = [
  { id: 'system', label: 'System' },
  { id: 'light', label: 'Light' },
  { id: 'dark', label: 'Dark' },
];

const linkClass = (active: boolean) => `block rounded-md px-3 py-2 text-sm font-medium ${active ? 'bg-sunken text-ink' : 'text-muted hover:bg-sunken hover:text-ink'}`;

export function Layout() {
  const user = useUser();
  const { logout, localMode } = useAuth();
  const { theme, choose } = useTheme();
  const [menuOpen, setMenuOpen] = useState(false);
  const { pathname } = useLocation();

  const links = (items: readonly NavItem[]) =>
    items.map((i) => (
      <li key={i.to}>
        <Link to={i.to} className={linkClass(i.match.test(pathname))} aria-current={i.match.test(pathname) ? 'page' : undefined} onClick={() => setMenuOpen(false)}>
          {i.label}
        </Link>
      </li>
    ));

  return (
    <WalkthroughProvider>
    <div className="min-h-dvh">
      <a href="#main" className="sr-only focus:not-sr-only focus:absolute focus:left-2 focus:top-2 focus:z-10 focus:rounded focus:bg-surface focus:p-2">
        Skip to content
      </a>
      <header className="border-b border-line bg-surface">
        <div className="mx-auto flex max-w-6xl items-center gap-4 px-4 py-3">
          <Link to="/" className="text-lg font-semibold">
            Tríade
          </Link>
          <nav aria-label="Main" className="hidden flex-1 md:block">
            <ul className="flex items-center gap-1">{links(NAV)}</ul>
          </nav>
          <div className="ml-auto flex items-center gap-2">
            {SIDE_NAV.map((i) => (
              <Link
                key={i.to}
                to={i.to}
                aria-label={i.label}
                title={i.label}
                aria-current={i.match.test(pathname) ? 'page' : undefined}
                className={`hidden size-9 items-center justify-center rounded-full border border-line text-base md:inline-flex ${i.match.test(pathname) ? 'bg-sunken text-ink' : 'text-muted hover:bg-sunken hover:text-ink'}`}
              >
                <span aria-hidden="true">{i.icon}</span>
              </Link>
            ))}
            <label className="sr-only" htmlFor="theme">
              Color theme
            </label>
            <select
              id="theme"
              value={theme}
              onChange={(e) => choose(e.target.value as Theme)}
              className="hidden rounded-md border border-line bg-surface px-2 py-1.5 text-sm sm:block"
            >
              {THEMES.map((t) => (
                <option key={t.id} value={t.id}>
                  {t.label} theme
                </option>
              ))}
            </select>
            <div className="hidden text-right text-xs leading-tight lg:block">
              <div className="font-medium">{user.name ?? user.email}</div>
              <div className="text-muted">{user.email}</div>
            </div>
            {localMode && (
              <span title="LOCAL_MODE is on: no sign-in, every request is the local admin. Never expose this server.">
                <Badge tone="warn">Local mode</Badge>
              </span>
            )}
            <Badge tone={user.isAdmin ? 'info' : 'neutral'}>{user.role}</Badge>
            {!localMode && (
              <Button variant="ghost" className="hidden md:inline-flex" onClick={() => void logout()}>
                Sign out
              </Button>
            )}
            <Button variant="secondary" className="md:hidden" aria-expanded={menuOpen} aria-controls="mobile-menu" onClick={() => setMenuOpen((o) => !o)}>
              Menu
            </Button>
          </div>
        </div>
        {menuOpen && (
          <div id="mobile-menu" className="border-t border-line px-4 py-3 md:hidden">
            <nav aria-label="Main">
              <ul className="flex flex-col gap-1">{links([...NAV, ...SIDE_NAV])}</ul>
            </nav>
            <div className="mt-3 flex flex-col gap-2 border-t border-line pt-3">
              <p className="text-xs text-muted">{user.email}</p>
              <label className="flex items-center justify-between gap-2 text-sm">
                Color theme
                <select value={theme} onChange={(e) => choose(e.target.value as Theme)} className="rounded-md border border-line bg-surface px-2 py-1.5 text-sm">
                  {THEMES.map((t) => (
                    <option key={t.id} value={t.id}>
                      {t.label}
                    </option>
                  ))}
                </select>
              </label>
              {!localMode && (
                <Button variant="secondary" onClick={() => void logout()}>
                  Sign out
                </Button>
              )}
            </div>
          </div>
        )}
      </header>
      <WalkthroughBar />
      <main id="main" className="mx-auto max-w-6xl px-4 py-6 sm:py-8">
        <Outlet />
      </main>
    </div>
    </WalkthroughProvider>
  );
}

/** Shown to a moderator who opens an admin-only page by its address. */
export function AdminOnlyNotice() {
  return <p className="text-sm text-muted">Only admins can open this page.</p>;
}
