import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { ADMIN, mockApi, MODERATOR } from '../test/api-mock.ts';
import { SETTINGS } from '../test/fixtures.ts';
import { renderApp } from '../test/render.tsx';

const users = [
  { id: ADMIN.id, email: ADMIN.email, name: ADMIN.name, avatarUrl: null, role: 'admin', createdAt: '2026-11-29T10:00:00Z', lastLoginAt: '2026-11-30T10:00:00Z' },
  { id: 'u-2', email: 'new@example.com', name: null, avatarUrl: null, role: 'user', createdAt: '2026-11-29T11:00:00Z', lastLoginAt: null },
];

const settings = { 'GET /admin/settings': { body: SETTINGS }, 'GET /settings/video': { body: SETTINGS }, 'GET /admin/keys': { body: [] } };

describe('Users, a tab of Settings', () => {
  it('lists users, searches and changes a role', async () => {
    const calls = mockApi({
      ...settings,
      'GET /auth/me': { body: { user: ADMIN } },
      'GET /admin/users': (req) => ({ body: { users: req.query.get('query') ? [users[1]] : users, total: 2, page: 1, pageSize: 25 } }),
      'PATCH /admin/users/:id': (req, p) => ({ body: { user: { ...users.find((u) => u.id === p.id), role: (req.body as { role: string }).role } } }),
    });
    // The old address still works: it opens the tab.
    renderApp('/users');
    const role = await screen.findByLabelText('Role of new@example.com');
    expect(screen.getByRole('tab', { name: 'Users' })).toHaveAttribute('aria-selected', 'true');
    await userEvent.selectOptions(role, 'moderator');
    expect(await screen.findByDisplayValue('Moderator')).toBeInTheDocument();
    expect(calls.find((c) => c.method === 'PATCH')).toMatchObject({ path: '/admin/users/u-2', body: { role: 'moderator' } });

    await userEvent.type(screen.getByLabelText('Search users'), 'new');
    await userEvent.click(screen.getByRole('button', { name: 'Search' }));
    await waitFor(() => expect(screen.queryByLabelText(`Role of ${ADMIN.email}`)).not.toBeInTheDocument());
    expect(calls.some((c) => c.path.includes('query=new'))).toBe(true);
  });

  it('shows the last-admin error and keeps the role', async () => {
    mockApi({
      ...settings,
      'GET /auth/me': { body: { user: ADMIN } },
      'GET /admin/users': { body: { users, total: 2, page: 1, pageSize: 25 } },
      'PATCH /admin/users/:id': { status: 409, body: { error: 'last_admin', message: 'x' } },
    });
    renderApp('/settings?tab=users');
    const row = (await screen.findByLabelText(`Role of ${ADMIN.email}`)).closest('li')!;
    await userEvent.selectOptions(within(row).getByLabelText(`Role of ${ADMIN.email}`), 'moderator');
    expect(await within(row).findByText(/at least one admin/)).toBeInTheDocument();
    expect(within(row).getByLabelText(`Role of ${ADMIN.email}`)).toHaveValue('admin');
  });

  it('is closed to moderators', async () => {
    const calls = mockApi({ ...settings, 'GET /auth/me': { body: { user: MODERATOR } } });
    renderApp('/users');
    expect(await screen.findByRole('heading', { name: 'Settings' })).toBeInTheDocument();
    expect(screen.queryByRole('tab', { name: 'Users' })).not.toBeInTheDocument();
    expect(calls.some((c) => c.path.startsWith('/admin/users'))).toBe(false);
  });
});
