import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it } from 'vitest';
import { ADMIN, mockApi, MODERATOR } from '../test/api-mock.ts';
import { channel, NICHE_ID } from '../test/fixtures.ts';
import { renderApp } from '../test/render.tsx';

const mine = (over: Record<string, unknown> = {}) => channel({ title: 'Energia Instantane_a', nicheName: 'Motivation', displayName: 'Rapid Motivation Shorts', name: 'Rapid Motivation Shorts', ...over });
const routes = (user: unknown, c = mine()) => ({
  'GET /auth/me': { body: { user } },
  'GET /channels': { body: [c] },
  'GET /automation': { body: { mode: 'direct', channels: [], ideas: [] } },
  'GET /videos': { body: { items: [], total: 0, page: 1, pageSize: 10 } },
  'GET /niches': { body: [] },
});
const crumbs = async () => within(await screen.findByRole('navigation', { name: 'Breadcrumb' }));

describe('themes, channels and pages', () => {
  it('keeps old niche addresses working', async () => {
    mockApi(routes(ADMIN));
    renderApp('/niches');
    expect(await screen.findByRole('heading', { name: 'Themes', level: 1 })).toBeInTheDocument();
  });

  it('shows theme and channel in the trail, and opens the page of the channel', async () => {
    mockApi(routes(ADMIN));
    renderApp(`/channels/${channel().id}`);
    expect(await screen.findByRole('heading', { name: 'Rapid Motivation Shorts', level: 1 })).toBeInTheDocument();
    const trail = await crumbs();
    expect(trail.getAllByRole('listitem').map((li) => li.textContent?.replace('›', ''))).toEqual(['Themes', 'Motivationtheme', 'Rapid Motivation Shortschannel']);
    await userEvent.click(screen.getByRole('link', { name: 'Open page' }));
    expect(await screen.findByRole('heading', { name: 'Energia Instantane_a', level: 1 })).toBeInTheDocument();
    expect((await crumbs()).getAllByRole('listitem').at(-1)?.textContent).toBe('›Energia Instantane_apage');
  });

  it('renames the page, and clearing the name sends null', async () => {
    const calls = mockApi({ ...routes(ADMIN, mine({ pageName: 'Old name' })), 'PATCH /channels/:id': { body: mine() } });
    renderApp(`/channels/${channel().id}/page`);
    const field = await screen.findByLabelText('Name of the page');
    await userEvent.clear(field);
    await userEvent.type(field, '<b>');
    await userEvent.click(screen.getByRole('button', { name: 'Save name' }));
    expect(screen.getByText('Plain text, without < >.')).toBeInTheDocument();
    await userEvent.clear(field);
    await userEvent.click(screen.getByRole('button', { name: 'Save name' }));
    await waitFor(() => expect(calls.find((c) => c.method === 'PATCH')?.body).toEqual({ pageName: null }));
    expect(await screen.findByText('Saved.')).toBeInTheDocument();
  });

  it('still says it saved after the new name comes back from the server', async () => {
    let name = 'Old name';
    mockApi({
      ...routes(ADMIN),
      'GET /channels': () => ({ body: [mine({ pageName: name })] }),
      'PATCH /channels/:id': () => {
        name = 'New name';
        return { body: mine({ pageName: name }) };
      },
    });
    renderApp(`/channels/${channel().id}/page`);
    const field = await screen.findByLabelText('Name of the page');
    await userEvent.clear(field);
    await userEvent.type(field, 'New name');
    await userEvent.click(screen.getByRole('button', { name: 'Save name' }));
    expect(await screen.findByRole('heading', { name: 'New name', level: 1 })).toBeInTheDocument();
    expect(screen.getByText('Saved.')).toBeInTheDocument();
    expect(screen.getByLabelText('Name of the page')).toHaveValue('New name');
  });

  it('gives a moderator the page without the name form', async () => {
    mockApi(routes(MODERATOR));
    renderApp(`/channels/${channel().id}/page`);
    expect(await screen.findByRole('heading', { name: 'Energia Instantane_a', level: 1 })).toBeInTheDocument();
    expect(screen.queryByLabelText('Name of the page')).not.toBeInTheDocument();
    expect((await crumbs()).getByRole('link', { name: 'Motivation' })).toHaveAttribute('href', `/themes/${NICHE_ID}`);
  });
});
