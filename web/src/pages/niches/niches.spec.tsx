import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { ADMIN, mockApi, MODERATOR } from '../../test/api-mock.ts';
import { channel, NICHE_ID, north } from '../../test/fixtures.ts';
import { renderApp } from '../../test/render.tsx';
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
    expect(list.getByText('Minuto de Reflexão')).toBeInTheDocument();
    expect(list.getByText('@MinutodeReflexao')).toBeInTheDocument();
    expect(list.getByText('Names the mood.')).toBeInTheDocument();
    expect(calls.find((c) => c.method === 'POST')).toMatchObject({ path: `/niches/${NICHE_ID}/channel-names`, body: { language: 'pt-BR' } });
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
  });
});
