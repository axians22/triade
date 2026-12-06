import { act, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { mockApi } from '../../test/api-mock.ts';
import { CHANNEL_ID, detail } from '../../test/fixtures.ts';
import { renderApp } from '../../test/render.tsx';
import type { DiscoveryRun } from '../../lib/types.ts';
import { POLL_MS } from '../discovery/DiscoveryPage.tsx';
import { searchOutcome, seedError } from './ReferenceVideos.tsx';

const SETTINGS_TAB = `/channels/${CHANNEL_ID}/settings`;

const searchRun = (over: Partial<DiscoveryRun> = {}): DiscoveryRun => ({
  id: 'r9', status: 'DONE', trigger: 'channel', startedAt: '2026-12-02T10:00:00.000Z', finishedAt: '2026-12-02T10:00:20.000Z',
  unitsUsed: 106, unitsBudget: 3000, pairsPlanned: 1, pairsDone: 1, error: null, note: null, candidates: 1, ...over,
});

const withReferences = (references: unknown) => detail({ references });
/** The Reference videos card, once the page has loaded. */
const findReferences = async () => within((await screen.findByRole('heading', { name: 'Reference videos' })).closest('section')!);
/** Lets one poll interval pass. */
const poll = () =>
  act(async () => {
    await vi.advanceTimersByTimeAsync(POLL_MS);
  });

const outlier = (n: number) => ({ videoId: `v${n}`, title: `Outlier ${n}`, url: `https://www.youtube.com/watch?v=v${n}`, thumbnail: null, views: 150_000, ratio: 20, durationSeconds: 921, channelTitle: 'Some channel' });

describe('Reference videos of a channel', () => {
  afterEach(() => {
    vi.useRealTimers();
  });

  it('opens a pop-up with the videos, a page at a time, to watch on YouTube', async () => {
    const calls = mockApi({
      'GET /channels/:id': () => ({ body: withReferences({ sources: [{ seed: 'history', language: 'en' }], videos: 11 }) }),
      'GET /channels/:id/reference-videos': ({ query }) => {
        const page = Number(query.get('page'));
        return { body: { items: [outlier(page)], total: 11, page, pageSize: 10 } };
      },
    });
    renderApp(SETTINGS_TAB);
    await userEvent.click((await findReferences()).getByRole('button', { name: 'Watch videos' }));
    const dialog = within(screen.getByRole('dialog', { name: 'Watch reference videos' }));
    expect(await dialog.findByRole('link', { name: 'Outlier 1' })).toHaveAttribute('href', 'https://www.youtube.com/watch?v=v1');
    expect(dialog.getByText(/150K views/)).toHaveTextContent('×20.0 · 15:21');
    expect(dialog.getByText('Page 1 of 2')).toBeInTheDocument();
    await userEvent.click(dialog.getByRole('button', { name: 'Next' }));
    expect(await dialog.findByRole('link', { name: 'Outlier 2' })).toBeInTheDocument();
    expect(calls.filter((c) => c.path.includes('reference-videos'))).toHaveLength(2);
    await userEvent.click(dialog.getByRole('button', { name: 'Close' }));
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
  });

  it('shows the count and the sources; an admin searches a term and sees the new count when the run ends', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    let references = { sources: [{ seed: 'history', language: 'en' }], videos: 4 };
    let status: DiscoveryRun['status'] = 'RUNNING';
    const calls = mockApi({
      'GET /channels/:id': () => ({ body: withReferences(references) }),
      'POST /channels/:id/reference-search': { status: 202, body: searchRun({ status: 'QUEUED', candidates: 0, pairsDone: 0, unitsUsed: 0, finishedAt: null }) },
      // Another run is the latest one: the card follows its own run.
      'GET /discovery/runs': () => ({ body: { latest: searchRun({ id: 'other', trigger: 'manual' }), recent: [searchRun({ id: 'other', trigger: 'manual' }), searchRun({ status })] } }),
    });
    renderApp(SETTINGS_TAB);
    const box = await findReferences();
    expect(box.getByText('This channel has 4 reference videos.')).toBeInTheDocument();
    expect(box.getByText('history · English')).toBeInTheDocument();
    expect(box.getByRole('button', { name: 'Search again: history · English' })).toBeInTheDocument();
    expect(within(box.getByLabelText('Language')).getAllByRole('option').map((o) => o.textContent)).toEqual(['English', 'Portuguese', 'Spanish']);

    // The term is checked before anything is sent.
    await userEvent.click(box.getByRole('button', { name: 'Find reference videos' }));
    expect(box.getByText('Required.')).toBeInTheDocument();
    await userEvent.type(box.getByLabelText('Search term'), 'a<b');
    await userEvent.click(box.getByRole('button', { name: 'Find reference videos' }));
    expect(box.getByText(/A plain topic/)).toBeInTheDocument();
    expect(calls.some((c) => c.method === 'POST')).toBe(false);

    await userEvent.clear(box.getByLabelText('Search term'));
    await userEvent.type(box.getByLabelText('Search term'), '  ancient Rome ');
    await userEvent.selectOptions(box.getByLabelText('Language'), 'pt');
    await userEvent.click(box.getByRole('button', { name: 'Find reference videos' }));
    expect(await box.findByText(/Searching YouTube/)).toBeInTheDocument();
    expect(calls.find((c) => c.method === 'POST')).toMatchObject({ path: `/channels/${CHANNEL_ID}/reference-search`, body: { seed: 'ancient Rome', language: 'pt' } });
    expect(box.getByRole('button', { name: 'Find reference videos' })).toBeDisabled();
    expect(box.getByRole('button', { name: 'Search again: history · English' })).toBeDisabled();

    // Still running: the card keeps waiting.
    await poll();
    expect(box.getByText(/Searching YouTube/)).toBeInTheDocument();
    status = 'DONE';
    references = { sources: [{ seed: 'ancient Rome', language: 'pt' }, { seed: 'history', language: 'en' }], videos: 7 };
    await poll();
    expect(await box.findByText('Found 3 new reference videos. This channel now has 7 reference videos.')).toBeInTheDocument();
    expect(box.getByText('This channel has 7 reference videos.')).toBeInTheDocument();
    expect(box.getByText('ancient Rome · Portuguese')).toBeInTheDocument();
    expect(box.queryByText(/Searching YouTube/)).not.toBeInTheDocument();
    expect(box.getByRole('button', { name: 'Find reference videos' })).toBeEnabled();
    // The run ended: no further reads.
    const reads = calls.filter((c) => c.path === '/discovery/runs').length;
    await poll();
    await poll();
    expect(calls.filter((c) => c.path === '/discovery/runs').length).toBe(reads);
  });

  it('keeps waiting through a lost answer and gives up after four in a row', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    let lost = 3;
    mockApi({
      'GET /channels/:id': { body: withReferences({ sources: [{ seed: 'history', language: 'es' }], videos: 1 }) },
      'POST /channels/:id/reference-search': { status: 202, body: searchRun({ status: 'QUEUED', candidates: 0 }) },
      'GET /discovery/runs': () => (lost-- > 0 ? { status: 502, body: {} } : { body: { latest: searchRun({ candidates: 0, pairsDone: 0, note: 'youtube_quota_exceeded' }), recent: [searchRun({ candidates: 0, pairsDone: 0, note: 'youtube_quota_exceeded' })] } }),
    });
    renderApp(SETTINGS_TAB);
    const box = await findReferences();
    await userEvent.click(box.getByRole('button', { name: 'Search again: history · Spanish' }));
    await poll();
    await poll();
    await poll();
    expect(box.getByText(/Searching YouTube/)).toBeInTheDocument();
    await poll();
    // Stopped before the term was searched: nothing is said about the term.
    expect(await box.findByText('The search did not finish. Try again later.')).toBeInTheDocument();
    expect(box.queryByText(/No video stood out/)).not.toBeInTheDocument();

    lost = 99;
    await userEvent.click(box.getByRole('button', { name: 'Search again: history · Spanish' }));
    for (let i = 0; i < 4; i += 1) await poll();
    expect(box.queryByText(/Searching YouTube/)).not.toBeInTheDocument();
    expect(box.getByRole('button', { name: 'Find reference videos' })).toBeEnabled();
  });

  it('says when no video stood out, from the Search again button of a source', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    const calls = mockApi({
      'GET /channels/:id': { body: withReferences({ sources: [{ seed: 'history', language: 'es' }], videos: 1 }) },
      'POST /channels/:id/reference-search': { status: 202, body: searchRun({ status: 'QUEUED', candidates: 0 }) },
      'GET /discovery/runs': { body: { latest: searchRun({ candidates: 0 }), recent: [searchRun({ candidates: 0 })] } },
    });
    renderApp(SETTINGS_TAB);
    const box = await findReferences();
    expect(box.getByText('This channel has 1 reference video.')).toBeInTheDocument();
    await userEvent.click(box.getByRole('button', { name: 'Search again: history · Spanish' }));
    expect(calls.find((c) => c.method === 'POST')?.body).toEqual({ seed: 'history', language: 'es' });
    await poll();
    expect(await box.findByText('No video stood out for this term. Try a broader term.')).toBeInTheDocument();
    expect(box.getByText('This channel has 1 reference video.')).toBeInTheDocument();
  });

  it('explains a failed run, and a search refused because another one is running', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    let busy = true;
    mockApi({
      'GET /channels/:id': { body: withReferences({ sources: [], videos: 0 }) },
      'POST /channels/:id/reference-search': () => (busy ? { status: 409, body: { error: 'discovery_running' } } : { status: 202, body: searchRun({ status: 'QUEUED', candidates: 0 }) }),
      'GET /discovery/runs': { body: { latest: null, recent: [searchRun({ status: 'FAILED', error: 'youtube_key_missing', candidates: 0 })] } },
    });
    renderApp(SETTINGS_TAB);
    const box = await findReferences();
    expect(box.getByText('No reference videos yet.')).toBeInTheDocument();
    await userEvent.type(box.getByLabelText('Search term'), 'stoicism');
    await userEvent.click(box.getByRole('button', { name: 'Find reference videos' }));
    expect(await box.findByText(/Another search is running/)).toBeInTheDocument();
    expect(box.queryByText(/Searching YouTube/)).not.toBeInTheDocument();

    busy = false;
    await userEvent.click(box.getByRole('button', { name: 'Find reference videos' }));
    expect(await box.findByText(/Searching YouTube/)).toBeInTheDocument();
    expect(box.queryByText(/Another search is running/)).not.toBeInTheDocument();
    await poll();
    expect(await box.findByText(/No YouTube Data API key/)).toBeInTheDocument();
    expect(box.getByText('No reference videos yet.')).toBeInTheDocument();
  });

  it('words the outcome of a search from its run and the counts', () => {
    expect(searchOutcome(searchRun(), 0, 1)).toEqual({ tone: 'ok', text: 'Found 1 new reference video. This channel now has 1 reference video.', note: undefined });
    expect(searchOutcome(searchRun({ candidates: 0 }), 5, 5).text).toBe('No video stood out for this term. Try a broader term.');
    expect(searchOutcome(searchRun({ candidates: 1 }), 5, 5).text).toBe('This search found only videos the channel already has (5 reference videos). Try another term.');
    expect(searchOutcome(searchRun({ status: 'FAILED', error: 'youtube_key_invalid', candidates: 0 }), 5, 5)).toMatchObject({ tone: 'danger', text: expect.stringMatching(/^YouTube rejected the key/) });
    expect(searchOutcome(searchRun({ status: 'FAILED', error: 'odd', candidates: 0 }), 0, 0).text).toBe('The search failed (odd).');
    expect(searchOutcome(searchRun({ note: 'youtube_quota_exceeded', candidates: 0 }), 2, 2)).toMatchObject({ text: 'No video stood out for this term. Try a broader term.', note: expect.stringMatching(/daily quota ran out/) });
    expect(searchOutcome(searchRun({ note: 'budget_reached' }), 2, 4).note).toMatch(/quota budget of a run/);
    // The run is no longer among the latest ones: the counts still tell.
    expect(searchOutcome(null, 2, 4).tone).toBe('ok');
    expect(searchOutcome(null, 2, 2).text).toBe('No video stood out for this term. Try a broader term.');
  });

  it('checks the search term like the API does', () => {
    expect(seedError('')).toBe('Required.');
    expect(seedError('a')).toMatch(/Between 2 and 60/);
    expect(seedError('a'.repeat(61))).toMatch(/Between 2 and 60/);
    expect(seedError('a{b}')).toMatch(/plain topic/);
    expect(seedError('ancient Rome')).toBeUndefined();
  });
});
