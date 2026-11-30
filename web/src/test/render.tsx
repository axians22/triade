import { render } from '@testing-library/react';
import { MemoryRouter } from 'react-router';
import { AppRoutes } from '../App.tsx';
import { AuthProvider } from '../auth/AuthContext.tsx';

/** The whole app (auth gate, layout, routes) at a given address. */
export function renderApp(path = '/') {
  return render(
    <AuthProvider>
      <MemoryRouter initialEntries={[path]}>
        <AppRoutes />
      </MemoryRouter>
    </AuthProvider>,
  );
}
