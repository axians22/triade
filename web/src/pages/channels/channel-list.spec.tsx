import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { mockApi, type MockHandler } from '../../test/api-mock.ts';
import { channel, CHANNEL_ID, channelPage, detail, unconnected } from '../../test/fixtures.ts';
import { renderApp } from '../../test/render.tsx';

const quiet = {
  'GET /videos': { body: { items: [], total: 0, page: 1, pageSize: 10 } },
};
const routes = (over: Record<string, MockHandler> = {}): Record<string, MockHandler> => ({
  ...quiet,
  'GET /channels/:id': { body: detail() },
  'GET /channels': { body: channelPage([]) },
  ...over,
});
const crumbs = async () => within(await screen.findByRole('navigation', { name: 'Breadcrumb' }));
const trail = async () => (await crumbs()).getAllByRole('listitem').map((li) => li.textContent?.replaceAll('›', ''));

const ROWS = [
  channel({ id: 'n1', name: 'Cruzeiro', language: 'pt-BR' }),
  unconnected({ id: 'n2', name: 'Volei', about: '' }),
];
/** Every channel, or the ones that need the person. */
const list = (items: unknown[], total = items.length, attention: unknown[] = []): MockHandler => ({ query }) => ({
  body: query.get('attention') === 'true' ? channelPage(attention) : channelPage(items, total, Number(query.get('page'))),
});

describe('Channels', () => {
  it('lists every channel with where it publishes, and resumes the ones without a text', async () => {
    const calls = mockApi(routes({ 'GET /channels': list(ROWS) }));
    renderApp('/');
    const rows = within(await screen.findByRole('list', { name: 'Channels' }));
    expect(rows.getByRole('link', { name: 'Cruzeiro' })).toHaveAttribute('href', '/channels/n1');
    expect(rows.getByText('Connected')).toBeInTheDocument();
    expect(rows.getByRole('link', { name: 'Continue setup: Volei' })).toHaveAttribute('href', '/channels/new?channel=n2&step=content');
    expect(rows.queryByRole('link', { name: 'Continue setup: Cruzeiro' })).not.toBeInTheDocument();
    expect(screen.getByRole('link', { name: '+ New' })).toHaveAttribute('href', '/channels/new');
    expect(screen.getByRole('link', { name: 'Discovery' })).toHaveAttribute('href', '/discovery');
    expect(calls.map((c) => c.path)).toContain('/channels?page=1&pageSize=50');
    // Nothing depends on the person: no card.
    expect(screen.queryByRole('heading', { name: 'Needs you' })).not.toBeInTheDocument();
  });

  it('pages the list on the server', async () => {
    const calls = mockApi(routes({ 'GET /channels': list(ROWS, 60) }));
    renderApp('/channels');
    await userEvent.click(await screen.findByRole('button', { name: 'Next' }));
    await waitFor(() => expect(calls.at(-1)?.path).toBe('/channels?page=2&pageSize=50'));
    expect(screen.getByText('Page 2 of 2')).toBeInTheDocument();
  });
});

describe('Screen of a channel', () => {
  it('shows the channel in the trail, and the two tabs', async () => {
    mockApi(routes());
    renderApp(`/channels/${CHANNEL_ID}`);
    expect(await screen.findByRole('heading', { name: 'Inventions', level: 1 })).toBeInTheDocument();
    expect(await trail()).toEqual(['Channels', 'Inventionschannel']);
    const tabs = within(screen.getByRole('navigation', { name: 'Channel' }));
    expect(tabs.getAllByRole('link').map((a) => a.textContent)).toEqual(['Videos', 'Settings']);
  });
});

describe('Registration in steps', () => {
  it('goes from the name to the finished channel, saving at each step', async () => {
    let current = { ...unconnected({ name: 'Cruzeiro', language: 'pt-BR', about: '' }), references: { sources: [], videos: 0 } };
    const calls = mockApi(
      routes({
        'POST /channels': { status: 201, body: current },
        'GET /channels/:id': () => ({ body: current }),
        'PATCH /channels/:id': (req) => {
          current = { ...current, ...(req.body as object) };
          return { body: current };
        },
      }),
    );
    renderApp('/channels/new');
    expect(await screen.findByRole('link', { name: 'Find one for me' })).toHaveAttribute('href', '/discovery');
    await userEvent.click(screen.getByRole('button', { name: 'Save and continue' }));
    expect(screen.getByText('Required.')).toBeInTheDocument();
    expect(screen.getByText('Choose a language.')).toBeInTheDocument();
    expect(calls.some((c) => c.method === 'POST')).toBe(false);
    await userEvent.type(screen.getByLabelText('Name of the channel'), 'Cruzeiro');
    await userEvent.selectOptions(screen.getByLabelText('Language of the videos'), 'pt-BR');
    await userEvent.click(screen.getByRole('button', { name: 'Save and continue' }));
    expect(calls.find((c) => c.method === 'POST' && c.path === '/channels')?.body).toEqual({ name: 'Cruzeiro', language: 'pt-BR' });

    await userEvent.type(await screen.findByLabelText('About the channel'), 'Short mornings');
    await userEvent.click(screen.getByRole('button', { name: 'Save and continue' }));
    expect(await screen.findByRole('heading', { name: 'Reference videos' })).toBeInTheDocument();
    expect(calls.find((c) => c.method === 'PATCH')?.body).toEqual({ about: 'Short mornings', durationMinMinutes: 8, durationMaxMinutes: 12 });

    await userEvent.click(screen.getByRole('button', { name: 'Continue' }));
    expect(await screen.findByRole('button', { name: 'Connect channel' })).toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: 'Leave for later' }));
    expect(await screen.findByRole('navigation', { name: 'Channel' })).toBeInTheDocument();
  });

  it('resumes an existing channel and renames it, without sending the unchanged language', async () => {
    const calls = mockApi(routes({ 'PATCH /channels/:id': { body: detail() } }));
    renderApp(`/channels/new?channel=${CHANNEL_ID}&step=channel`);
    const name = await screen.findByLabelText('Name of the channel');
    expect(name).toHaveValue('Inventions');
    await userEvent.type(name, ' BR');
    await userEvent.click(screen.getByRole('button', { name: 'Save and continue' }));
    expect(await screen.findByLabelText('About the channel')).toBeInTheDocument();
    expect(calls.find((c) => c.method === 'PATCH')?.body).toEqual({ name: 'Inventions BR' });
  });

  it('does not open later steps without a channel', async () => {
    mockApi(routes());
    renderApp('/channels/new?step=youtube');
    expect(await screen.findByLabelText('Name of the channel')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: '4. YouTube' })).not.toBeInTheDocument();
  });
});
