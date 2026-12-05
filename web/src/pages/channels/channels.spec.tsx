import { screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { browser } from '../../lib/browser.ts';
import { ADMIN, mockApi, type MockHandler, MODERATOR } from '../../test/api-mock.ts';
import { channel, channelScreen, NICHE_ID } from '../../test/fixtures.ts';
import { renderApp } from '../../test/render.tsx';
import { daysLeft } from './ChannelConnection.tsx';
import { channelState } from './channel-state.ts';

const SETTINGS_TAB = `/channels/${NICHE_ID}/settings`;
/** The YouTube card of the settings tab: other cards have a Language field of their own. */
const youtubeCard = async () => within((await screen.findByRole('heading', { name: 'YouTube' })).closest('section')!);
const routes = (over: Record<string, MockHandler> = {}, user: unknown = ADMIN): Record<string, MockHandler> => ({
  'GET /auth/me': { body: { user } },
  ...channelScreen(),
  'GET /channels': { body: [] },
  ...over,
});

describe('YouTube account of a channel', () => {
  it('counts days left', () => {
    const now = Date.parse('2026-11-30T00:00:00Z');
    expect(daysLeft('2026-12-02T00:00:00Z', now)).toBe(2);
    expect(daysLeft('2026-12-01T12:00:00Z', now)).toBe(2);
    expect(daysLeft('2026-11-29T00:00:00Z', now)).toBeLessThan(0);
  });

  it('says the state of a connection in two words', () => {
    expect(channelState(null).label).toBe('Connect YouTube');
    expect(channelState({ connected: true, active: false, tokenState: 'connected' }).label).toBe('Disconnected');
    expect(channelState({ connected: true, active: true, tokenState: 'connected' }).label).toBe('Connected');
    expect(channelState({ connected: true, active: true, tokenState: 'expiring' }).label).toBe('Reconnect');
    for (const tokenState of ['expired', 'error'] as const) expect(channelState({ connected: true, active: true, tokenState })).toEqual({ tone: 'danger', label: 'Connection failed' });
  });

  it.each(['expired', 'error'])('warns in red on the Settings tab when the connection is %s, from any tab', async (tokenState) => {
    mockApi(routes({ 'GET /channels': { body: [channel({ tokenState })] }, 'GET /automation': { body: { mode: 'direct', channels: [], ideas: [] } }, 'GET /videos': { body: { items: [], total: 0, page: 1, pageSize: 10 } } }));
    renderApp(`/channels/${NICHE_ID}`);
    const tabs = within(await screen.findByRole('navigation', { name: 'Channel' }));
    expect(tabs.getByRole('link', { name: /Settings.*YouTube failed/ })).toHaveClass('text-danger');
  });

  it.each([{ tokenState: 'expiring' }, { active: false, tokenState: 'expired' }])('leaves the tabs alone for %o', async (over) => {
    mockApi(routes({ 'GET /channels': { body: [channel(over)] } }));
    renderApp(SETTINGS_TAB);
    const tabs = within(await screen.findByRole('navigation', { name: 'Channel' }));
    expect(tabs.getByRole('link', { name: 'Settings' })).not.toHaveClass('text-danger');  });

  it('shows state and expiry and warns before it; a moderator only looks', async () => {
    mockApi(routes({ 'GET /channels': { body: [channel({ tokenState: 'expiring', expiresAt: new Date(Date.now() + 1.5 * 86_400_000).toISOString() })] } }, MODERATOR));
    renderApp(SETTINGS_TAB);
    const row = (await screen.findByRole('heading', { name: 'Inventions EN on YouTube' })).closest('li')!;
    expect(within(row).getByText('Expiring soon')).toBeInTheDocument();
    expect(within(row).getByText('Expires in 2 days')).toBeInTheDocument();
    expect(within(row).getByText(/Reconnect to keep uploading/)).toBeInTheDocument();
    for (const name of ['Connect channel', 'Disconnect', 'Reconnect', 'Save', 'Delete channel']) expect(screen.queryByRole('button', { name })).not.toBeInTheDocument();
  });

  it('connects with a language, then redirects to Google', async () => {
    const assign = vi.spyOn(browser, 'assign').mockImplementation(() => undefined);
    const calls = mockApi(routes({ 'POST /channels/connect': { body: { url: 'https://accounts.google.com/o/oauth2/v2/auth?state=abc' } } }));
    renderApp(SETTINGS_TAB);
    const box = await youtubeCard();
    await userEvent.click(box.getByRole('button', { name: 'Connect channel' }));
    expect(box.getByText('A language tag such as en, es or pt-BR.')).toBeInTheDocument();
    await userEvent.type(box.getByLabelText('Language'), 'pt-BR');
    await userEvent.click(screen.getByRole('button', { name: 'Connect channel' }));
    await vi.waitFor(() => expect(assign).toHaveBeenCalledWith('https://accounts.google.com/o/oauth2/v2/auth?state=abc'));
    expect(calls.find((c) => c.method === 'POST')?.body).toEqual({ nicheId: NICHE_ID, language: 'pt-BR' });
  });

  it('shows channel_exists from the API', async () => {
    mockApi(routes({ 'POST /channels/connect': { status: 409, body: { error: 'channel_exists' } } }));
    renderApp(SETTINGS_TAB);
    await userEvent.type((await youtubeCard()).getByLabelText('Language'), 'en');
    await userEvent.click(screen.getByRole('button', { name: 'Connect channel' }));
    expect(await screen.findByText('This channel already has a connected YouTube account.')).toBeInTheDocument();
  });

  it('handles ?result= on the way back from Google', async () => {
    mockApi(routes({ 'GET /channels': { body: [channel()] } }));
    const first = renderApp(`${SETTINGS_TAB}?result=connected`);
    expect(await screen.findByText('YouTube account connected.')).toBeInTheDocument();
    first.unmount();
    renderApp(`${SETTINGS_TAB}?result=error&reason=no_refresh_token`);
    expect(await screen.findByText('The YouTube account was not connected')).toBeInTheDocument();
    expect(screen.getByText(/did not send a refresh token/)).toBeInTheDocument();
  });

  it('disconnects, offers to connect again and reconnects', async () => {
    const assign = vi.spyOn(browser, 'assign').mockImplementation(() => undefined);
    let list = [channel()];
    const calls = mockApi(
      routes({
        'GET /channels': () => ({ body: list }),
        'DELETE /channels/:id': () => {
          list = [channel({ active: false, tokenState: 'expired' })];
          return { status: 204 };
        },
        'POST /channels/:id/reconnect': { body: { url: 'https://accounts.google.com/reconnect' } },
      }),
    );
    vi.spyOn(window, 'confirm').mockReturnValue(true);
    renderApp(SETTINGS_TAB);
    expect(await screen.findByRole('heading', { name: 'Inventions EN on YouTube' })).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Connect channel' })).not.toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: 'Disconnect' }));
    expect(await screen.findByRole('button', { name: 'Connect channel' })).toBeInTheDocument();
    expect(calls.some((c) => c.method === 'DELETE')).toBe(true);
    await userEvent.click(screen.getByRole('button', { name: 'Reconnect' }));
    await vi.waitFor(() => expect(assign).toHaveBeenCalledWith('https://accounts.google.com/reconnect'));
  });
});
