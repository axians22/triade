import { fireEvent, act, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { ADMIN, mockApi, MODERATOR } from '../../test/api-mock.ts';
import { channel, NICHE_ID, north } from '../../test/fixtures.ts';
import { renderApp } from '../../test/render.tsx';
import type { DiscoveryRun } from '../../lib/types.ts';
import { POLL_MS } from '../discovery/DiscoveryPage.tsx';
import { searchOutcome, seedError } from './ReferenceVideos.tsx';
import { draftToNorth, emptyNorthDraft, validateNorth } from './north-form.ts';

describe('north form', () => {
  it('requires the text fields, checks durations and the 10,000 character total', () => {
    const e = validateNorth({ ...emptyNorthDraft(), durationMinMinutes: '20', durationMaxMinutes: '10' });
    expect(e.narrator).toBe('Required.');
    expect(e.closingCall).toBeUndefined();
    expect(e.durationMinMinutes).toMatch(/more than the maximum/);
    const long = { ...emptyNorthDraft(), narrator: 'a'.repeat(2000), centralTheme: 'b'.repeat(2000), promise: 'c', structure: 'd'.repeat(4000), toneAndVocabulary: 'e'.repeat(2000), audience: 'f'.repeat(1000) };
    expect(validateNorth(long)['']).toMatch(/more than 10,000/);
  });

  it('splits lists one item per line', () => {
    const n = draftToNorth({ ...emptyNorthDraft(), forbiddenTopics: ' a \n\n b ', voices: 'x' });
    expect(n.forbiddenTopics).toEqual(['a', 'b']);
    expect(n.variations.voices).toEqual(['x']);
  });
});

/** The niches on the list, in order. */
const names = () => screen.getAllByRole('heading', { level: 2 }).map((h) => h.textContent);

/** The card of one niche on the list. */
const card = (name: string) => within(screen.getByRole('heading', { name }).closest('section')!);

const nameEntry = (chosen: string | null) => ({ language: 'pt-BR', createdAt: '2026-12-01T12:00:00.000Z', chosen, names: [{ name: 'Minuto de Reflexão', why: 'Names the promise.' }, { name: 'Luz Serena', why: 'Names the mood.' }] });
const chosenNiche = (chosen: string | null) => ({ id: NICHE_ID, name: 'Inventions', slug: 'inventions', createdAt: '', north: north(1), channelNameIdeas: [nameEntry(chosen)] });

describe('Niches pages', () => {
  it('lists niches with their north version and creates a niche', async () => {
    const calls = mockApi({
      'GET /auth/me': { body: { user: ADMIN } },
      'GET /niches': { body: [{ id: NICHE_ID, name: 'Inventions', slug: 'inventions', createdAt: '', northVersion: 2, languages: [] }, { id: 'n2', name: 'Space', slug: 'space', createdAt: '', northVersion: null, languages: [] }] },
      'POST /niches': { body: { id: NICHE_ID, name: 'Oceans', slug: 'oceans', createdAt: '', north: null } },
      'GET /niches/:id': { body: { id: NICHE_ID, name: 'Oceans', slug: 'oceans', createdAt: '', north: null } },
      'GET /niches/:id/norths': { body: [] },
      'GET /channels': { body: [channel()] },
    });
    renderApp('/niches');
    expect(await screen.findByText('Content v2')).toBeInTheDocument();
    expect(screen.getByText('No content yet')).toBeInTheDocument();
    // Each niche shows its channels; the name opens the channel page.
    expect(screen.getByRole('link', { name: 'Inventions EN' })).toHaveAttribute('href', `/channels/${channel().id}`);
    expect(screen.getByText('No channel yet: open the niche to connect one.')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'New niche (Discovery)' })).toHaveAttribute('href', '/discovery');
    // The form to create a niche by hand opens from its button, and Cancel closes it again.
    expect(screen.queryByLabelText('Slug')).not.toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: 'New niche by hand' }));
    await userEvent.click(screen.getByRole('button', { name: 'Cancel' }));
    expect(screen.queryByLabelText('Slug')).not.toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: 'New niche by hand' }));
    await userEvent.type(screen.getByLabelText('Slug'), 'Bad Slug');
    await userEvent.click(screen.getByRole('button', { name: 'Create niche' }));
    expect(screen.getByText('Required.')).toBeInTheDocument();
    expect(screen.getByText(/single hyphens/)).toBeInTheDocument();
    await userEvent.clear(screen.getByLabelText('Slug'));
    await userEvent.type(screen.getByLabelText('Name'), 'Oceans');
    await userEvent.click(screen.getByRole('button', { name: 'Create niche' }));
    expect(await screen.findByRole('heading', { name: 'Oceans' })).toBeInTheDocument();
    expect(calls.find((c) => c.method === 'POST')?.body).toEqual({ name: 'Oceans' });
    // No north yet: the admin sees the editor right away.
    expect(screen.getByLabelText('Narrator')).toBeInTheDocument();
  });

  it('lists every niche by default and only those of the picked country after the Country select', async () => {
    mockApi({
      'GET /auth/me': { body: { user: MODERATOR } },
      'GET /channels': { body: [] },
      'GET /niches': {
        body: [
          { id: NICHE_ID, name: 'Inventions', slug: 'inventions', createdAt: '', northVersion: 1, languages: ['en'] },
          { id: 'n2', name: 'Motivação', slug: 'motivacao', createdAt: '', northVersion: 1, languages: ['pt', 'pt-BR'] },
          { id: 'n3', name: 'Both', slug: 'both', createdAt: '', northVersion: 1, languages: ['en-US', 'pt-BR'] },
          { id: 'n4', name: 'By hand', slug: 'by-hand', createdAt: '', northVersion: null, languages: [] },
        ],
      },
    });
    renderApp('/niches');
    await screen.findByRole('heading', { name: 'Inventions' });
    const select = screen.getByLabelText('Country');
    expect(select).toHaveValue('');
    expect(within(select).getAllByRole('option').map((o) => o.textContent)).toEqual(['All countries', '🇧🇷 Brazil', '🇺🇸 United States']);
    expect(names()).toEqual(['Inventions', 'Motivação', 'Both', 'By hand']);
    // Each niche says its countries, in words for a screen reader and as flags for the eye.
    expect(card('Both').getByText('United States, Brazil')).toBeInTheDocument();
    expect(card('Both').getByText('🇺🇸 🇧🇷')).toBeInTheDocument();
    expect(card('Motivação').getByText('Brazil')).toBeInTheDocument();
    expect(card('By hand').queryByText(/Brazil|United States/)).not.toBeInTheDocument();

    await userEvent.selectOptions(select, 'BR');
    expect(names()).toEqual(['Motivação', 'Both']);
    await userEvent.selectOptions(select, 'US');
    expect(names()).toEqual(['Inventions', 'Both']);
    await userEvent.selectOptions(select, '');
    expect(names()).toEqual(['Inventions', 'Motivação', 'Both', 'By hand']);
  });

  it('has no Country select while no niche has a language', async () => {
    mockApi({ 'GET /auth/me': { body: { user: MODERATOR } }, 'GET /channels': { body: [] }, 'GET /niches': { body: [{ id: NICHE_ID, name: 'Inventions', slug: 'inventions', createdAt: '', northVersion: 1, languages: [] }] } });
    renderApp('/niches');
    await screen.findByRole('heading', { name: 'Inventions' });
    expect(screen.queryByLabelText('Country')).not.toBeInTheDocument();
  });

  it('shows the current north and history, and saves an edit as a new version', async () => {
    let versions = [north(2), north(1)];
    const calls = mockApi({
      'GET /auth/me': { body: { user: ADMIN } },
      'GET /niches/:id': () => ({ body: { id: NICHE_ID, name: 'Inventions', slug: 'inventions', createdAt: '', north: versions[0] } }),
      'GET /niches/:id/norths': () => ({ body: versions }),
      'PUT /niches/:id/north': (req) => {
        const saved = { ...north(3), ...(req.body as object) };
        versions = [saved, ...versions];
        return { body: saved };
      },
    });
    renderApp(`/niches/${NICHE_ID}`);
    expect(await screen.findByText('Current version: v2')).toBeInTheDocument();
    expect(screen.getByText('A calm historian')).toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: 'View v1' }));
    expect(screen.getByRole('button', { name: 'Hide v1' })).toHaveAttribute('aria-expanded', 'true');

    await userEvent.click(screen.getByRole('button', { name: 'Edit content' }));
    const narrator = screen.getByLabelText('Narrator');
    await userEvent.clear(narrator);
    await userEvent.click(screen.getByRole('button', { name: 'Save as a new version' }));
    expect(await screen.findByText('Required.')).toBeInTheDocument();
    await userEvent.type(narrator, 'A curious engineer');
    await userEvent.click(screen.getByRole('button', { name: 'Save as a new version' }));
    expect(await screen.findByText('Current version: v3')).toBeInTheDocument();
    expect(screen.getByText('Content saved as version 3.')).toBeInTheDocument();
    expect(calls.find((c) => c.method === 'PUT')?.body).toMatchObject({ narrator: 'A curious engineer', forbiddenTopics: ['politics'], variations: { music: ['piano'] } });
    expect(screen.getByText('A curious engineer')).toBeInTheDocument();
  });

  it('maps API field errors to the form', async () => {
    mockApi({
      'GET /auth/me': { body: { user: ADMIN } },
      'GET /niches/:id': { body: { id: NICHE_ID, name: 'Inventions', slug: 'inventions', createdAt: '', north: north(1) } },
      'GET /niches/:id/norths': { body: [north(1)] },
      'PUT /niches/:id/north': { status: 400, body: { error: 'validation_failed', details: [{ path: 'variations.voices', message: 'Too many items' }] } },
    });
    renderApp(`/niches/${NICHE_ID}`);
    await userEvent.click(await screen.findByRole('button', { name: 'Edit content' }));
    await userEvent.click(screen.getByRole('button', { name: 'Save as a new version' }));
    expect(await screen.findByText('Too many items')).toBeInTheDocument();
  });

  it('is read-only for moderators and shows niche_in_use on delete', async () => {
    mockApi({
      'GET /auth/me': { body: { user: MODERATOR } },
      'GET /niches/:id': { body: { id: NICHE_ID, name: 'Inventions', slug: 'inventions', createdAt: '', north: north(1) } },
      'GET /niches/:id/norths': { body: [north(1)] },
    });
    renderApp(`/niches/${NICHE_ID}`);
    expect(await screen.findByText('Current version: v1')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Edit content' })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Delete niche' })).not.toBeInTheDocument();
  });

  it('shows why a niche cannot be deleted', async () => {
    mockApi({
      'GET /auth/me': { body: { user: ADMIN } },
      'GET /niches/:id': { body: { id: NICHE_ID, name: 'Inventions', slug: 'inventions', createdAt: '', north: north(1) } },
      'GET /niches/:id/norths': { body: [north(1)] },
      'DELETE /niches/:id': { status: 409, body: { error: 'niche_in_use' } },
    });
    vi.spyOn(window, 'confirm').mockReturnValue(true);
    renderApp(`/niches/${NICHE_ID}`);
    await userEvent.click(await screen.findByRole('button', { name: 'Delete niche' }));
    await waitFor(() => expect(screen.getByText(/still has channels or videos/)).toBeInTheDocument());
    expect(within(document.body).getByRole('heading', { name: 'Inventions' })).toBeInTheDocument();
  });

  it('asks for channel names in a language and lists them with their handle', async () => {
    const ideas = [{ language: 'pt-BR', createdAt: '2026-12-01T12:00:00.000Z', names: [{ name: 'Minuto de Reflexão', why: 'Names the promise.' }, { name: 'Luz Serena', why: 'Names the mood.' }] }];
    const calls = mockApi({
      'GET /auth/me': { body: { user: ADMIN } },
      'GET /niches/:id': { body: { id: NICHE_ID, name: 'Inventions', slug: 'inventions', createdAt: '', north: north(1), channelNameIdeas: [] } },
      'GET /niches/:id/norths': { body: [north(1)] },
      'POST /niches/:id/channel-names': { body: { id: NICHE_ID, name: 'Inventions', slug: 'inventions', createdAt: '', north: north(1), channelNameIdeas: ideas } },
    });
    renderApp(`/niches/${NICHE_ID}`);
    expect(await screen.findByText(/No ideas yet. Choose a language/)).toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: 'Suggest names' }));
    expect(screen.getByText('Required.')).toBeInTheDocument();
    await userEvent.type(screen.getByLabelText('Language of the channel'), 'portuguese');
    await userEvent.click(screen.getByRole('button', { name: 'Suggest names' }));
    expect(screen.getByText(/A language tag such as/)).toBeInTheDocument();
    expect(calls.some((c) => c.method === 'POST')).toBe(false);
    await userEvent.clear(screen.getByLabelText('Language of the channel'));
    await userEvent.type(screen.getByLabelText('Language of the channel'), 'pt-BR');
    await userEvent.click(screen.getByRole('button', { name: 'Suggest names' }));
    const list = within(await screen.findByRole('region', { name: 'Names in pt-BR' }));
    expect(list.getByRole('option', { name: 'Minuto de Reflexão' })).toBeInTheDocument();
    expect(list.getByRole('option', { name: 'Luz Serena' })).toBeInTheDocument();
    expect(list.queryByText('Names the mood.')).not.toBeInTheDocument();
    expect(calls.find((c) => c.method === 'POST')).toMatchObject({ path: `/niches/${NICHE_ID}/channel-names`, body: { language: 'pt-BR' } });
  });

  it('saves the name chosen in the select and shows it next to Connect a channel', async () => {
    const calls = mockApi({
      'GET /auth/me': { body: { user: ADMIN } },
      'GET /niches/:id': { body: chosenNiche(null) },
      'GET /niches/:id/norths': { body: [north(1)] },
      'GET /channels': { body: [] },
      'PUT /niches/:id/channel-names/choice': { body: chosenNiche('Minuto de Reflexão') },
    });
    renderApp(`/niches/${NICHE_ID}`);
    const select = await screen.findByLabelText('Channel name (pt-BR)');
    expect(screen.queryByRole('list', { name: 'Chosen channel names' })).not.toBeInTheDocument();
    await userEvent.selectOptions(select, 'Minuto de Reflexão');
    const chosen = within(await screen.findByRole('list', { name: 'Chosen channel names' }));
    expect(chosen.getByText('Minuto de Reflexão')).toBeInTheDocument();
    expect(chosen.getByText('@MinutodeReflexao')).toBeInTheDocument();
    expect(select).toHaveValue('Minuto de Reflexão');
    expect(within(screen.getByRole('region', { name: 'Names in pt-BR' })).getByText('Names the promise.')).toBeInTheDocument();
    expect(calls.find((c) => c.method === 'PUT')).toMatchObject({ path: `/niches/${NICHE_ID}/channel-names/choice`, body: { language: 'pt-BR', name: 'Minuto de Reflexão' } });
  });

  it('stays usable while saving and sends quick changes in order', async () => {
    const calls = mockApi({
      'GET /auth/me': { body: { user: ADMIN } },
      'GET /niches/:id': { body: chosenNiche(null) },
      'GET /niches/:id/norths': { body: [north(1)] },
      'GET /channels': { body: [] },
      'PUT /niches/:id/channel-names/choice': { body: chosenNiche('Luz Serena') },
    });
    renderApp(`/niches/${NICHE_ID}`);
    const select = await screen.findByLabelText('Channel name (pt-BR)');
    fireEvent.change(select, { target: { value: 'Minuto de Reflexão' } });
    expect(select).toBeEnabled();
    fireEvent.change(select, { target: { value: 'Luz Serena' } });
    await waitFor(() => expect(select).toHaveAttribute('aria-busy', 'false'));
    expect(calls.filter((c) => c.method === 'PUT').map((c) => (c.body as { name: string }).name)).toEqual(['Minuto de Reflexão', 'Luz Serena']);
    expect(select).toHaveValue('Luz Serena');
  });

  it('keeps the stored choice when saving fails', async () => {
    mockApi({
      'GET /auth/me': { body: { user: ADMIN } },
      'GET /niches/:id': { body: { id: NICHE_ID, name: 'Inventions', slug: 'inventions', createdAt: '', north: north(1), channelNameIdeas: [{ language: 'en', createdAt: '2026-12-01T12:00:00.000Z', chosen: null, names: [{ name: 'Quiet Minute', why: 'Short and calm.' }] }] } },
      'GET /niches/:id/norths': { body: [north(1)] },
      'GET /channels': { body: [] },
      'PUT /niches/:id/channel-names/choice': { status: 400, body: { error: 'validation_failed' } },
    });
    renderApp(`/niches/${NICHE_ID}`);
    const select = await screen.findByLabelText('Channel name (en)');
    await userEvent.selectOptions(select, 'Quiet Minute');
    expect(await screen.findByText(/no longer in this list/)).toBeInTheDocument();
    expect(select).toHaveValue('');
  });

  it('shows the ideas to a moderator without the form', async () => {
    mockApi({
      'GET /auth/me': { body: { user: MODERATOR } },
      'GET /niches/:id': { body: { id: NICHE_ID, name: 'Inventions', slug: 'inventions', createdAt: '', north: north(1), channelNameIdeas: [{ language: 'en', createdAt: '2026-12-01T12:00:00.000Z', names: [{ name: 'Quiet Minute', why: 'Short and calm.' }] }] } },
      'GET /niches/:id/norths': { body: [north(1)] },
    });
    renderApp(`/niches/${NICHE_ID}`);
    expect(await screen.findByText('Quiet Minute')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Suggest names' })).not.toBeInTheDocument();
    expect(screen.queryByLabelText('Channel name (en)')).not.toBeInTheDocument();
  });
});

const searchRun = (over: Partial<DiscoveryRun> = {}): DiscoveryRun => ({
  id: 'r9', status: 'DONE', trigger: 'niche', startedAt: '2026-12-02T10:00:00.000Z', finishedAt: '2026-12-02T10:00:20.000Z',
  unitsUsed: 106, unitsBudget: 3000, pairsPlanned: 1, pairsDone: 1, error: null, note: null, candidates: 1, ...over,
});

const nicheBody = (references: unknown) => ({ id: NICHE_ID, name: 'Inventions', slug: 'inventions', createdAt: '', north: north(1), channelNameIdeas: [], references });
/** The Reference videos card, once the page has loaded. */
const findReferences = async () => within((await screen.findByRole('heading', { name: 'Reference videos' })).closest('section')!);
/** Lets one poll interval pass. */
const poll = () =>
  act(async () => {
    await vi.advanceTimersByTimeAsync(POLL_MS);
  });

describe('Reference videos of a niche', () => {
  afterEach(() => {
    vi.useRealTimers();
  });

  it('shows the count and the sources; an admin searches a term and sees the new count when the run ends', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    let references = { sources: [{ seed: 'history', language: 'en' }], videos: 4 };
    let status: DiscoveryRun['status'] = 'RUNNING';
    const calls = mockApi({
      'GET /auth/me': { body: { user: ADMIN } },
      'GET /niches/:id': () => ({ body: nicheBody(references) }),
      'GET /niches/:id/norths': { body: [north(1)] },
      'POST /niches/:id/reference-search': { status: 202, body: searchRun({ status: 'QUEUED', candidates: 0, pairsDone: 0, unitsUsed: 0, finishedAt: null }) },
      // Another run is the latest one: the card follows its own run.
      'GET /discovery/runs': () => ({ body: { latest: searchRun({ id: 'other', trigger: 'manual' }), recent: [searchRun({ id: 'other', trigger: 'manual' }), searchRun({ status })] } }),
    });
    renderApp(`/niches/${NICHE_ID}`);
    const box = await findReferences();
    expect(box.getByText('This niche has 4 reference videos.')).toBeInTheDocument();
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
    expect(calls.find((c) => c.method === 'POST')).toMatchObject({ path: `/niches/${NICHE_ID}/reference-search`, body: { seed: 'ancient Rome', language: 'pt' } });
    expect(box.getByRole('button', { name: 'Find reference videos' })).toBeDisabled();
    expect(box.getByRole('button', { name: 'Search again: history · English' })).toBeDisabled();

    // Still running: the card keeps waiting.
    await poll();
    expect(box.getByText(/Searching YouTube/)).toBeInTheDocument();
    status = 'DONE';
    references = { sources: [{ seed: 'ancient Rome', language: 'pt' }, { seed: 'history', language: 'en' }], videos: 7 };
    await poll();
    expect(await box.findByText('Found 3 new reference videos. This niche now has 7 reference videos.')).toBeInTheDocument();
    expect(box.getByText('This niche has 7 reference videos.')).toBeInTheDocument();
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
      'GET /auth/me': { body: { user: ADMIN } },
      'GET /niches/:id': { body: nicheBody({ sources: [{ seed: 'history', language: 'es' }], videos: 1 }) },
      'GET /niches/:id/norths': { body: [north(1)] },
      'POST /niches/:id/reference-search': { status: 202, body: searchRun({ status: 'QUEUED', candidates: 0 }) },
      'GET /discovery/runs': () => (lost-- > 0 ? { status: 502, body: {} } : { body: { latest: searchRun({ candidates: 0, pairsDone: 0, note: 'youtube_quota_exceeded' }), recent: [searchRun({ candidates: 0, pairsDone: 0, note: 'youtube_quota_exceeded' })] } }),
    });
    renderApp(`/niches/${NICHE_ID}`);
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
      'GET /auth/me': { body: { user: ADMIN } },
      'GET /niches/:id': { body: nicheBody({ sources: [{ seed: 'history', language: 'es' }], videos: 1 }) },
      'GET /niches/:id/norths': { body: [north(1)] },
      'POST /niches/:id/reference-search': { status: 202, body: searchRun({ status: 'QUEUED', candidates: 0 }) },
      'GET /discovery/runs': { body: { latest: searchRun({ candidates: 0 }), recent: [searchRun({ candidates: 0 })] } },
    });
    renderApp(`/niches/${NICHE_ID}`);
    const box = await findReferences();
    expect(box.getByText('This niche has 1 reference video.')).toBeInTheDocument();
    await userEvent.click(box.getByRole('button', { name: 'Search again: history · Spanish' }));
    expect(calls.find((c) => c.method === 'POST')?.body).toEqual({ seed: 'history', language: 'es' });
    await poll();
    expect(await box.findByText('No video stood out for this term. Try a broader term.')).toBeInTheDocument();
    expect(box.getByText('This niche has 1 reference video.')).toBeInTheDocument();
  });

  it('explains a failed run, and a search refused because another one is running', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    let busy = true;
    mockApi({
      'GET /auth/me': { body: { user: ADMIN } },
      'GET /niches/:id': { body: nicheBody({ sources: [], videos: 0 }) },
      'GET /niches/:id/norths': { body: [north(1)] },
      'POST /niches/:id/reference-search': () => (busy ? { status: 409, body: { error: 'discovery_running' } } : { status: 202, body: searchRun({ status: 'QUEUED', candidates: 0 }) }),
      'GET /discovery/runs': { body: { latest: null, recent: [searchRun({ status: 'FAILED', error: 'youtube_key_missing', candidates: 0 })] } },
    });
    renderApp(`/niches/${NICHE_ID}`);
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

  it('shows the count and the sources to a moderator, without the form', async () => {
    mockApi({
      'GET /auth/me': { body: { user: MODERATOR } },
      'GET /niches/:id': { body: nicheBody({ sources: [{ seed: 'history', language: 'pt' }], videos: 12 }) },
      'GET /niches/:id/norths': { body: [north(1)] },
    });
    renderApp(`/niches/${NICHE_ID}`);
    const box = await findReferences();
    expect(box.getByText('This niche has 12 reference videos.')).toBeInTheDocument();
    expect(box.getByText('history · Portuguese')).toBeInTheDocument();
    expect(box.queryByLabelText('Search term')).not.toBeInTheDocument();
    expect(box.queryByRole('button', { name: 'Find reference videos' })).not.toBeInTheDocument();
    expect(box.queryByRole('button', { name: /Search again/ })).not.toBeInTheDocument();
  });

  it('words the outcome of a search from its run and the counts', () => {
    expect(searchOutcome(searchRun(), 0, 1)).toEqual({ tone: 'ok', text: 'Found 1 new reference video. This niche now has 1 reference video.', note: undefined });
    expect(searchOutcome(searchRun({ candidates: 0 }), 5, 5).text).toBe('No video stood out for this term. Try a broader term.');
    expect(searchOutcome(searchRun({ candidates: 1 }), 5, 5).text).toBe('This search found only videos the niche already has (5 reference videos). Try another term.');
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
