import { act, fireEvent, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { browser } from '../lib/browser.ts';
import { ADMIN, mockApi, type MockHandler, MODERATOR } from '../test/api-mock.ts';
import { channelScreen, NICHE_ID, unconnected, video, VIDEO_ID } from '../test/fixtures.ts';
import { renderApp } from '../test/render.tsx';
import { channelState, connectionFailed } from './channels/channel-state.ts';

const NAMES = { channelNameIdeas: [{ language: 'en-IN', names: [], chosen: null, createdAt: '2026-11-29T12:00:00.000Z' }] };
const empty = { items: [], total: 0, page: 1, pageSize: 10 };
const routes = (user: unknown, over: Record<string, MockHandler> = {}): Record<string, MockHandler> => ({
  'GET /auth/me': { body: { user } },
  ...channelScreen(),
  'GET /channels': { body: [unconnected()] },
  'GET /automation': { body: { mode: 'direct', channels: [], ideas: [] } },
  'GET /videos': { body: empty },
  'GET /overview': { body: { counts: { niches: 0, channels: 0, videosLive: 0, videosInProgress: 0 }, toPublish: { total: 0, items: [] }, latest: [] } },
  ...over,
});

afterEach(() => vi.useRealTimers());

describe('A channel not started yet', () => {
  it.each([
    ['', 'Start making videos', 'Generate new video'],
    ['/page', 'Create the page', 'Publish page'],
  ])('starts without YouTube from the tab "%s", in a language already chosen', async (tab, button, then) => {
    let rows: unknown[] = [];
    const calls = mockApi(
      routes(ADMIN, {
        ...channelScreen(NAMES),
        'GET /channels': () => ({ body: rows }),
        'POST /channels': () => {
          rows = [unconnected({ language: 'en-IN' })];
          return { status: 201, body: rows[0] };
        },
      }),
    );
    renderApp(`/channels/${NICHE_ID}${tab}`);
    // A stored tag outside the list stays selectable.
    expect(await screen.findByLabelText('Language of the channel')).toHaveValue('en-IN');
    expect(screen.getByRole('link', { name: 'Connect YouTube' })).toHaveAttribute('href', `/channels/${NICHE_ID}/settings`);
    await userEvent.click(screen.getByRole('button', { name: button }));
    expect(await screen.findByRole('button', { name: then })).toBeInTheDocument();
    expect(calls.find((c) => c.method === 'POST')?.body).toEqual({ nicheId: NICHE_ID, language: 'en-IN' });
  });

  it('asks for a language, and reads the channel again when it was started meanwhile', async () => {
    let rows: unknown[] = [];
    const calls = mockApi(
      routes(ADMIN, {
        'GET /channels': () => ({ body: rows }),
        'POST /channels': () => {
          rows = [unconnected()];
          return { status: 409, body: { error: 'channel_exists' } };
        },
      }),
    );
    renderApp(`/channels/${NICHE_ID}`);
    await userEvent.click(await screen.findByRole('button', { name: 'Start making videos' }));
    expect(screen.getByText('Choose a language.')).toBeInTheDocument();
    expect(calls.some((c) => c.method === 'POST')).toBe(false);
    await userEvent.selectOptions(screen.getByLabelText('Language of the channel'), 'pt-BR');
    await userEvent.click(screen.getByRole('button', { name: 'Start making videos' }));
    expect(await screen.findByRole('button', { name: 'Generate new video' })).toBeInTheDocument();
  });

  it.each(['', '/page'])('gives a moderator text only on the tab "%s"', async (tab) => {
    mockApi(routes(MODERATOR, { 'GET /channels': { body: [] } }));
    renderApp(`/channels/${NICHE_ID}${tab}`);
    expect(await screen.findByText(/An admin starts this channel/)).toBeInTheDocument();
    expect(screen.queryByLabelText('Language of the channel')).not.toBeInTheDocument();
  });
});

describe('A channel without a YouTube account', () => {
  it('is not connected, and not a failed connection', () => {
    const row = { active: true, connected: false, tokenState: null };
    expect(channelState(row)).toEqual({ tone: 'warn', label: 'Connect YouTube' });
    expect(connectionFailed(row)).toBe(false);
  });

  it('shows no token on Settings, and connects in its fixed language', async () => {
    const assign = vi.spyOn(browser, 'assign').mockImplementation(() => undefined);
    const calls = mockApi(routes(ADMIN, { 'GET /channels': { body: [unconnected({ language: 'es' })] }, 'POST /channels/connect': { body: { url: 'https://accounts.google.com/x' } } }));
    renderApp(`/channels/${NICHE_ID}/settings`);
    expect(await screen.findByRole('heading', { name: 'Not connected to YouTube yet' })).toBeInTheDocument();
    for (const name of ['Reconnect', 'Disconnect']) expect(screen.queryByRole('button', { name })).not.toBeInTheDocument();
    expect(screen.queryByText(/Expires|connected \d/)).not.toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Create identity' })).toBeInTheDocument();
    expect(screen.getByLabelText('Channel voice')).toBeInTheDocument();
    expect(screen.queryByRole('textbox', { name: 'Language' })).not.toBeInTheDocument();
    expect(screen.getByText(/What this channel already has was made in it/)).toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: 'Connect channel' }));
    await vi.waitFor(() => expect(assign).toHaveBeenCalled());
    expect(calls.find((c) => c.method === 'POST')?.body).toEqual({ nicheId: NICHE_ID, language: 'es' });
  });

  it('changes its language, or says why it no longer can', async () => {
    let language = 'en';
    let full = false;
    const calls = mockApi(
      routes(ADMIN, {
        'GET /channels': () => ({ body: [unconnected({ language })] }),
        'PATCH /channels/:id': (req) => {
          if (full) return { status: 409, body: { error: 'invalid_state' } };
          language = (req.body as { language: string }).language;
          return { body: unconnected({ language }) };
        },
      }),
    );
    renderApp(`/channels/${NICHE_ID}/settings`);
    const select = await screen.findByLabelText('Language of the page and videos');
    const change = screen.getByRole('button', { name: 'Change language' });
    expect(change).toBeDisabled();
    await userEvent.selectOptions(select, 'fr');
    await userEvent.click(change);
    await waitFor(() => expect(screen.getByRole('button', { name: 'Change language' })).toBeDisabled());
    expect(calls.find((c) => c.method === 'PATCH')?.body).toEqual({ language: 'fr' });
    full = true;
    await userEvent.selectOptions(screen.getByLabelText('Language of the page and videos'), 'de');
    await userEvent.click(screen.getByRole('button', { name: 'Change language' }));
    expect(await screen.findByText(/can no longer change/)).toBeInTheDocument();
  });

  it('has a page that can be online, without checking YouTube', async () => {
    mockApi(routes(ADMIN, { 'GET /channels': { body: [unconnected({ publicSlug: 'inventions', pageName: 'Inventions' })] } }));
    renderApp(`/channels/${NICHE_ID}/page`);
    expect(await screen.findByText(/Videos appear on it after they are posted/)).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Take offline' })).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Check YouTube now' })).not.toBeInTheDocument();
  });

  it('still offers YouTube in the wizard', async () => {
    mockApi(routes(ADMIN));
    renderApp(`/themes/new?channel=${NICHE_ID}&step=youtube`);
    expect(await screen.findByRole('button', { name: 'Connect channel' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Leave for later' })).toBeInTheDocument();
    expect(screen.queryByText(/Connected to/)).not.toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: '6. Page' }));
    expect(await screen.findByLabelText('Name of the page')).toBeInTheDocument();
  });

  it('says so in the tree of themes and asks for no reconnection', async () => {
    const youtube = { id: 'y1', language: 'pt-BR', active: true, connected: false, tokenState: null, publicSlug: null };
    mockApi(routes(ADMIN, { 'GET /themes/tree': { body: { items: [{ theme: { id: 't1', name: 'Sport', channels: 1 }, channel: { id: NICHE_ID, name: 'Cruzeiro', hasContent: true, youtube } }], total: 1, page: 1, pageSize: 50 } } }));
    renderApp('/themes');
    expect(await screen.findByText('pt-BR · not on YouTube yet')).toBeInTheDocument();
    expect(screen.getByText('Connect YouTube')).toBeInTheDocument();
    expect(screen.queryByText('Needs you')).not.toBeInTheDocument();
  });
});

describe('Videos waiting for YouTube', () => {
  const waiting = video({ state: 'RENDERED', waitingForYoutube: true });

  it('shows them on the videos tab without polling, with a way to connect and why automation waits', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    const calls = mockApi(
      routes(ADMIN, {
        'GET /videos': { body: { items: [waiting], total: 1, page: 1, pageSize: 10 } },
        'GET /automation': { body: { mode: 'auto', ideas: [], channels: [{ channelId: unconnected().id, channelTitle: 'Inventions', nicheName: 'Inventions', state: 'blocked', reason: 'unconnected', nextAt: null, outliersLeft: 2 }] } },
      }),
    );
    renderApp(`/channels/${NICHE_ID}`);
    expect(await screen.findByText('Waiting for YouTube')).toBeInTheDocument();
    expect(screen.getByText(/Automatic videos start once YouTube is connected/)).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Connect it in Settings' })).toHaveAttribute('href', `/channels/${NICHE_ID}/settings`);
    const reads = () => calls.filter((c) => c.path.startsWith('/videos')).length;
    const before = reads();
    await act(() => vi.advanceTimersByTimeAsync(20_000));
    expect(reads()).toBe(before);
  });

  it('cancels a ready video from its page', async () => {
    vi.spyOn(window, 'confirm').mockReturnValue(true);
    const calls = mockApi(routes(MODERATOR, { 'GET /videos/:id': { body: waiting }, 'POST /videos/:id/cancel': { body: video({ state: 'CANCELLED' }) } }));
    renderApp(`/videos/${VIDEO_ID}`);
    expect(await screen.findByText(/posted automatically \(private\) once YouTube is connected/)).toBeInTheDocument();
    expect(screen.queryByText(/Refreshing every few seconds/)).not.toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: 'Cancel video' }));
    expect(await screen.findByText('Cancelled')).toBeInTheDocument();
    expect(calls.some((c) => c.method === 'POST')).toBe(true);
  });

  it('plays and offers the rendered MP4, and says when the file is gone', async () => {
    mockApi(routes(MODERATOR, { 'GET /videos/:id': { body: video({ state: 'RENDERED', waitingForYoutube: true, hasFile: true, title: 'Respire' }) } }));
    renderApp(`/videos/${VIDEO_ID}`);
    const player = await screen.findByLabelText('Respire', { selector: 'video' });
    expect(player).toHaveAttribute('src', `/api/videos/${VIDEO_ID}/file`);
    expect(screen.getByRole('link', { name: 'Download the MP4' })).toHaveAttribute('href', `/api/videos/${VIDEO_ID}/file`);
    fireEvent.error(player);
    expect(screen.getByText('The video file is not available any more.')).toBeInTheDocument();
  });

  it('shows no player before there is a file', async () => {
    mockApi(routes(MODERATOR, { 'GET /videos/:id': { body: video({ state: 'RENDERING' }) } }));
    renderApp(`/videos/${VIDEO_ID}`);
    await screen.findByRole('heading', { name: 'Script' });
    expect(screen.queryByRole('link', { name: 'Download the MP4' })).not.toBeInTheDocument();
  });

  it('lets a topic be asked of an unconnected channel', async () => {
    mockApi(routes(MODERATOR));
    renderApp('/videos/new');
    const select = await screen.findByLabelText('Channel');
    expect(within(select).getByRole('option', { name: /not on YouTube yet/ })).toBeInTheDocument();
    expect(screen.getByText(/the video is made now and posted once it is/)).toBeInTheDocument();
  });
});

describe('Public page without a YouTube account', () => {
  it('has no subscribe link', async () => {
    mockApi({ 'GET /public/blog/energia': { body: { slug: 'energia', title: 'Energia', language: 'pt-BR', identity: null, posts: 0, youtubeChannelId: null, product: null, offers: { items: [], seller: null, withdrawalDays: null }, items: [], page: 1, pageSize: 24 } } });
    renderApp('/blog/energia');
    expect(await screen.findByRole('heading', { name: 'Energia', level: 1 })).toBeInTheDocument();
    expect(screen.queryByRole('link', { name: 'Inscreva-se no YouTube' })).not.toBeInTheDocument();
  });
});

describe('After the language or the page of an unconnected channel changes', () => {
  it('the content form follows the new language', async () => {
    let language = 'en';
    mockApi(
      routes(ADMIN, {
        'GET /channels': () => ({ body: [unconnected({ language })] }),
        'PATCH /channels/:id': () => {
          language = 'fr';
          return { body: unconnected({ language }) };
        },
      }),
    );
    renderApp(`/channels/${NICHE_ID}/settings`);
    expect(await screen.findByLabelText('Language of the audience')).toHaveValue('en');
    await userEvent.selectOptions(screen.getByLabelText('Language of the page and videos'), 'fr');
    await userEvent.click(screen.getByRole('button', { name: 'Change language' }));
    await waitFor(() => expect(screen.getByLabelText('Language of the audience')).toHaveValue('fr'));
  });

  it('offers no language change once there is an e-book, and names what deleting would take', async () => {
    const confirm = vi.spyOn(window, 'confirm').mockReturnValue(false);
    const ebook = { startedAt: '2026-12-05T10:00:00.000Z', status: 'READY', error: null, done: 3, total: 3, pages: 20, approved: true };
    const calls = mockApi(routes(ADMIN, { 'GET /channels': { body: [unconnected({ ebook, offers: [{ kind: 'free', title: 'Guide', text: 't', button: 'Get', url: 'https://example.com', price: null }] })] } }));
    renderApp(`/channels/${NICHE_ID}/settings`);
    await userEvent.click(await screen.findByRole('button', { name: 'Delete channel' }));
    expect(confirm).toHaveBeenCalledWith(expect.stringContaining('This also deletes the e-book, the page cards.'));
    expect(screen.queryByLabelText('Language of the page and videos')).not.toBeInTheDocument();
    expect(calls.some((c) => c.method === 'DELETE')).toBe(false);
  });

  it('creates the page from the wizard and keeps the name the API fixed when publishing', async () => {
    let rows: unknown[] = [];
    const calls = mockApi(
      routes(ADMIN, {
        ...channelScreen(NAMES),
        'GET /channels': () => ({ body: rows }),
        'POST /channels': () => {
          rows = [unconnected({ language: 'en-IN', title: 'Inventions' })];
          return { status: 201, body: rows[0] };
        },
        'PATCH /channels/:id': () => {
          rows = [unconnected({ language: 'en-IN', title: 'Inventions', publicSlug: 'inventions', pageName: 'Fixed name' })];
          return { body: rows[0] };
        },
      }),
    );
    renderApp(`/themes/new?channel=${NICHE_ID}&step=page`);
    await userEvent.click(await screen.findByRole('button', { name: 'Create the page' }));
    expect(await screen.findByLabelText('Name of the page')).toBeInTheDocument();
    expect(calls.find((c) => c.method === 'POST')?.body).toEqual({ nicheId: NICHE_ID, language: 'en-IN' });
    await userEvent.click(screen.getByRole('button', { name: 'Publish page' }));
    await waitFor(() => expect(screen.getByLabelText('Name of the page')).toHaveValue('Fixed name'));
  });
});
