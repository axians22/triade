import { act, fireEvent, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { browser } from '../lib/browser.ts';
import { mockApi, type MockHandler } from '../test/api-mock.ts';
import { CHANNEL_ID, channelPage, unconnected, video, VIDEO_ID } from '../test/fixtures.ts';
import { renderApp } from '../test/render.tsx';
import { channelState, connectionFailed } from './channels/channel-state.ts';

const empty = { items: [], total: 0, page: 1, pageSize: 10 };
const open = (over: Record<string, unknown> = {}) => ({ ...unconnected(over), references: { sources: [], videos: 0 } });
const routes = (over: Record<string, MockHandler> = {}): Record<string, MockHandler> => ({
  'GET /channels': { body: channelPage([unconnected()]) },
  'GET /channels/:id': { body: open() },
  'GET /channels/:id/next-video': { body: { blocked: null, outliersLeft: 2 } },
  'GET /videos': { body: empty },
  ...over,
});

afterEach(() => vi.useRealTimers());

describe('A channel without a YouTube account', () => {
  it('is not connected, and not a failed connection', () => {
    const row = { active: true, connected: false, tokenState: null };
    expect(channelState(row)).toEqual({ tone: 'warn', label: 'Connect YouTube' });
    expect(connectionFailed(row)).toBe(false);
  });

  it('shows no token on Settings, and offers to connect', async () => {
    const assign = vi.spyOn(browser, 'assign').mockImplementation(() => undefined);
    const calls = mockApi(routes({ 'GET /channels/:id': { body: open({ language: 'es' }) }, 'POST /channels/:id/connect': { body: { url: 'https://accounts.google.com/x' } } }));
    renderApp(`/channels/${CHANNEL_ID}/settings`);
    expect(await screen.findByRole('heading', { name: 'Not connected to YouTube yet' })).toBeInTheDocument();
    for (const name of ['Reconnect', 'Disconnect']) expect(screen.queryByRole('button', { name })).not.toBeInTheDocument();
    expect(screen.queryByText(/Expires|connected \d/)).not.toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Create identity' })).toBeInTheDocument();
    expect(screen.getByLabelText('Channel voice')).toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: 'Connect channel' }));
    await vi.waitFor(() => expect(assign).toHaveBeenCalled());
    expect(calls.find((c) => c.method === 'POST')?.path).toBe(`/channels/${CHANNEL_ID}/connect`);
  });

  it('changes its language, or says why it no longer can', async () => {
    let language = 'en';
    let full = false;
    const calls = mockApi(
      routes({
        'GET /channels/:id': () => ({ body: open({ language }) }),
        'PATCH /channels/:id': (req) => {
          if (full) return { status: 409, body: { error: 'invalid_state' } };
          language = (req.body as { language: string }).language;
          return { body: unconnected({ language }) };
        },
      }),
    );
    renderApp(`/channels/${CHANNEL_ID}/settings`);
    const select = await screen.findByLabelText('Language of the videos');
    const change = screen.getByRole('button', { name: 'Change language' });
    expect(change).toBeDisabled();
    await userEvent.selectOptions(select, 'fr');
    await userEvent.click(change);
    await waitFor(() => expect(screen.getByRole('button', { name: 'Change language' })).toBeDisabled());
    await waitFor(() => expect(screen.getByLabelText('Language of the videos')).toHaveValue('fr'));
    expect(calls.find((c) => c.method === 'PATCH')?.body).toEqual({ language: 'fr' });
    full = true;
    await userEvent.selectOptions(screen.getByLabelText('Language of the videos'), 'de');
    await userEvent.click(screen.getByRole('button', { name: 'Change language' }));
    expect(await screen.findByText(/can no longer change/)).toBeInTheDocument();
  });

  it('still offers YouTube in the wizard', async () => {
    mockApi(routes());
    renderApp(`/channels/new?channel=${CHANNEL_ID}&step=youtube`);
    expect(await screen.findByRole('button', { name: 'Connect channel' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Leave for later' })).toBeInTheDocument();
    expect(screen.queryByText(/Connected to/)).not.toBeInTheDocument();
  });

  it('says so in the list of channels and asks for no reconnection', async () => {
    mockApi(routes({ 'GET /channels': ({ query }) => ({ body: channelPage(query.get('attention') === 'true' ? [] : [unconnected({ language: 'pt-BR' })]) }) }));
    renderApp('/channels');
    expect(await screen.findByText('pt-BR · not on YouTube yet')).toBeInTheDocument();
    expect(screen.getByText('Connect YouTube')).toBeInTheDocument();
    expect(screen.queryByText('Needs you')).not.toBeInTheDocument();
  });
});

describe('Videos waiting for YouTube', () => {
  const waiting = video({ state: 'RENDERED', waitingForYoutube: true });

  it('shows them on the videos tab without polling, with a way to connect', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    const calls = mockApi(
      routes({
        'GET /videos': { body: { items: [waiting], total: 1, page: 1, pageSize: 10 } },
      }),
    );
    renderApp(`/channels/${CHANNEL_ID}`);
    expect(await screen.findByText('Waiting for YouTube')).toBeInTheDocument();
    expect(await screen.findByText('2 reference videos left to model.')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Connect it in Settings' })).toHaveAttribute('href', `/channels/${CHANNEL_ID}/settings`);
    const reads = () => calls.filter((c) => c.path.startsWith('/videos')).length;
    const before = reads();
    await act(() => vi.advanceTimersByTimeAsync(20_000));
    expect(reads()).toBe(before);
  });

  it('cancels a ready video from its page', async () => {
    vi.spyOn(window, 'confirm').mockReturnValue(true);
    const calls = mockApi(routes({ 'GET /videos/:id': { body: waiting }, 'POST /videos/:id/cancel': { body: video({ state: 'CANCELLED' }) } }));
    renderApp(`/videos/${VIDEO_ID}`);
    expect(await screen.findByText(/posted automatically \(private\) once YouTube is connected/)).toBeInTheDocument();
    expect(screen.queryByText(/Refreshing every few seconds/)).not.toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: 'Cancel video' }));
    expect(await screen.findByText('Cancelled')).toBeInTheDocument();
    expect(calls.some((c) => c.method === 'POST')).toBe(true);
  });

  it('plays and offers the rendered MP4, and says when the file is gone', async () => {
    mockApi(routes({ 'GET /videos/:id': { body: video({ state: 'RENDERED', waitingForYoutube: true, hasFile: true, title: 'Respire' }) } }));
    renderApp(`/videos/${VIDEO_ID}`);
    const player = await screen.findByLabelText('Respire', { selector: 'video' });
    expect(player).toHaveAttribute('src', `/api/videos/${VIDEO_ID}/file`);
    expect(screen.getByRole('link', { name: 'Download the MP4' })).toHaveAttribute('href', `/api/videos/${VIDEO_ID}/file`);
    fireEvent.error(player);
    expect(screen.getByText('The video file is not available any more.')).toBeInTheDocument();
  });

  it('shows no player before there is a file', async () => {
    mockApi(routes({ 'GET /videos/:id': { body: video({ state: 'RENDERING' }) } }));
    renderApp(`/videos/${VIDEO_ID}`);
    await screen.findByRole('heading', { name: 'Script' });
    expect(screen.queryByRole('link', { name: 'Download the MP4' })).not.toBeInTheDocument();
  });

  it('lets a topic be asked of an unconnected channel', async () => {
    mockApi(routes());
    renderApp('/videos/new');
    const select = await screen.findByLabelText('Channel');
    expect(within(select).getByRole('option', { name: /not on YouTube yet/ })).toBeInTheDocument();
    expect(screen.getByText(/the video is made now and posted once it is/)).toBeInTheDocument();
  });
});
