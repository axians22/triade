import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { ADMIN, mockApi, MODERATOR } from '../../test/api-mock.ts';
import { renderApp } from '../../test/render.tsx';
import type { DiscoveryRun, NicheCandidate } from '../../lib/types.ts';

const NICHE_ID = '33333333-3333-4333-8333-333333333333';

const run = (over: Partial<DiscoveryRun> = {}): DiscoveryRun => ({
  id: 'r1', status: 'DONE', trigger: 'manual', startedAt: '2026-11-30T10:00:00.000Z', finishedAt: '2026-11-30T10:05:00.000Z',
  unitsUsed: 1414, unitsBudget: 3000, pairsPlanned: 30, pairsDone: 12, error: null, note: null, candidates: 2, ...over,
});

const candidate = (over: Partial<NicheCandidate> = {}): NicheCandidate => ({
  id: 'c1', runId: 'r1', runStartedAt: '2026-11-30T10:00:00.000Z', seed: 'history', language: 'en', score: 34.8,
  outlierCount: 4, outlierChannels: 3, medianRatio: 11.5, medianOutlierViews: 35000,
  samples: [{
    videoId: 'h1', title: 'The empire that vanished', url: 'https://www.youtube.com/watch?v=h1', views: 50000, ratio: 10,
    channelId: 'A', channelTitle: 'Channel A', channelUrl: 'https://www.youtube.com/channel/A', publishedAt: '2026-11-20T10:00:00Z', durationSeconds: 900,
    thumbnail: 'https://i.ytimg.com/vi/h1/mqdefault.jpg',
  }],
  draftStatus: 'ok', draftError: null,
  draft: {
    nicheName: 'Forgotten empires explained', summary: 'Calm long explainers about lost empires get 10x views.', format: 'long',
    north: { narrator: 'A calm storyteller', theme: 'Lost empires', promise: 'One empire in 20 minutes', structure: 'Hook, rise, fall', tone: 'Plain', audience: 'Adults', forbidden: ['politics'] },
  },
  status: 'NEW', createdNicheId: null, createdAt: '2026-11-30T10:04:00.000Z', ...over,
});

describe('Discovery page', () => {
  it('shows the latest run and the candidates ranked, with the draft north and the outlier videos', async () => {
    const calls = mockApi({
      'GET /auth/me': { body: { user: ADMIN } },
      'GET /discovery/runs': { body: { latest: run(), recent: [run()] } },
      'GET /discovery/candidates': { body: [candidate(), candidate({ id: 'c2', seed: 'space', language: 'pt', score: 12, draft: null, draftStatus: 'missing' })] },
    });
    renderApp('/discovery');
    const first = (await screen.findByRole('heading', { name: 'Forgotten empires explained' })).closest('li')!;
    expect(screen.getByText(/Searched 12 of 30/)).toBeInTheDocument();
    expect(screen.getByText(/1,414 of 3,000 quota units/)).toBeInTheDocument();
    expect(within(first).getByText('Score 34.8')).toBeInTheDocument();
    expect(within(first).getByText('×11.5')).toBeInTheDocument();
    expect(within(first).getByText('A calm storyteller')).toBeInTheDocument();
    const video = within(first).getByRole('link', { name: 'The empire that vanished' });
    expect(video).toHaveAttribute('href', 'https://www.youtube.com/watch?v=h1');
    expect(within(first).getByText('Channel A')).toBeInTheDocument();
    expect(screen.getByRole('heading', { name: 'space' }).closest('li')).toHaveTextContent(/No AI draft/);
    expect(calls.find((c) => c.path.startsWith('/discovery/candidates'))!.query.get('status')).toBe('NEW');

    // The language filter goes to the API.
    await userEvent.selectOptions(screen.getByLabelText('Language'), 'pt');
    await waitFor(() => expect(calls.some((c) => c.query.get('language') === 'pt')).toBe(true));
    // Discovery is the first menu item.
    expect(screen.getAllByRole('link', { name: 'Discovery' })[0]).toHaveAttribute('href', '/discovery');
  });

  it('words a search made from a niche page: its run and its candidate without a draft', async () => {
    mockApi({
      'GET /auth/me': { body: { user: MODERATOR } },
      'GET /discovery/runs': { body: { latest: run({ trigger: 'niche', note: 'budget_reached' }), recent: [] } },
      'GET /discovery/candidates': { body: [candidate({ draft: null, draftStatus: 'skipped', status: 'CREATED' })] },
    });
    renderApp('/discovery');
    expect(await screen.findByText(/Search from a niche page/)).toBeInTheDocument();
    expect(screen.getByText('The search stopped at the quota budget of a run (Settings › Discovery).')).toBeInTheDocument();
    expect(screen.queryByText(/not searched yet/)).not.toBeInTheDocument();
    expect(screen.queryByText(/no AI provider has a key/i)).not.toBeInTheDocument();
  });

  it('runs now and shows the progress', async () => {
    let started = false;
    mockApi({
      'GET /auth/me': { body: { user: ADMIN } },
      'GET /discovery/runs': () => ({ body: { latest: started ? run({ status: 'RUNNING', pairsDone: 3, unitsUsed: 330 }) : null, recent: [] } }),
      'POST /discovery/runs': () => {
        started = true;
        return { status: 202, body: run({ status: 'QUEUED', pairsDone: 0, pairsPlanned: 0, unitsUsed: 0, candidates: 0 }) };
      },
      'GET /discovery/candidates': { body: [] },
    });
    renderApp('/discovery');
    expect(await screen.findByText('No run yet.')).toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: 'Run now' }));
    expect(await screen.findByText('Running')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Running…' })).toBeDisabled();
  });

  it('creates a niche from a candidate and links to it; dismisses another', async () => {
    const calls = mockApi({
      'GET /auth/me': { body: { user: ADMIN } },
      'GET /discovery/runs': { body: { latest: run(), recent: [run()] } },
      'GET /discovery/candidates': { body: [candidate(), candidate({ id: 'c2', draft: null, draftStatus: 'failed', seed: 'space' })] },
      'POST /discovery/candidates/:id/create-niche': (_req, p) => ({ status: 201, body: { nicheId: NICHE_ID, candidate: candidate({ id: p.id, status: 'CREATED', createdNicheId: NICHE_ID }) } }),
      'POST /discovery/candidates/:id/dismiss': (_req, p) => ({ body: candidate({ id: p.id, seed: 'space', draft: null, status: 'DISMISSED' }) }),
    });
    renderApp('/discovery');
    const first = (await screen.findByRole('heading', { name: 'Forgotten empires explained' })).closest('li')!;
    await userEvent.click(within(first).getByRole('button', { name: 'Create niche' }));
    expect(await within(first).findByRole('link', { name: 'Open niche' })).toHaveAttribute('href', `/niches/${NICHE_ID}`);
    expect(within(first).queryByRole('button', { name: 'Create niche' })).not.toBeInTheDocument();
    expect(calls.some((c) => c.method === 'POST' && c.path === '/discovery/candidates/c1/create-niche')).toBe(true);

    const second = screen.getByRole('heading', { name: 'space' }).closest('li')!;
    await userEvent.click(within(second).getByRole('button', { name: 'Dismiss' }));
    expect(await within(second).findByText('Dismissed')).toBeInTheDocument();
  });

  it('explains how to add the YouTube key when there is nothing yet, and shows a missing-key failure', async () => {
    mockApi({
      'GET /auth/me': { body: { user: ADMIN } },
      'GET /discovery/runs': { body: { latest: run({ status: 'FAILED', error: 'youtube_key_missing', unitsUsed: 0, candidates: 0 }), recent: [] } },
      'GET /discovery/candidates': { body: [] },
    });
    renderApp('/discovery');
    expect(await screen.findByText(/No YouTube Data API key/)).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Settings › API keys › YouTube Data API' })).toHaveAttribute('href', '/settings');
    expect(screen.getByText(/restricted to the YouTube Data API v3/)).toBeInTheDocument();
  });

  it('lets a moderator read but not run, create or dismiss', async () => {
    mockApi({
      'GET /auth/me': { body: { user: MODERATOR } },
      'GET /discovery/runs': { body: { latest: run(), recent: [run()] } },
      'GET /discovery/candidates': { body: [candidate()] },
    });
    renderApp('/discovery');
    await screen.findByRole('heading', { name: 'Forgotten empires explained' });
    expect(screen.queryByRole('button', { name: 'Run now' })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Create niche' })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Dismiss' })).not.toBeInTheDocument();
  });

  it('lists every niche by default and only the picked one after the Niche select', async () => {
    const calls = mockApi({
      'GET /auth/me': { body: { user: MODERATOR } },
      'GET /discovery/runs': { body: { latest: run(), recent: [run()] } },
      'GET /discovery/seeds': { body: ['history', 'space'] },
      'GET /discovery/candidates': (req) => ({ body: req.query.get('seed') === 'space' ? [candidate({ id: 'c2', seed: 'space', draft: null, draftStatus: 'missing' })] : [candidate(), candidate({ id: 'c2', seed: 'space', draft: null, draftStatus: 'missing' })] }),
    });
    renderApp('/discovery');
    await screen.findByRole('heading', { name: 'Forgotten empires explained' });
    const select = screen.getByLabelText('Niche');
    expect(select).toHaveValue('');
    expect(await within(select).findByRole('option', { name: 'Space' })).toBeInTheDocument();
    expect(within(select).getAllByRole('option').map((o) => o.textContent)).toEqual(['All niches', 'History', 'Space']);
    expect(calls.find((c) => c.path.startsWith('/discovery/candidates'))!.query.has('seed')).toBe(false);

    await userEvent.selectOptions(select, 'space');
    await waitFor(() => expect(screen.queryByRole('heading', { name: 'Forgotten empires explained' })).not.toBeInTheDocument());
    expect(screen.getByRole('heading', { name: 'space' })).toBeInTheDocument();
    expect(calls.findLast((c) => c.path.startsWith('/discovery/candidates'))!.query.get('seed')).toBe('space');

    await userEvent.selectOptions(select, '');
    expect(await screen.findByRole('heading', { name: 'Forgotten empires explained' })).toBeInTheDocument();
    // The list of niches does not depend on the other filters: it was read once.
    expect(calls.filter((c) => c.path === '/discovery/seeds')).toHaveLength(1);
  });

  it('a niche with nothing under the filters says so, without the first-time setup steps', async () => {
    mockApi({
      'GET /auth/me': { body: { user: ADMIN } },
      'GET /discovery/runs': { body: { latest: run(), recent: [run()] } },
      'GET /discovery/seeds': { body: ['history', 'space'] },
      'GET /discovery/candidates': (req) => ({ body: req.query.get('seed') ? [] : [candidate()] }),
    });
    renderApp('/discovery');
    await screen.findByRole('heading', { name: 'Forgotten empires explained' });
    await userEvent.selectOptions(screen.getByLabelText('Niche'), await screen.findByRole('option', { name: 'Space' }));
    expect(await screen.findByRole('heading', { name: 'Nothing matches these filters' })).toBeInTheDocument();
    expect(screen.getByText(/No new candidates for the niche “space”/)).toBeInTheDocument();
    expect(screen.queryByText(/Create an API key/)).not.toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: 'Show all niches' }));
    expect(await screen.findByRole('heading', { name: 'Forgotten empires explained' })).toBeInTheDocument();
    expect(screen.getByLabelText('Niche')).toHaveValue('');
  });

  it('shows the answer to the latest filter, even when an older one arrives later', async () => {
    let releaseSlow: (() => void) | undefined;
    const slow = new Promise<void>((resolve) => (releaseSlow = resolve));
    mockApi({
      'GET /auth/me': { body: { user: MODERATOR } },
      'GET /discovery/runs': { body: { latest: run(), recent: [run()] } },
      'GET /discovery/seeds': { body: ['history', 'space'] },
      'GET /discovery/candidates': async (req) => {
        if (req.query.get('seed') === 'history') {
          await slow;
          return { body: [candidate()] };
        }
        return { body: [candidate({ id: 'c2', seed: 'space', draft: null, draftStatus: 'missing' })] };
      },
    });
    renderApp('/discovery');
    const select = await screen.findByLabelText('Niche');
    await within(select).findByRole('option', { name: 'Space' });
    await userEvent.selectOptions(select, 'history');
    await userEvent.selectOptions(select, 'space');
    expect(await screen.findByRole('heading', { name: 'space' })).toBeInTheDocument();
    releaseSlow?.();
    await new Promise((resolve) => setTimeout(resolve, 50));
    expect(screen.queryByRole('heading', { name: 'Forgotten empires explained' })).not.toBeInTheDocument();
    expect(screen.getByRole('heading', { name: 'space' })).toBeInTheDocument();
  });
});
