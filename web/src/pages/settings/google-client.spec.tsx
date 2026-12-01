import { screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { ADMIN, mockApi, MODERATOR } from '../../test/api-mock.ts';
import { SETTINGS } from '../../test/fixtures.ts';
import { renderApp } from '../../test/render.tsx';

const REGISTRATION = { javascriptOrigins: ['http://127.0.0.1:8180', 'http://localhost:8180'], redirectUri: 'http://127.0.0.1:8180/api/channels/oauth/callback' };
const NOT_SET = { configured: false, clientId: null, secretMasked: null, ...REGISTRATION };
const SAVED = { configured: true, clientId: '42-x.apps.googleusercontent.com', secretMasked: '••••9876', ...REGISTRATION };

function section() {
  return screen.findByRole('heading', { name: 'Google sign-in & YouTube' }).then((h) => h.closest('div') as HTMLElement);
}

describe('Settings › Google sign-in & YouTube', () => {
  it('shows what to register in Google Cloud, validates, saves the client and never shows the secret again', async () => {
    const calls = mockApi({
      'GET /auth/me': { body: { user: ADMIN } },
      'GET /admin/settings': { body: SETTINGS },
      'GET /admin/keys': { body: [] },
      'GET /admin/google-client': { body: NOT_SET },
      'PUT /admin/google-client': (req) => ({ body: { ...SAVED, clientId: (req.body as { clientId: string }).clientId } }),
    });
    renderApp('/settings?tab=google');
    const box = await section();
    expect(await within(box).findByText('Not set')).toBeInTheDocument();
    const origins = within(box).getByRole('list', { name: 'Authorized JavaScript origins' });
    expect(within(origins).getByText('http://127.0.0.1:8180')).toBeInTheDocument();
    expect(within(origins).getByText('http://localhost:8180')).toBeInTheDocument();
    expect(within(box).getByText('http://127.0.0.1:8180/api/channels/oauth/callback')).toBeInTheDocument();

    await userEvent.click(within(box).getByRole('button', { name: 'Save Google client' }));
    expect(await within(box).findByText(/ends in \.apps\.googleusercontent\.com/)).toBeInTheDocument();
    expect(within(box).getByText(/whole client secret/)).toBeInTheDocument();
    expect(calls.some((c) => c.method === 'PUT')).toBe(false);

    await userEvent.type(within(box).getByLabelText('Client ID'), ' 42-x.apps.googleusercontent.com ');
    const secret = within(box).getByLabelText('Client secret');
    expect(secret).toHaveAttribute('type', 'password');
    await userEvent.type(secret, 'GOCSPX-abc-9876');
    await userEvent.click(within(box).getByRole('button', { name: 'Save Google client' }));
    expect(await within(box).findByText('Google client saved.')).toBeInTheDocument();
    expect(within(box).getByText('Saved: secret ••••9876')).toBeInTheDocument();
    expect(within(box).getByLabelText(/Client secret/)).toHaveValue('');
    expect(calls.find((c) => c.method === 'PUT')?.body).toEqual({ clientId: '42-x.apps.googleusercontent.com', clientSecret: 'GOCSPX-abc-9876' });
    expect(within(box).getByRole('button', { name: 'Replace Google client' })).toBeInTheDocument();
  });

  it('removes the client after confirmation', async () => {
    vi.spyOn(window, 'confirm').mockReturnValue(true);
    const calls = mockApi({
      'GET /auth/me': { body: { user: ADMIN } },
      'GET /admin/settings': { body: SETTINGS },
      'GET /admin/keys': { body: [] },
      'GET /admin/google-client': { body: SAVED },
      'DELETE /admin/google-client': { status: 204 },
    });
    renderApp('/settings?tab=google');
    const box = await section();
    expect(await within(box).findByText('Saved: secret ••••9876')).toBeInTheDocument();
    expect(within(box).getByLabelText('Client ID')).toHaveValue('42-x.apps.googleusercontent.com');
    await userEvent.click(within(box).getByRole('button', { name: 'Remove' }));
    expect(await within(box).findByText('Not set')).toBeInTheDocument();
    expect(calls.some((c) => c.method === 'DELETE' && c.path === '/admin/google-client')).toBe(true);
    vi.restoreAllMocks();
  });

  it('is not shown to moderators', async () => {
    const calls = mockApi({ 'GET /auth/me': { body: { user: MODERATOR } }, 'GET /settings/video': { body: SETTINGS } });
    renderApp('/settings');
    expect(await screen.findByRole('heading', { name: 'Settings' })).toBeInTheDocument();
    expect(screen.queryByRole('heading', { name: 'Google sign-in & YouTube' })).not.toBeInTheDocument();
    expect(calls.some((c) => c.path === '/admin/google-client')).toBe(false);
  });
});
