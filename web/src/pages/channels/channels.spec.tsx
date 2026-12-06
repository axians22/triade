import { screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { browser } from '../../lib/browser.ts';
import { mockApi, type MockHandler } from '../../test/api-mock.ts';
import { CHANNEL_ID, channelPage, detail, unconnected } from '../../test/fixtures.ts';
import { renderApp } from '../../test/render.tsx';
import { daysLeft } from './ChannelConnection.tsx';
import { channelState } from './channel-state.ts';
import { ABOUT_MAX, validateText } from './ChannelTextForm.tsx';

const SETTINGS_TAB = `/channels/${CHANNEL_ID}/settings`;
const routes = (over: Record<string, MockHandler> = {}): Record<string, MockHandler> => ({
  'GET /channels/:id': { body: detail() },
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
    expect(channelState({ connected: false, active: true, tokenState: null }).label).toBe('Connect YouTube');
    expect(channelState({ connected: true, active: false, tokenState: 'connected' }).label).toBe('Disconnected');
    expect(channelState({ connected: true, active: true, tokenState: 'connected' }).label).toBe('Connected');
    expect(channelState({ connected: true, active: true, tokenState: 'expiring' }).label).toBe('Reconnect');
    for (const tokenState of ['expired', 'error'] as const) expect(channelState({ connected: true, active: true, tokenState })).toEqual({ tone: 'danger', label: 'Connection failed' });
  });

  it.each(['expired', 'error'])('warns in red on the Settings tab when the connection is %s, from any tab', async (tokenState) => {
    mockApi(routes({ 'GET /channels/:id': { body: detail({ tokenState }) }, 'GET /videos': { body: { items: [], total: 0, page: 1, pageSize: 10 } } }));
    renderApp(`/channels/${CHANNEL_ID}`);
    const tabs = within(await screen.findByRole('navigation', { name: 'Channel' }));
    expect(tabs.getByRole('link', { name: /Settings.*YouTube failed/ })).toHaveClass('text-danger');
  });

  it.each([{ tokenState: 'expiring' }, { active: false, tokenState: 'expired' }])('leaves the tabs alone for %o', async (over) => {
    mockApi(routes({ 'GET /channels/:id': { body: detail(over) } }));
    renderApp(SETTINGS_TAB);
    const tabs = within(await screen.findByRole('navigation', { name: 'Channel' }));
    expect(tabs.getByRole('link', { name: 'Settings' })).not.toHaveClass('text-danger');
  });

  it('shows state and expiry and warns before it', async () => {
    mockApi(routes({ 'GET /channels/:id': { body: detail({ tokenState: 'expiring', expiresAt: new Date(Date.now() + 1.5 * 86_400_000).toISOString() }) } }));
    renderApp(SETTINGS_TAB);
    const row = (await screen.findByRole('heading', { name: 'Inventions EN on YouTube' })).closest('section')!;
    expect(within(row).getByText('Expiring soon')).toBeInTheDocument();
    expect(within(row).getByText('Expires in 2 days')).toBeInTheDocument();
    expect(within(row).getByText(/Reconnect to keep uploading/)).toBeInTheDocument();
  });

  it('starts Google’s consent for the channel', async () => {
    const assign = vi.spyOn(browser, 'assign').mockImplementation(() => undefined);
    const calls = mockApi(routes({ 'GET /channels/:id': { body: { ...unconnected(), references: { sources: [], videos: 0 } } }, 'POST /channels/:id/connect': { body: { url: 'https://accounts.google.com/o/oauth2/v2/auth?state=abc' } } }));
    renderApp(SETTINGS_TAB);
    await userEvent.click(await screen.findByRole('button', { name: 'Connect channel' }));
    await vi.waitFor(() => expect(assign).toHaveBeenCalledWith('https://accounts.google.com/o/oauth2/v2/auth?state=abc'));
    expect(calls.find((c) => c.method === 'POST')?.path).toBe(`/channels/${CHANNEL_ID}/connect`);
  });

  it('says why a connection cannot start', async () => {
    mockApi(routes({ 'GET /channels/:id': { body: { ...unconnected(), references: { sources: [], videos: 0 } } }, 'POST /channels/:id/connect': { status: 409, body: { error: 'wrong_address', message: 'Open the panel at its public address.' } } }));
    renderApp(SETTINGS_TAB);
    await userEvent.click(await screen.findByRole('button', { name: 'Connect channel' }));
    expect(await screen.findByRole('alert')).toBeInTheDocument();
  });

  it('handles ?result= on the way back from Google', async () => {
    mockApi(routes());
    const first = renderApp(`${SETTINGS_TAB}?result=connected`);
    expect(await screen.findByText('YouTube account connected.')).toBeInTheDocument();
    first.unmount();
    renderApp(`${SETTINGS_TAB}?result=error&reason=no_refresh_token`);
    expect(await screen.findByText('The YouTube account was not connected')).toBeInTheDocument();
    expect(screen.getByText(/did not send a refresh token/)).toBeInTheDocument();
  });

  it('disconnects and reconnects the same channel', async () => {
    const assign = vi.spyOn(browser, 'assign').mockImplementation(() => undefined);
    let current = detail();
    const calls = mockApi(
      routes({
        'GET /channels/:id': () => ({ body: current }),
        'DELETE /channels/:id/youtube': () => {
          current = detail({ active: false, tokenState: 'expired' });
          return { status: 204 };
        },
        'POST /channels/:id/connect': { body: { url: 'https://accounts.google.com/reconnect' } },
      }),
    );
    vi.spyOn(window, 'confirm').mockReturnValue(true);
    renderApp(SETTINGS_TAB);
    expect(await screen.findByRole('heading', { name: 'Inventions EN on YouTube' })).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Connect channel' })).not.toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: 'Disconnect' }));
    await vi.waitFor(() => expect(screen.queryByRole('button', { name: 'Disconnect' })).not.toBeInTheDocument());
    expect(calls.find((c) => c.method === 'DELETE')?.path).toBe(`/channels/${CHANNEL_ID}/youtube`);
    await userEvent.click(screen.getByRole('button', { name: 'Reconnect' }));
    await vi.waitFor(() => expect(assign).toHaveBeenCalledWith('https://accounts.google.com/reconnect'));
  });
});

describe('Name and text of a channel', () => {
  it('saves the name', async () => {
    const calls = mockApi(routes({ 'PATCH /channels/:id': (req) => ({ body: detail(req.body as object as Record<string, unknown>) }) }));
    renderApp(SETTINGS_TAB);
    const name = await screen.findByLabelText('Name of the channel');
    await userEvent.clear(name);
    await userEvent.click(screen.getByRole('button', { name: 'Save name' }));
    expect(screen.getByText('Required.')).toBeInTheDocument();
    await userEvent.type(name, 'Cosmos');
    await userEvent.click(screen.getByRole('button', { name: 'Save name' }));
    expect(await screen.findByRole('heading', { name: 'Cosmos', level: 1 })).toBeInTheDocument();
    expect(calls.find((c) => c.method === 'PATCH')?.body).toEqual({ name: 'Cosmos' });
  });

  it('saves the text and the length, checked before anything is sent', async () => {
    const calls = mockApi(routes({ 'PATCH /channels/:id': (req) => ({ body: detail(req.body as object as Record<string, unknown>) }) }));
    renderApp(SETTINGS_TAB);
    const from = await screen.findByLabelText('Video length: from (minutes)');
    await userEvent.clear(from);
    await userEvent.type(from, '20');
    await userEvent.click(screen.getByRole('button', { name: 'Save' }));
    expect(screen.getByText('Not more than the maximum.')).toBeInTheDocument();
    expect(calls.some((c) => c.method === 'PATCH')).toBe(false);
    await userEvent.clear(from);
    await userEvent.type(from, '9');
    const about = screen.getByLabelText('About the channel');
    await userEvent.clear(about);
    await userEvent.type(about, ' Rome, for the curious. ');
    await userEvent.click(screen.getByRole('button', { name: 'Save' }));
    expect(await screen.findByText('Saved.')).toBeInTheDocument();
    expect(calls.find((c) => c.method === 'PATCH')?.body).toEqual({ about: 'Rome, for the curious.', durationMinMinutes: 9, durationMaxMinutes: 12 });
  });

  it('checks the limits of the text like the API does', () => {
    expect(validateText({ about: '', durationMinMinutes: '1', durationMaxMinutes: '180' })).toEqual({});
    expect(validateText({ about: 'a'.repeat(ABOUT_MAX + 1), durationMinMinutes: '0', durationMaxMinutes: '181' })).toEqual({
      about: 'At most 12,000 characters.',
      durationMinMinutes: 'A whole number from 1 to 180.',
      durationMaxMinutes: 'A whole number from 1 to 180.',
    });
  });

  it('shows API field errors on the field, and why a channel cannot be deleted', async () => {
    mockApi(
      routes({
        'PATCH /channels/:id': { status: 400, body: { error: 'validation_failed', details: [{ path: 'about', message: 'Too long' }] } },
        'DELETE /channels/:id': { status: 409, body: { error: 'channel_in_use' } },
      }),
    );
    vi.spyOn(window, 'confirm').mockReturnValue(true);
    renderApp(SETTINGS_TAB);
    await userEvent.click(await screen.findByRole('button', { name: 'Save' }));
    expect(await screen.findByText('Too long')).toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: 'Delete channel' }));
    expect(await screen.findByText(/still has/)).toBeInTheDocument();
    expect(screen.getByRole('heading', { name: 'Inventions', level: 1 })).toBeInTheDocument();
  });

  it('deletes a channel and goes back to the list', async () => {
    const confirm = vi.spyOn(window, 'confirm').mockReturnValue(true);
    const calls = mockApi(routes({ 'DELETE /channels/:id': { status: 204 }, 'GET /channels': { body: channelPage([]) } }));
    renderApp(SETTINGS_TAB);
    await userEvent.click(await screen.findByRole('button', { name: 'Delete channel' }));
    expect(await screen.findByRole('heading', { name: 'Channels', level: 1 })).toBeInTheDocument();
    expect(confirm).toHaveBeenCalledWith('Delete the channel “Inventions”?');
    expect(calls.some((c) => c.method === 'DELETE' && c.path === `/channels/${CHANNEL_ID}`)).toBe(true);
  });
});
