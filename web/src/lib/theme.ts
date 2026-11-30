import { useCallback, useEffect, useState } from 'react';

/** `system` follows the OS (prefers-color-scheme); `light` and `dark` override it. */
export type Theme = 'system' | 'light' | 'dark';

const STORAGE_KEY = 'triade.theme';

function apply(theme: Theme): void {
  const root = document.documentElement;
  if (theme === 'system') root.removeAttribute('data-theme');
  else root.setAttribute('data-theme', theme);
}

export function readSavedTheme(): Theme {
  try {
    const value = localStorage.getItem(STORAGE_KEY);
    if (value === 'light' || value === 'dark' || value === 'system') return value;
  } catch {
    // Storage blocked: follow the OS.
  }
  return 'system';
}

/** Applies the saved theme before React renders (main.tsx), so a dark choice does not flash white. */
export function applySavedTheme(): void {
  apply(readSavedTheme());
}

export function useTheme(): { theme: Theme; choose: (theme: Theme) => void } {
  const [theme, setTheme] = useState<Theme>(readSavedTheme);
  useEffect(() => {
    apply(theme);
    try {
      localStorage.setItem(STORAGE_KEY, theme);
    } catch {
      // Storage blocked: the choice lasts for this tab.
    }
  }, [theme]);
  const choose = useCallback((next: Theme) => setTheme(next), []);
  return { theme, choose };
}

/** What the page looks like now: the chosen theme, or the OS preference under `system`. */
export function resolvedTheme(): 'light' | 'dark' {
  const chosen = document.documentElement.getAttribute('data-theme');
  if (chosen === 'light' || chosen === 'dark') return chosen;
  return typeof window.matchMedia === 'function' && window.matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light';
}
