import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { ADMIN, mockApi, type MockHandler, MODERATOR } from '../test/api-mock.ts';
import { channel, channelScreen, NICHE_ID, niche, NORTH_INPUT, north } from '../test/fixtures.ts';
import { renderApp } from '../test/render.tsx';
import { offerErrors } from './channels/ChannelOffers.tsx';

const mine = (over: Record<string, unknown> = {}) => channel({ title: 'Energia Instantane_a', name: 'Rapid Motivation Shorts', ...over });
const NICHE = { name: 'Rapid Motivation Shorts', themeId: 't1', themeName: 'Motivation' };
const quiet = {
  'GET /overview': { body: { counts: { niches: 0, channels: 0, videosLive: 0, videosInProgress: 0 }, toPublish: { total: 0, items: [] }, latest: [] } },
  'GET /automation': { body: { mode: 'direct', channels: [], ideas: [] } },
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

const row = (theme: unknown, ch: unknown) => ({ theme, channel: ch });
const sport = { id: 't1', name: 'Sport', channels: 2 };
const comedy = { id: 't2', name: 'Comedy', channels: 0 };
const treeChannel = (id: string, name: string, over: Record<string, unknown> = {}) => ({ id, name, hasContent: true, youtube: null, ...over });
const tree = (items: unknown[], total = items.length, page = 1) => ({ items, total, page, pageSize: 50 });
const ROWS = [
  row(sport, treeChannel('n1', 'Cruzeiro', { youtube: { id: 'y1', language: 'pt-BR', active: true, connected: true, tokenState: 'connected', publicSlug: null } })),
  row(sport, treeChannel('n2', 'Volei', { hasContent: false })),
  row(comedy, null),
  row(null, treeChannel('n3', 'Trapalhoes')),
];

describe('Themes tree', () => {
  it('lists each theme with its channels, those with none included, and the loose ones last', async () => {
    const calls = mockApi(routes(ADMIN, { 'GET /themes/tree': { body: tree(ROWS) } }));
    renderApp('/');
    const inSport = within(await screen.findByRole('list', { name: 'Channels of Sport' }));
    expect(inSport.getByRole('link', { name: 'Cruzeiro' })).toHaveAttribute('href', '/channels/n1');
    expect(inSport.getByText('Connected')).toBeInTheDocument();
    expect(inSport.getByRole('link', { name: 'Continue setup: Volei' })).toHaveAttribute('href', '/themes/new?channel=n2&step=content');
    expect(within(screen.getByRole('list', { name: 'Channels of No theme' })).getByRole('link', { name: 'Trapalhoes' })).toBeInTheDocument();
    expect(screen.getByText('Comedy').closest('li')).toHaveTextContent('No channel yet.');
    expect(screen.getByRole('link', { name: 'New channel in Comedy' })).toHaveAttribute('href', '/themes/new?theme=t2&step=channel');
    expect(screen.getByRole('link', { name: '+ New' })).toHaveAttribute('href', '/themes/new');
    expect(screen.getByRole('link', { name: 'Discovery' })).toHaveAttribute('href', '/discovery');
    // The loose channels are no theme: nothing to rename.
    expect(screen.queryByRole('button', { name: 'Rename theme No theme' })).not.toBeInTheDocument();
    expect(calls.map((c) => c.path)).toContain('/themes/tree?page=1&pageSize=50');
    // Nothing depends on the person: no card.
    expect(screen.queryByRole('heading', { name: 'Needs you' })).not.toBeInTheDocument();
  });

  it('pages the tree on the server', async () => {
    const calls = mockApi(routes(MODERATOR, { 'GET /themes/tree': (req) => ({ body: tree(ROWS, 60, Number(req.query.get('page'))) }) }));
    renderApp('/themes');
    await userEvent.click(await screen.findByRole('button', { name: 'Next' }));
    await waitFor(() => expect(calls.at(-1)?.path).toBe('/themes/tree?page=2&pageSize=50'));
    expect(screen.getByText('Page 2 of 2')).toBeInTheDocument();
    for (const name of ['+ New', 'New channel in Sport']) expect(screen.queryByRole('link', { name })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /theme/ })).not.toBeInTheDocument();
  });

  it('renames a theme, saying when the name is taken, and deletes it after a confirmation', async () => {
    let rows: unknown[] = [row(comedy, null)];
    let taken = true;
    const confirm = vi.spyOn(window, 'confirm').mockReturnValue(true);
    const calls = mockApi(
      routes(ADMIN, {
        'GET /themes/tree': () => ({ body: tree(rows) }),
        'PATCH /themes/:id': () => {
          if (taken) return { status: 409, body: { error: 'conflict' } };
          rows = [row({ ...comedy, name: 'Humor' }, null)];
          return { body: { id: 't2', name: 'Humor' } };
        },
        'DELETE /themes/:id': () => {
          rows = [];
          return { status: 204 };
        },
      }),
    );
    renderApp('/themes');
    await userEvent.click(await screen.findByRole('button', { name: 'Rename theme Comedy' }));
    await userEvent.clear(screen.getByLabelText('Theme name'));
    await userEvent.type(screen.getByLabelText('Theme name'), 'Humor');
    await userEvent.click(screen.getByRole('button', { name: 'Save theme' }));
    expect(await screen.findByText('There is already a theme with this name.')).toBeInTheDocument();
    taken = false;
    await userEvent.click(screen.getByRole('button', { name: 'Save theme' }));
    await userEvent.click(await screen.findByRole('button', { name: 'Delete theme Humor' }));
    expect(confirm).toHaveBeenCalledWith(expect.stringContaining('Its channels stay'));
    expect(await screen.findByText(/No themes yet\./)).toBeInTheDocument();
    expect(calls.find((c) => c.method === 'DELETE')?.path).toBe('/themes/t2');
    confirm.mockRestore();
  });
});

describe('Screen of a channel', () => {
  it('keeps old addresses working', async () => {
    mockApi(routes(ADMIN, { 'GET /themes/tree': { body: tree([]) } }));
    for (const old of ['/niches', '/channels']) {
      const view = renderApp(old);
      expect(await screen.findByRole('heading', { name: 'Themes', level: 1 })).toBeInTheDocument();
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
    renderApp(`/channels/${channel().id}/page`);
    expect(await screen.findByLabelText('Name of the page')).toBeInTheDocument();
    expect(calls.map((c) => c.path)).toContain(`/niches/${NICHE_ID}`);
  });

  it('shows theme, channel and page in the trail, and the three tabs', async () => {
    mockApi(routes(ADMIN));
    renderApp(`/channels/${NICHE_ID}`);
    expect(await screen.findByRole('heading', { name: 'Rapid Motivation Shorts', level: 1 })).toBeInTheDocument();
    expect(await trail()).toEqual(['Themes', 'Motivationtheme', 'Rapid Motivation Shortschannel']);
    const tabs = within(screen.getByRole('navigation', { name: 'Channel' }));
    expect(tabs.getAllByRole('link').map((a) => a.textContent)).toEqual(['Videos', 'Sales page', 'Settings']);
    await userEvent.click(tabs.getByRole('link', { name: 'Sales page' }));
    expect(await screen.findByRole('heading', { name: 'Energia Instantane_a', level: 2 })).toBeInTheDocument();
    expect(await trail()).toEqual(['Themes', 'Motivationtheme', 'Rapid Motivation Shortschannel', 'Energia Instantane_apage']);
  });

  it('asks to connect YouTube before videos and page exist', async () => {
    mockApi(routes(ADMIN, { 'GET /channels': { body: [] } }));
    const first = renderApp(`/channels/${NICHE_ID}`);
    expect(await screen.findByRole('link', { name: 'Connect YouTube' })).toHaveAttribute('href', `/channels/${NICHE_ID}/settings`);
    first.unmount();
    renderApp(`/channels/${NICHE_ID}/page`);
    expect(await screen.findByRole('button', { name: 'Create the page' })).toBeInTheDocument();
  });

  it('renames the page; the new name stays and clearing it sends null', async () => {
    let name: string | null = 'Old name';
    const calls = mockApi(
      routes(ADMIN, {
        'GET /channels': () => ({ body: [mine({ pageName: name })] }),
        'PATCH /channels/:id': (req) => {
          name = (req.body as { pageName: string | null }).pageName;
          return { body: mine({ pageName: name }) };
        },
      }),
    );
    renderApp(`/channels/${NICHE_ID}/page`);
    const field = await screen.findByLabelText('Name of the page');
    await userEvent.clear(field);
    await userEvent.type(field, '<b>');
    await userEvent.click(screen.getByRole('button', { name: 'Save name' }));
    expect(screen.getByText('Plain text, without < >.')).toBeInTheDocument();
    await userEvent.clear(field);
    await userEvent.type(field, 'New name');
    await userEvent.click(screen.getByRole('button', { name: 'Save name' }));
    expect(await screen.findByRole('heading', { name: 'New name', level: 2 })).toBeInTheDocument();
    expect(screen.getByText('Saved.')).toBeInTheDocument();
    await userEvent.clear(screen.getByLabelText('Name of the page'));
    await userEvent.click(screen.getByRole('button', { name: 'Save name' }));
    await waitFor(() => expect(calls.findLast((c) => c.method === 'PATCH')?.body).toEqual({ pageName: null }));
  });

  it('shows the other accounts a channel from before still has, to be disconnected', async () => {
    mockApi(routes(ADMIN, { 'GET /channels': { body: [mine(), mine({ id: 'old', title: 'Velho', language: 'es', connectedAt: '2026-11-01T00:00:00.000Z' })] } }));
    renderApp(`/channels/${NICHE_ID}/settings`);
    expect(await screen.findByRole('heading', { name: 'Velho on YouTube' })).toBeInTheDocument();
    expect(screen.getByText(/A channel takes one YouTube account/)).toBeInTheDocument();
    expect(screen.getAllByRole('button', { name: 'Disconnect' })).toHaveLength(2);
  });

  it('gives a moderator the page without the forms', async () => {
    mockApi(routes(MODERATOR, { 'GET /channels': { body: [mine({ offers: [{ title: 'Planner', description: 'Doze semanas.', price: '', url: 'https://example.com/p' }] })] } }));
    renderApp(`/channels/${NICHE_ID}/page`);
    expect(await screen.findByText('Planner')).toBeInTheDocument();
    expect(screen.queryByLabelText('Name of the page')).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Save cards' })).not.toBeInTheDocument();
  });
});

describe('Cards of the page', () => {
  it('checks each card like the API does', () => {
    expect(offerErrors([{ title: 'ab', description: ' ', price: '<1', url: 'http://x.com' }])).toEqual({
      'offers.0.title': 'At least 3 characters.',
      'offers.0.description': 'Required.',
      'offers.0.url': 'An https:// address.',
      'offers.0.price': 'Plain text, without < >.',
    });
    expect(offerErrors([{ title: 'Planner', description: 'Ok', price: '', url: 'https://example.com/p' }])).toEqual({});
  });

  it('adds, saves and removes cards, up to six, warning when a paid one has no seller', async () => {
    const calls = mockApi(routes(ADMIN, { 'PUT /channels/:id/offers': { body: mine() } }));
    renderApp(`/channels/${NICHE_ID}/page`);
    const add = await screen.findByRole('button', { name: 'Add a card' });
    await userEvent.click(add);
    await userEvent.click(screen.getByRole('button', { name: 'Save cards' }));
    expect(screen.getByText('An https:// address.')).toBeInTheDocument();
    expect(calls.some((c) => c.method === 'PUT')).toBe(false);
    await userEvent.type(screen.getByLabelText('Card 1: title'), 'Planner');
    await userEvent.type(screen.getByLabelText('Card 1: description'), 'Doze semanas.');
    await userEvent.type(screen.getByLabelText('Card 1: link'), 'https://example.com/p');
    expect(screen.queryByText(/Paid cards stay off the page/)).not.toBeInTheDocument();
    await userEvent.type(screen.getByLabelText('Card 1: price'), 'R$ 19');
    expect(screen.getByText(/Paid cards stay off the page/)).toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: 'Save cards' }));
    expect(await screen.findByText('Saved.')).toBeInTheDocument();
    expect(calls.find((c) => c.method === 'PUT')).toMatchObject({ path: `/channels/${channel().id}/offers`, body: { offers: [{ title: 'Planner', description: 'Doze semanas.', price: 'R$ 19', url: 'https://example.com/p' }] } });
    for (let i = 0; i < 5; i += 1) await userEvent.click(add);
    expect(add).toBeDisabled();
    await userEvent.click(screen.getByRole('button', { name: 'Remove card 1' }));
    expect(add).toBeEnabled();
    expect(screen.getByLabelText('Card 1: title')).toHaveValue('');
  });
});

describe('Registration in steps', () => {
  it('goes from a new theme to the finished channel, saving at each step', async () => {
    let current = niche({ name: 'Cruzeiro', themeId: 't9', themeName: 'Sport' });
    let aiDown = true;
    const calls = mockApi(
      routes(ADMIN, {
        'GET /channels': { body: [] },
        'POST /themes': { status: 201, body: { id: 't9', name: 'Sport' } },
        'POST /themes/:id/channel-names': { body: { names: [{ name: 'Cruzeiro Diário', why: 'Says the pace.' }] } },
        'POST /niches': { status: 201, body: current },
        'GET /niches/:id': () => ({ body: current }),
        'POST /niches/:id/content-draft': () => (aiDown ? { status: 503, body: { error: 'ai_unavailable', message: 'No AI provider answered.' } } : { body: NORTH_INPUT }),
        'PUT /niches/:id/north': () => {
          current = { ...current, north: north(1) as never };
          return { body: north(1) };
        },
        'GET /themes/tree': { body: tree([]) },
      }),
    );
    renderApp('/themes/new');
    expect(await screen.findByRole('link', { name: 'Find one for me' })).toHaveAttribute('href', '/discovery');
    await userEvent.click(await screen.findByRole('button', { name: 'Save and continue' }));
    expect(screen.getByText('Required.')).toBeInTheDocument();
    await userEvent.type(screen.getByLabelText('Name of the new theme'), 'Sport');
    await userEvent.click(screen.getByRole('button', { name: 'Save and continue' }));

    await userEvent.selectOptions(await screen.findByLabelText('Language for name ideas'), 'pt-BR');
    await userEvent.click(screen.getByRole('button', { name: 'Suggest names' }));
    await userEvent.selectOptions(await screen.findByLabelText('Suggested names'), 'Cruzeiro Diário');
    const name = screen.getByLabelText('Name of the channel');
    expect(name).toHaveValue('Cruzeiro Diário');
    await userEvent.clear(name);
    await userEvent.type(name, 'Cruzeiro');
    await userEvent.click(screen.getByRole('button', { name: 'Save and continue' }));
    expect(calls.find((c) => c.method === 'POST' && c.path === '/niches')?.body).toEqual({ name: 'Cruzeiro', themeId: 't9' });

    const generate = await screen.findByRole('button', { name: 'Generate content' });
    await userEvent.click(generate);
    expect(screen.getByText('Describe the channel first.')).toBeInTheDocument();
    // The language chosen for the name ideas comes already typed.
    expect(screen.getByLabelText('Language of the audience')).toHaveValue('pt-BR');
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
    expect(await screen.findByRole('button', { name: 'Create the page' })).toBeInTheDocument();
    expect(screen.getByLabelText('Language of the channel')).toHaveValue('pt-BR');
    await userEvent.click(screen.getByRole('button', { name: 'Finish' }));
    expect(await screen.findByRole('navigation', { name: 'Channel' })).toBeInTheDocument();
    expect(calls.filter((c) => c.method === 'POST' && c.path === '/themes')).toHaveLength(1);
  });

  it('resumes an existing channel and moves it to the chosen theme', async () => {
    const calls = mockApi(
      routes(ADMIN, {
        'GET /themes': { body: [{ id: 't1', name: 'Motivation' }, { id: 't2', name: 'Sport' }] },
        'PATCH /niches/:id': { body: niche(NICHE) },
      }),
    );
    renderApp(`/themes/new?channel=${NICHE_ID}&step=theme`);
    await screen.findByRole('option', { name: 'Sport' });
    expect(screen.getByLabelText('Theme')).toHaveValue('t1');
    await userEvent.selectOptions(screen.getByLabelText('Theme'), 't2');
    await userEvent.click(screen.getByRole('button', { name: 'Save and continue' }));
    expect(await screen.findByLabelText('Name of the channel')).toHaveValue('Rapid Motivation Shorts');
    expect(calls.find((c) => c.method === 'PATCH')?.body).toEqual({ themeId: 't2' });
    await userEvent.click(screen.getByRole('button', { name: '6. Page' }));
    expect(await screen.findByLabelText('Name of the page')).toBeInTheDocument();
  });

  it('does not open later steps without a channel, and is for admins only', async () => {
    mockApi(routes(ADMIN));
    const first = renderApp('/themes/new?step=youtube&theme=t1');
    expect(await screen.findByLabelText('Name of the channel')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: '5. YouTube' })).not.toBeInTheDocument();
    first.unmount();
    mockApi(routes(MODERATOR));
    renderApp('/themes/new');
    await waitFor(() => expect(screen.queryByRole('button', { name: 'Save and continue' })).not.toBeInTheDocument());
    expect(await screen.findByText(/admin/i)).toBeInTheDocument();
  });
});
