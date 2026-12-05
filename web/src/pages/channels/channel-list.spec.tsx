import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { ADMIN, mockApi, type MockHandler, MODERATOR } from '../../test/api-mock.ts';
import { channel, channelScreen, NICHE_ID, niche, NORTH_INPUT, north } from '../../test/fixtures.ts';
import { renderApp } from '../../test/render.tsx';

const mine = (over: Record<string, unknown> = {}) => channel({ title: 'Energia Instantane_a', name: 'Rapid Motivation Shorts', ...over });
const NICHE = { name: 'Rapid Motivation Shorts' };
const quiet = {
  'GET /videos': { body: { items: [], total: 0, page: 1, pageSize: 10 } },
};
const routes = (user: unknown, over: Record<string, MockHandler> = {}): Record<string, MockHandler> => ({
  'GET /auth/me': { body: { user } },
  ...quiet,
  ...channelScreen(NICHE),
  'GET /channels': { body: [mine()] },
  ...over,
});
const crumbs = async () => within(await screen.findByRole('navigation', { name: 'Breadcrumb' }));
const trail = async () => (await crumbs()).getAllByRole('listitem').map((li) => li.textContent?.replaceAll('›', ''));

const line = (id: string, name: string, over: Record<string, unknown> = {}) => ({ id, name, hasContent: true, youtube: null, ...over });
const lines = (items: unknown[], total = items.length, page = 1) => ({ items, total, page, pageSize: 50 });
const ROWS = [
  line('n1', 'Cruzeiro', { youtube: { id: 'y1', language: 'pt-BR', active: true, connected: true, tokenState: 'connected' } }),
  line('n2', 'Volei', { hasContent: false }),
];

describe('Channels', () => {
  it('lists every channel with where it publishes, and resumes the ones without content', async () => {
    const calls = mockApi(routes(ADMIN, { 'GET /niches/lines': { body: lines(ROWS) } }));
    renderApp('/');
    const list = within(await screen.findByRole('list', { name: 'Channels' }));
    expect(list.getByRole('link', { name: 'Cruzeiro' })).toHaveAttribute('href', '/channels/n1');
    expect(list.getByText('Connected')).toBeInTheDocument();
    expect(list.getByRole('link', { name: 'Continue setup: Volei' })).toHaveAttribute('href', '/channels/new?channel=n2&step=content');
    expect(screen.getByRole('link', { name: '+ New' })).toHaveAttribute('href', '/channels/new');
    expect(screen.getByRole('link', { name: 'Discovery' })).toHaveAttribute('href', '/discovery');
    expect(calls.map((c) => c.path)).toContain('/niches/lines?page=1&pageSize=50');
    // Nothing depends on the person: no card.
    expect(screen.queryByRole('heading', { name: 'Needs you' })).not.toBeInTheDocument();
  });

  it('pages the list on the server, and only an admin adds a channel', async () => {
    const calls = mockApi(routes(MODERATOR, { 'GET /niches/lines': (req) => ({ body: lines(ROWS, 60, Number(req.query.get('page'))) }) }));
    renderApp('/channels');
    await userEvent.click(await screen.findByRole('button', { name: 'Next' }));
    await waitFor(() => expect(calls.at(-1)?.path).toBe('/niches/lines?page=2&pageSize=50'));
    expect(screen.getByText('Page 2 of 2')).toBeInTheDocument();
    expect(screen.queryByRole('link', { name: '+ New' })).not.toBeInTheDocument();
    expect(screen.queryByRole('link', { name: 'Continue setup: Volei' })).not.toBeInTheDocument();
  });
});

describe('Screen of a channel', () => {
  it('keeps old addresses working', async () => {
    mockApi(routes(ADMIN, { 'GET /niches/lines': { body: lines([]) } }));
    for (const old of ['/niches', '/themes']) {
      const view = renderApp(old);
      expect(await screen.findByRole('heading', { name: 'Channels', level: 1 })).toBeInTheDocument();
      view.unmount();
    }
    for (const old of [`/niches/${NICHE_ID}`, `/themes/${NICHE_ID}`]) {
      const view = renderApp(old);
      expect(await screen.findByRole('heading', { name: 'Rapid Motivation Shorts', level: 1 })).toBeInTheDocument();
      view.unmount();
    }
  });

  it('takes an address with the id of the YouTube connection to the channel, keeping the tab', async () => {
    const calls = mockApi(routes(ADMIN, { 'GET /niches/:id': (_req, p) => (p.id === NICHE_ID ? { body: niche(NICHE) } : { status: 404, body: { error: 'not_found' } }) }));
    renderApp(`/channels/${channel().id}/settings`);
    expect(await screen.findByRole('button', { name: 'Delete channel' })).toBeInTheDocument();
    expect(calls.map((c) => c.path)).toContain(`/niches/${NICHE_ID}`);
  });

  it('shows the channel in the trail, and the two tabs', async () => {
    mockApi(routes(ADMIN));
    renderApp(`/channels/${NICHE_ID}`);
    expect(await screen.findByRole('heading', { name: 'Rapid Motivation Shorts', level: 1 })).toBeInTheDocument();
    expect(await trail()).toEqual(['Channels', 'Rapid Motivation Shortschannel']);
    const tabs = within(screen.getByRole('navigation', { name: 'Channel' }));
    expect(tabs.getAllByRole('link').map((a) => a.textContent)).toEqual(['Videos', 'Settings']);
  });

  it('asks to connect YouTube before videos exist', async () => {
    mockApi(routes(ADMIN, { 'GET /channels': { body: [] } }));
    renderApp(`/channels/${NICHE_ID}`);
    expect(await screen.findByRole('link', { name: 'Connect YouTube' })).toHaveAttribute('href', `/channels/${NICHE_ID}/settings`);
  });

  it('shows the other accounts a channel from before still has, to be disconnected', async () => {
    mockApi(routes(ADMIN, { 'GET /channels': { body: [mine(), mine({ id: 'old', title: 'Velho', language: 'es', connectedAt: '2026-11-01T00:00:00.000Z' })] } }));
    renderApp(`/channels/${NICHE_ID}/settings`);
    expect(await screen.findByRole('heading', { name: 'Velho on YouTube' })).toBeInTheDocument();
    expect(screen.getByText(/A channel takes one YouTube account/)).toBeInTheDocument();
    expect(screen.getAllByRole('button', { name: 'Disconnect' })).toHaveLength(2);
  });
});

describe('Registration in steps', () => {
  it('goes from the name to the finished channel, saving at each step', async () => {
    let current = niche({ name: 'Cruzeiro' });
    let aiDown = true;
    const calls = mockApi(
      routes(ADMIN, {
        'GET /channels': { body: [] },
        'POST /niches': { status: 201, body: current },
        'GET /niches/:id': () => ({ body: current }),
        'POST /niches/:id/content-draft': () => (aiDown ? { status: 503, body: { error: 'ai_unavailable', message: 'No AI provider answered.' } } : { body: NORTH_INPUT }),
        'PUT /niches/:id/north': () => {
          current = { ...current, north: north(1) as never };
          return { body: north(1) };
        },
        'GET /niches/lines': { body: lines([]) },
      }),
    );
    renderApp('/channels/new');
    expect(await screen.findByRole('link', { name: 'Find one for me' })).toHaveAttribute('href', '/discovery');
    await userEvent.click(await screen.findByRole('button', { name: 'Save and continue' }));
    expect(screen.getByText('Required.')).toBeInTheDocument();
    await userEvent.type(await screen.findByLabelText('Name of the channel'), 'Cruzeiro');
    await userEvent.click(screen.getByRole('button', { name: 'Save and continue' }));
    expect(calls.find((c) => c.method === 'POST' && c.path === '/niches')?.body).toEqual({ name: 'Cruzeiro' });

    const generate = await screen.findByRole('button', { name: 'Generate content' });
    await userEvent.click(generate);
    expect(screen.getByText('Describe the channel first.')).toBeInTheDocument();
    await userEvent.type(screen.getByLabelText('Language of the audience'), 'pt-BR');
    await userEvent.type(screen.getByLabelText('Prompt'), 'Short mornings');
    await userEvent.type(screen.getByLabelText('Narrator'), 'Mine');
    await userEvent.click(generate);
    expect(await screen.findByRole('alert')).toBeInTheDocument();
    // A draft that failed leaves what was typed.
    expect(screen.getByLabelText('Narrator')).toHaveValue('Mine');
    aiDown = false;
    await userEvent.type(screen.getByLabelText('Language of the audience'), '{Enter}');
    expect(await screen.findByText(/The AI filled every field/)).toBeInTheDocument();
    expect(screen.getByLabelText('Narrator')).toHaveValue('A calm historian');
    expect(screen.getByLabelText('Prompt')).toHaveValue('Short mornings');
    expect(calls.filter((c) => c.path.endsWith('/content-draft')).at(-1)?.body).toEqual({ language: 'pt-BR', prompt: 'Short mornings' });
    expect(calls.some((c) => c.method === 'PUT')).toBe(false);
    await userEvent.click(screen.getByRole('button', { name: 'Save as a new version' }));
    await waitFor(() => expect(calls.find((c) => c.method === 'PUT')?.body).toMatchObject({ narrator: 'A calm historian', prompt: 'Short mornings' }));

    await userEvent.click(await screen.findByRole('button', { name: 'Continue' }));
    expect(await screen.findByRole('button', { name: 'Connect channel' })).toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: 'Leave for later' }));
    expect(await screen.findByRole('navigation', { name: 'Channel' })).toBeInTheDocument();
  });

  it('resumes an existing channel and renames it', async () => {
    const calls = mockApi(routes(ADMIN, { 'PATCH /niches/:id': { body: niche(NICHE) } }));
    renderApp(`/channels/new?channel=${NICHE_ID}&step=channel`);
    const name = await screen.findByLabelText('Name of the channel');
    expect(name).toHaveValue('Rapid Motivation Shorts');
    await userEvent.type(name, ' BR');
    await userEvent.click(screen.getByRole('button', { name: 'Save and continue' }));
    expect(await screen.findByRole('button', { name: 'Generate content' })).toBeInTheDocument();
    expect(calls.find((c) => c.method === 'PATCH')?.body).toEqual({ name: 'Rapid Motivation Shorts BR' });
  });

  it('does not open later steps without a channel, and is for admins only', async () => {
    mockApi(routes(ADMIN));
    const first = renderApp('/channels/new?step=youtube');
    expect(await screen.findByLabelText('Name of the channel')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: '4. YouTube' })).not.toBeInTheDocument();
    first.unmount();
    mockApi(routes(MODERATOR));
    renderApp('/channels/new');
    await waitFor(() => expect(screen.queryByRole('button', { name: 'Save and continue' })).not.toBeInTheDocument());
    expect(await screen.findByText(/admin/i)).toBeInTheDocument();
  });
});
