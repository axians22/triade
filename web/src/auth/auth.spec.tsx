import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { ADMIN, mockApi, MODERATOR, PLAIN_USER } from '../test/api-mock.ts';
import { renderApp } from '../test/render.tsx';

const unauth = { status: 401, body: { error: 'unauthenticated' } };
const config = { body: { googleConfigured: true, googleClientId: 'client-123.apps.googleusercontent.com' } };

describe('sign-in and access', () => {
  it('shows the Google sign-in when signed out and renders the GIS button with the client id from /api/auth/config', async () => {
    const initialize = vi.fn<(o: { client_id: string }) => void>();
    const renderButton = vi.fn<() => void>();
    window.google = { accounts: { id: { initialize, renderButton } } };
    mockApi({ 'GET /auth/me': unauth, 'GET /auth/config': config, 'GET /setup/status': { body: { setupRequired: false } } });
    renderApp();
    expect(await screen.findByRole('heading', { name: 'Tríade' })).toBeInTheDocument();
    await waitFor(() => expect(initialize).toHaveBeenCalledWith(expect.objectContaining({ client_id: 'client-123.apps.googleusercontent.com' })));
    expect(renderButton).toHaveBeenCalled();
    expect(screen.queryByText(/First-time setup/)).not.toBeInTheDocument();
    delete window.google;
  });

  it('signs in with the Google credential and opens the panel for staff', async () => {
    let callback: ((r: { credential: string }) => void) | undefined;
    window.google = { accounts: { id: { initialize: (o) => (callback = o.callback), renderButton: vi.fn<() => void>() } } };
    const calls = mockApi({
      'GET /auth/me': unauth,
      'GET /auth/config': { body: { googleConfigured: true, googleClientId: 'other-client.apps.googleusercontent.com' } },
      'GET /setup/status': { body: { setupRequired: false } },
      'POST /auth/google': { body: { user: MODERATOR } },
    });
    renderApp();
    await waitFor(() => expect(callback).toBeDefined());
    callback!({ credential: 'google-id-token-xyz' });
    expect(await screen.findByRole('navigation', { name: 'Main' })).toBeInTheDocument();
    expect(calls.find((c) => c.method === 'POST')?.body).toEqual({ credential: 'google-id-token-xyz' });
    delete window.google;
  });

  it('says to set the Google client in Settings when it is missing and setup is closed', async () => {
    mockApi({ 'GET /auth/me': unauth, 'GET /auth/config': { body: { googleConfigured: false, googleClientId: null } }, 'GET /setup/status': { body: { setupRequired: false } } });
    renderApp();
    expect(await screen.findByText('Google sign-in is not set up')).toBeInTheDocument();
    expect(screen.getByText(/Settings › Google sign-in & YouTube/)).toBeInTheDocument();
    expect(screen.queryByLabelText('Setup code')).not.toBeInTheDocument();
  });

  describe('first-time setup without a Google client', () => {
    const setupOpen = {
      setupRequired: true,
      googleConfigured: false,
      javascriptOrigins: ['https://triade.example.com'],
      redirectUri: 'https://triade.example.com/api/channels/oauth/callback',
    };

    it('shows the values to register and saves the Google client with the setup code; then the Google button appears', async () => {
      const initialize = vi.fn<(o: { client_id: string }) => void>();
      window.google = { accounts: { id: { initialize, renderButton: vi.fn<() => void>() } } };
      let googleSaved = false;
      const calls = mockApi({
        'GET /auth/me': unauth,
        'GET /auth/config': () => ({ body: googleSaved ? { googleConfigured: true, googleClientId: '9-new.apps.googleusercontent.com' } : { googleConfigured: false, googleClientId: null } }),
        'GET /setup/status': () => ({ body: { ...setupOpen, googleConfigured: googleSaved } }),
        'POST /setup/google': (req) => {
          if ((req.body as { code: string }).code !== 'RIGHT-CODE') return { status: 403, body: { error: 'setup_code_invalid' } };
          googleSaved = true;
          return { body: { configured: true, clientId: '9-new.apps.googleusercontent.com', secretMasked: '••••4321' } };
        },
      });
      renderApp();
      expect(await screen.findByRole('heading', { name: 'Set up Google sign-in' })).toBeInTheDocument();
      expect(within(screen.getByRole('list', { name: 'Authorized JavaScript origins' })).getByText('https://triade.example.com')).toBeInTheDocument();
      expect(within(screen.getByRole('list', { name: 'Authorized redirect URI' })).getByText('https://triade.example.com/api/channels/oauth/callback')).toBeInTheDocument();

      // Checked before any request.
      await userEvent.click(screen.getByRole('button', { name: 'Save Google client' }));
      expect(await screen.findByText(/Enter the setup code/)).toBeInTheDocument();
      expect(calls.some((c) => c.method === 'POST')).toBe(false);

      await userEvent.type(screen.getByLabelText('Setup code'), 'WRONG');
      await userEvent.type(screen.getByLabelText('Client ID'), '9-new.apps.googleusercontent.com');
      await userEvent.type(screen.getByLabelText('Client secret'), 'GOCSPX-secret-4321');
      await userEvent.click(screen.getByRole('button', { name: 'Save Google client' }));
      expect(await screen.findByText(/setup code is not valid/)).toBeInTheDocument();

      await userEvent.clear(screen.getByLabelText('Setup code'));
      await userEvent.type(screen.getByLabelText('Setup code'), ' RIGHT-CODE ');
      await userEvent.click(screen.getByRole('button', { name: 'Save Google client' }));
      await waitFor(() => expect(initialize).toHaveBeenCalledWith(expect.objectContaining({ client_id: '9-new.apps.googleusercontent.com' })));
      expect(screen.getByText(/First-time setup/)).toBeInTheDocument();
      expect(screen.queryByRole('heading', { name: 'Set up Google sign-in' })).not.toBeInTheDocument();
      expect(calls.filter((c) => c.path === '/setup/google').at(-1)?.body).toEqual({
        code: 'RIGHT-CODE',
        clientId: '9-new.apps.googleusercontent.com',
        clientSecret: 'GOCSPX-secret-4321',
      });
      delete window.google;
    });
  });

  describe('local mode', () => {
    const LOCAL = { id: 'u-local', email: 'local@triade.local', name: 'Local admin', avatarUrl: null, role: 'admin', isAdmin: true, isStaff: true };

    it('opens the panel straight away, without sign-in or setup screens, with a "Local mode" badge and no sign-out', async () => {
      const calls = mockApi({
        'GET /auth/me': { body: { user: LOCAL } },
        'GET /auth/config': { body: { googleConfigured: false, googleClientId: null, localMode: true } },
        'GET /setup/status': { body: { setupRequired: true } },
      });
      renderApp('/');
      expect(await screen.findByRole('navigation', { name: 'Main' })).toBeInTheDocument();
      expect(screen.getByText('Local mode')).toBeInTheDocument();
      expect(screen.getByRole('link', { name: 'Settings' })).toBeInTheDocument();
      expect(screen.queryByRole('button', { name: 'Sign out' })).not.toBeInTheDocument();
      expect(screen.queryByText(/Sign in with your Google account/)).not.toBeInTheDocument();
      expect(screen.queryByLabelText('Setup code')).not.toBeInTheDocument();
      expect(calls.some((c) => c.path === '/setup/status')).toBe(false);
    });

    it('never shows the sign-in screen when the API is down: offers to try again', async () => {
      let up = false;
      mockApi({
        'GET /auth/me': () => (up ? { body: { user: LOCAL } } : { status: 503, body: { error: 'database_unavailable' } }),
        'GET /auth/config': { body: { googleConfigured: false, googleClientId: null, localMode: true } },
      });
      renderApp('/');
      expect(await screen.findByText('The API did not answer')).toBeInTheDocument();
      expect(screen.queryByText(/Sign in with your Google account/)).not.toBeInTheDocument();
      up = true;
      await userEvent.click(screen.getByRole('button', { name: 'Try again' }));
      expect(await screen.findByRole('navigation', { name: 'Main' })).toBeInTheDocument();
    });
  });

  it('shows no "Local mode" badge outside local mode', async () => {
    mockApi({ 'GET /auth/me': { body: { user: ADMIN } }, 'GET /auth/config': config });
    renderApp('/');
    expect(await screen.findByRole('button', { name: 'Sign out' })).toBeInTheDocument();
    expect(screen.queryByText('Local mode')).not.toBeInTheDocument();
  });

  it('shows "Waiting for access" to a plain user once setup is closed, and checks again', async () => {
    let me: object = PLAIN_USER;
    mockApi({ 'GET /auth/me': () => ({ body: { user: me } }), 'GET /setup/status': { body: { setupRequired: false } } });
    renderApp();
    expect(await screen.findByRole('heading', { name: 'Waiting for access' })).toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: 'Check again' }));
    expect(await screen.findByText(/Still waiting/)).toBeInTheDocument();
    me = MODERATOR;
    await userEvent.click(screen.getByRole('button', { name: 'Check again' }));
    expect(await screen.findByRole('navigation', { name: 'Main' })).toBeInTheDocument();
  });

  it('lets a plain user claim the first-admin setup code, and shows a wrong code', async () => {
    const calls = mockApi({
      'GET /auth/me': { body: { user: PLAIN_USER } },
      'GET /setup/status': { body: { setupRequired: true } },
      'POST /setup/claim': (req) =>
        (req.body as { code: string }).code === 'RIGHT-CODE' ? { body: { user: ADMIN } } : { status: 403, body: { error: 'setup_code_invalid' } },
    });
    renderApp();
    const input = await screen.findByLabelText('Setup code');
    await userEvent.type(input, 'wrong');
    await userEvent.click(screen.getByRole('button', { name: 'Become admin' }));
    expect(await screen.findByText(/setup code is not valid/)).toBeInTheDocument();
    expect(input).toHaveAttribute('aria-invalid', 'true');
    await userEvent.clear(input);
    await userEvent.type(input, ' RIGHT-CODE ');
    await userEvent.click(screen.getByRole('button', { name: 'Become admin' }));
    expect(await screen.findByRole('link', { name: 'Settings' })).toBeInTheDocument();
    expect(calls.filter((c) => c.path === '/setup/claim').at(-1)?.body).toEqual({ code: 'RIGHT-CODE' });
  });

  it('signs out', async () => {
    const calls = mockApi({ 'GET /auth/me': { body: { user: ADMIN } }, 'POST /auth/logout': { status: 204 }, 'GET /auth/config': config, 'GET /setup/status': { body: { setupRequired: false } } });
    renderApp('/');
    await userEvent.click(await screen.findByRole('button', { name: 'Sign out' }));
    expect(await screen.findByText(/Sign in with your Google account/)).toBeInTheDocument();
    expect(calls.some((c) => c.method === 'POST' && c.path === '/auth/logout')).toBe(true);
  });

  it('shows the short menu, with Users out of it', async () => {
    mockApi({ 'GET /auth/me': { body: { user: MODERATOR } } });
    renderApp('/');
    const menu = within(await screen.findByRole('navigation', { name: 'Main' }));
    expect(menu.getAllByRole('link').map((a) => a.textContent)).toEqual(['Home', 'Discovery', 'Niches']);
    expect(screen.getByRole('link', { name: 'Guide' })).toHaveAttribute('href', '/guide');
    expect(screen.getByRole('link', { name: 'Settings' })).toHaveAttribute('href', '/settings');
    expect(screen.queryByRole('link', { name: 'Users' })).not.toBeInTheDocument();
    expect(screen.queryByRole('link', { name: 'New video' })).not.toBeInTheDocument();
  });

  it('goes back to sign-in when any request answers 401', async () => {
    let signedIn = true;
    mockApi({ 'GET /auth/me': () => (signedIn ? { body: { user: ADMIN } } : unauth), 'GET /auth/config': config, 'GET /setup/status': { body: { setupRequired: false } } });
    const { api } = await import('../lib/api.ts');
    renderApp('/');
    await screen.findByRole('link', { name: 'Niches' });
    signedIn = false;
    await api('GET', '/auth/me').catch(() => undefined);
    expect(await screen.findByText(/Sign in with your Google account/)).toBeInTheDocument();
  });
});
