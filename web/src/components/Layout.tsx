import { useState } from 'react';
import { NavLink, Outlet } from 'react-router';
import { useUser, useAuth } from '../auth/AuthContext.tsx';
import { type Theme, useTheme } from '../lib/theme.ts';
import { Badge, Button } from './ui.tsx';

export interface NavItem {
  to: string;
  label: string;
  adminOnly?: boolean;
}

/** The panel's sections, in menu order. */
export const NAV: readonly NavItem[] = [
  { to: '/discovery', label: 'Discovery' },
  { to: '/videos', label: 'Videos' },
  { to: '/videos/new', label: 'New video' },
  { to: '/channels', label: 'Channels' },
  { to: '/niches', label: 'Niches' },
  { to: '/settings', label: 'Settings' },
  { to: '/users', label: 'Users', adminOnly: true },
  { to: '/guide', label: 'Guide' },
];

const THEMES: { id: Theme; label: string }[] = [
  { id: 'system', label: 'System' },
  { id: 'light', label: 'Light' },
  { id: 'dark', label: 'Dark' },
];

const linkClass = ({ isActive }: { isActive: boolean }) =>
  `block rounded-md px-3 py-2 text-sm font-medium md:px-2 ${isActive ? 'bg-sunken text-ink' : 'text-muted hover:bg-sunken hover:text-ink'}`;

export function Layout() {
  const user = useUser();
  const { logout, localMode } = useAuth();
  const { theme, choose } = useTheme();
  const [menuOpen, setMenuOpen] = useState(false);
  const items = NAV.filter((i) => !i.adminOnly || user.isAdmin);

  const nav = (
    <ul className="flex flex-col gap-1 md:flex-row md:items-center">
      {items.map((i) => (
        <li key={i.to}>
          <NavLink to={i.to} end className={linkClass} onClick={() => setMenuOpen(false)}>
            {i.label}
          </NavLink>
        </li>
      ))}
    </ul>
  );

  return (
    <div className="min-h-dvh">
      <a href="#main" className="sr-only focus:not-sr-only focus:absolute focus:left-2 focus:top-2 focus:z-10 focus:rounded focus:bg-surface focus:p-2">
        Skip to content
      </a>
      <header className="border-b border-line bg-surface">
        <div className="mx-auto flex max-w-6xl items-center gap-4 px-4 py-3">
          <NavLink to="/videos" className="text-lg font-semibold">
            Tríade
          </NavLink>
          <nav aria-label="Main" className="hidden flex-1 md:block">
            {nav}
          </nav>
          <div className="ml-auto flex items-center gap-2">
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
            <nav aria-label="Main">{nav}</nav>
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
      <main id="main" className="mx-auto max-w-6xl px-4 py-6 sm:py-8">
        <Outlet />
      </main>
    </div>
  );
}

/** Shown to a moderator who opens an admin-only page by its address. */
export function AdminOnlyNotice() {
  return <p className="text-sm text-muted">Only admins can open this page.</p>;
}
