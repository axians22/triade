import { screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { browser } from '../../lib/browser.ts';
import { ADMIN, mockApi, MODERATOR } from '../../test/api-mock.ts';
import { channel, NICHE_ID } from '../../test/fixtures.ts';
import { renderApp } from '../../test/render.tsx';
import { daysLeft } from './ChannelsPage.tsx';

const niches = { body: [{ id: NICHE_ID, name: 'Inventions', slug: 'inventions', createdAt: '', northVersion: 1, languages: [] }] };

describe('Channels page', () => {
  it('counts days left', () => {
    const now = Date.parse('2026-11-30T00:00:00Z');
    expect(daysLeft('2026-12-02T00:00:00Z', now)).toBe(2);
    expect(daysLeft('2026-12-01T12:00:00Z', now)).toBe(2);
    expect(daysLeft('2026-11-29T00:00:00Z', now)).toBeLessThan(0);
  });

  it('lists channels with theme, language, state and expiry, and warns before the expiry', async () => {
    mockApi({
      'GET /auth/me': { body: { user: MODERATOR } },
      'GET /channels': {
        body: [
          channel(),
          channel({ id: 'c2', title: 'Inventos PT', language: 'pt-BR', tokenState: 'expiring', expiresAt: new Date(Date.now() + 1.5 * 86_400_000).toISOString() }),
          channel({ id: 'c3', title: 'Old', active: false, tokenState: 'expired' }),
        ],
      },
    });
    renderApp('/channels');
    const first = (await screen.findByRole('heading', { name: 'Inventions EN' })).closest('li')!;
    expect(within(first).getByText('Connected')).toBeInTheDocument();
    expect(within(first).getByText('Expires in 5 days')).toBeInTheDocument();
    expect(within(first).getByText(/Inventions · en/)).toBeInTheDocument();
    const second = screen.getByRole('heading', { name: 'Inventos PT' }).closest('li')!;
    expect(within(second).getByText('Expiring soon')).toBeInTheDocument();
    expect(within(second).getByText('Expires in 2 days')).toBeInTheDocument();
    expect(within(second).getByText(/Reconnect to keep uploading/)).toBeInTheDocument();
    expect(screen.getByText('Disconnected', { selector: 'span' })).toBeInTheDocument();
    // Moderators only look.
    expect(screen.queryByRole('button', { name: 'Connect channel' })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Disconnect' })).not.toBeInTheDocument();
  });

  it('connects a channel: theme + language, then redirects to Google', async () => {
    const assign = vi.spyOn(browser, 'assign').mockImplementation(() => undefined);
    const calls = mockApi({
      'GET /auth/me': { body: { user: ADMIN } },
      'GET /channels': { body: [] },
      'GET /niches': niches,
      'POST /channels/connect': { body: { url: 'https://accounts.google.com/o/oauth2/v2/auth?state=abc' } },
    });
    renderApp('/channels');
    await screen.findByRole('option', { name: 'Inventions' });
    await userEvent.click(screen.getByRole('button', { name: 'Connect channel' }));
    expect(screen.getByText(/language tag/)).toBeInTheDocument();
    await userEvent.type(screen.getByLabelText('Language'), 'pt-BR');
    await userEvent.click(screen.getByRole('button', { name: 'Connect channel' }));
    await vi.waitFor(() => expect(assign).toHaveBeenCalledWith('https://accounts.google.com/o/oauth2/v2/auth?state=abc'));
    expect(calls.find((c) => c.method === 'POST')?.body).toEqual({ nicheId: NICHE_ID, language: 'pt-BR' });
  });

  it('shows channel_exists from the API', async () => {
    mockApi({
      'GET /auth/me': { body: { user: ADMIN } },
      'GET /channels': { body: [] },
      'GET /niches': niches,
      'POST /channels/connect': { status: 409, body: { error: 'channel_exists' } },
    });
    renderApp('/channels');
    await screen.findByRole('option', { name: 'Inventions' });
    await userEvent.type(screen.getByLabelText('Language'), 'en');
    await userEvent.click(screen.getByRole('button', { name: 'Connect channel' }));
    expect(await screen.findByText(/already has a connected channel/)).toBeInTheDocument();
  });

  it('handles ?result= on the way back from Google', async () => {
    mockApi({ 'GET /auth/me': { body: { user: ADMIN } }, 'GET /channels': { body: [channel()] }, 'GET /niches': niches });
    renderApp('/channels?result=connected');
    expect(await screen.findByText('Channel connected.')).toBeInTheDocument();
  });

  it('explains a failed connection', async () => {
    mockApi({ 'GET /auth/me': { body: { user: ADMIN } }, 'GET /channels': { body: [] }, 'GET /niches': niches });
    renderApp('/channels?result=error&reason=no_refresh_token');
    expect(await screen.findByText('The channel was not connected')).toBeInTheDocument();
    expect(screen.getByText(/did not send a refresh token/)).toBeInTheDocument();
  });

  it('disconnects and reconnects', async () => {
    const assign = vi.spyOn(browser, 'assign').mockImplementation(() => undefined);
    let list = [channel()];
    const calls = mockApi({
      'GET /auth/me': { body: { user: ADMIN } },
      'GET /channels': () => ({ body: list }),
      'GET /niches': niches,
      'DELETE /channels/:id': () => {
        list = [channel({ active: false, tokenState: 'expired' })];
        return { status: 204 };
      },
      'POST /channels/:id/reconnect': { body: { url: 'https://accounts.google.com/reconnect' } },
    });
    vi.spyOn(window, 'confirm').mockReturnValue(true);
    renderApp('/channels');
    await userEvent.click(await screen.findByRole('button', { name: 'Disconnect' }));
    expect(await screen.findByText('Disconnected', { selector: 'span' })).toBeInTheDocument();
    expect(calls.some((c) => c.method === 'DELETE')).toBe(true);
    await userEvent.click(screen.getByRole('button', { name: 'Reconnect' }));
    await vi.waitFor(() => expect(assign).toHaveBeenCalledWith('https://accounts.google.com/reconnect'));
  });
});
