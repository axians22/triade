import '@testing-library/jest-dom/vitest';
import { cleanup, configure } from '@testing-library/react';
import { afterEach, vi } from 'vitest';

// A cold first render (module transform, jsdom) can take over a second: findBy waits up to 5 s.
configure({ asyncUtilTimeout: 5000 });

afterEach(() => {
  vi.restoreAllMocks();
  cleanup();
  vi.unstubAllGlobals();
  vi.useRealTimers();
  if (typeof document === 'undefined') return; // node environment (server/ specs)
  document.documentElement.removeAttribute('data-theme');
  try {
    localStorage.clear();
  } catch {
    // no storage
  }
});
