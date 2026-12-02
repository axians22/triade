import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { ADMIN, mockApi, MODERATOR } from '../../test/api-mock.ts';
import { SETTINGS } from '../../test/fixtures.ts';
import { renderApp } from '../../test/render.tsx';

const KEYS = [
  { slot: 'gemini', kind: 'ai', configured: true, masked: '••••1234' },
  { slot: 'groq', kind: 'ai', configured: false, masked: null },
  { slot: 'cerebras', kind: 'ai', configured: false, masked: null },
  { slot: 'openrouter', kind: 'ai', configured: false, masked: null },
  { slot: 'zai', kind: 'ai', configured: false, masked: null },
  { slot: 'nvidia', kind: 'ai', configured: false, masked: null },
  { slot: 'cloudflare', kind: 'ai', configured: false, masked: null },
  { slot: 'pexels', kind: 'stock', configured: false, masked: null },
  { slot: 'pixabay', kind: 'stock', configured: false, masked: null },
  { slot: 'youtube', kind: 'data', configured: false, masked: null },
];

describe('Settings page', () => {
  it('lets an admin edit, validates fields before saving and saves every setting', async () => {
    const calls = mockApi({
      'GET /auth/me': { body: { user: ADMIN } },
      'GET /admin/settings': { body: SETTINGS },
      'PUT /admin/settings': (req) => ({ body: { ...SETTINGS, ...(req.body as object) } }),
      'GET /admin/keys': { body: KEYS },
    });
    renderApp('/settings');
    const min = await screen.findByLabelText('Long video: minimum minutes');
    // The API applies the cap to each channel (a channel's own cap overrides it).
    expect(screen.getByLabelText('Uploads per day per channel')).toHaveValue(3);
    await userEvent.clear(min);
    await userEvent.type(min, '40');
    await userEvent.click(screen.getByRole('button', { name: 'Save settings' }));
    expect(await screen.findByText('Must not be more than the maximum.')).toBeInTheDocument();
    expect(min).toHaveAttribute('aria-invalid', 'true');
    expect(calls.some((c) => c.method === 'PUT')).toBe(false);

    await userEvent.clear(min);
    await userEvent.type(min, '10');
    await userEvent.click(screen.getByRole('tab', { name: 'AI' }));
    await userEvent.click(screen.getByRole('button', { name: 'Move Groq up' }));
    await userEvent.click(screen.getByRole('button', { name: 'Save settings' }));
    expect(await screen.findByText('Settings saved.')).toBeInTheDocument();
    const put = calls.find((c) => c.method === 'PUT')!;
    expect(put.path).toBe('/admin/settings');
    expect(put.body).toMatchObject({ longMinMinutes: 10, aiProviderOrder: ['groq', 'gemini', 'cerebras', 'openrouter'], dailyUploadCap: 3 });
  });

  it('shows the field errors the API sends back', async () => {
    mockApi({
      'GET /auth/me': { body: { user: ADMIN } },
      'GET /admin/settings': { body: SETTINGS },
      'PUT /admin/settings': { status: 400, body: { error: 'validation_failed', details: [{ path: 'weeklyVideosMin', message: 'must not be more than weeklyVideosMax' }] } },
      'GET /admin/keys': { body: KEYS },
    });
    renderApp('/settings');
    await userEvent.click(await screen.findByRole('button', { name: 'Save settings' }));
    expect(await screen.findByText('must not be more than weeklyVideosMax')).toBeInTheDocument();
    expect(screen.getByText(/Some values are not valid/)).toBeInTheDocument();
  });

  it('splits the settings into tabs and opens the tab of an invalid field', async () => {
    mockApi({ 'GET /auth/me': { body: { user: ADMIN } }, 'GET /admin/settings': { body: SETTINGS }, 'GET /admin/keys': { body: KEYS } });
    renderApp('/settings?tab=discovery');
    expect(await screen.findByRole('tab', { name: 'Discovery' })).toHaveAttribute('aria-selected', 'true');
    expect(screen.getAllByRole('tab').map((t) => t.textContent)).toEqual(['Video', 'Automation', 'AI', 'Discovery', 'Radar', 'API keys', 'Google', 'Users']);
    expect(screen.queryByRole('heading', { name: 'Video' })).not.toBeInTheDocument();
    await userEvent.click(screen.getByRole('tab', { name: 'Video' }));
    const min = screen.getByLabelText('Long video: minimum minutes');
    await userEvent.clear(min);
    await userEvent.type(min, '40');
    await userEvent.click(screen.getByRole('tab', { name: 'Radar' }));
    await userEvent.click(screen.getByRole('button', { name: 'Save settings' }));
    expect(await screen.findByText('Must not be more than the maximum.')).toBeInTheDocument();
    expect(screen.getByRole('tab', { name: /Video/ })).toHaveAttribute('aria-selected', 'true');
  });

  it('refuses a fallback-only provider first', async () => {
    mockApi({ 'GET /auth/me': { body: { user: ADMIN } }, 'GET /admin/settings': { body: { ...SETTINGS, aiProviderOrder: ['gemini', 'nvidia'] } }, 'GET /admin/keys': { body: KEYS } });
    renderApp('/settings?tab=ai');
    await userEvent.click(await screen.findByRole('button', { name: 'Remove Google Gemini' }));
    await userEvent.click(screen.getByRole('button', { name: 'Save settings' }));
    expect(await screen.findByText(/NVIDIA can only be a fallback/)).toBeInTheDocument();
  });

  it('asks for a typed voice id with Kokoro and goes back to a listed voice with Edge TTS', async () => {
    mockApi({ 'GET /auth/me': { body: { user: ADMIN } }, 'GET /admin/settings': { body: SETTINGS }, 'GET /admin/keys': { body: KEYS } });
    renderApp('/settings');
    await userEvent.selectOptions(await screen.findByLabelText('Voice provider'), 'kokoro');
    expect(screen.getByLabelText('Voice')).toHaveValue('af_heart');
    expect(screen.queryByLabelText('Voice language')).not.toBeInTheDocument();
    await userEvent.selectOptions(screen.getByLabelText('Voice provider'), 'edge');
    expect(screen.getByLabelText('Voice')).toHaveValue('en-US-AriaNeural');
    expect(screen.getByLabelText('Voice language')).toHaveValue('en-US');
  });

  it('shows a moderator only format, durations and voice, and saves them to /settings/video', async () => {
    const video = { videoFormat: 'long', longMinMinutes: 8, longMaxMinutes: 25, voiceProvider: 'edge', voiceName: 'en-US-AriaNeural' };
    const calls = mockApi({ 'GET /auth/me': { body: { user: MODERATOR } }, 'GET /settings/video': { body: video }, 'PUT /settings/video': { body: { ...video, voiceName: 'en-GB-SoniaNeural' } } });
    renderApp('/settings');
    const voice = await screen.findByLabelText('Voice');
    expect(screen.queryByText('API keys')).not.toBeInTheDocument();
    expect(screen.queryByLabelText('Automation mode')).not.toBeInTheDocument();
    expect(screen.queryByText('Provider order')).not.toBeInTheDocument();
    expect(voice).toHaveValue('en-US-AriaNeural');
    expect(screen.getByLabelText('Voice language')).toHaveValue('en-US');
    await userEvent.selectOptions(screen.getByLabelText('Voice language'), 'pt-BR');
    expect(within(voice).getAllByRole('option').map((o) => o.textContent)).toEqual(['Antonio (male)', 'Francisca (female)', 'Thalita Multilingual (female)']);
    expect(voice).toHaveValue('pt-BR-AntonioNeural');
    await userEvent.selectOptions(screen.getByLabelText('Voice language'), 'en-GB');
    await userEvent.selectOptions(voice, 'Sonia (female)');
    await userEvent.click(screen.getByRole('button', { name: 'Save settings' }));
    expect(await screen.findByText('Settings saved.')).toBeInTheDocument();
    expect(calls.find((c) => c.method === 'PUT')).toMatchObject({ path: '/settings/video', body: { ...video, voiceName: 'en-GB-SoniaNeural' } });
  });
});

describe('API keys', () => {
  it('shows keys masked, saves, tests and deletes a key', async () => {
    let keys = KEYS.map((k) => ({ ...k }));
    const calls = mockApi({
      'GET /auth/me': { body: { user: ADMIN } },
      'GET /admin/settings': { body: SETTINGS },
      'GET /admin/keys': () => ({ body: keys }),
      'PUT /admin/keys/:slot': (_req, p) => ({ body: { slot: p.slot, kind: 'stock', configured: true, masked: '••••9876' } }),
      'POST /admin/keys/:slot/test': (_req, p) => ({ body: p.slot === 'pexels' ? { slot: 'pexels', ok: true, ms: 120 } : { slot: p.slot, ok: false, ms: 80, code: 'ai_key_invalid', model: 'gemini-2.5-flash' } }),
      'DELETE /admin/keys/:slot': { status: 204 },
    });
    vi.spyOn(window, 'confirm').mockReturnValue(true);
    renderApp('/settings?tab=keys');
    expect(await screen.findByText('Saved ••••1234')).toBeInTheDocument();

    const pexels = screen.getByRole('heading', { name: 'Pexels' }).closest('li')!;
    const source = within(pexels).getByRole('link', { name: /Get a Pexels key/ });
    expect(source).toHaveAttribute('href', 'https://www.pexels.com/api/');
    expect(source).toHaveAttribute('rel', 'noopener noreferrer');
    await userEvent.type(within(pexels).getByLabelText('Pexels key'), 'short');
    await userEvent.click(within(pexels).getByRole('button', { name: 'Save' }));
    expect(within(pexels).getByText(/at least 8 characters/)).toBeInTheDocument();
    await userEvent.clear(within(pexels).getByLabelText('Pexels key'));
    await userEvent.type(within(pexels).getByLabelText('Pexels key'), 'pexels-key-9876');
    await userEvent.click(within(pexels).getByRole('button', { name: 'Save' }));
    expect(await within(pexels).findByText('Saved ••••9876')).toBeInTheDocument();
    expect(calls.find((c) => c.method === 'PUT')).toMatchObject({ path: '/admin/keys/pexels', body: { key: 'pexels-key-9876' } });
    expect(within(pexels).getByLabelText('Pexels key', { exact: false })).toHaveValue('');
    await userEvent.click(within(pexels).getByRole('button', { name: 'Test key' }));
    expect(await within(pexels).findByText('Works (120 ms).')).toBeInTheDocument();

    const gemini = screen.getByRole('heading', { name: 'Google Gemini' }).closest('li')!;
    await userEvent.click(within(gemini).getByRole('button', { name: 'Test key' }));
    expect(await within(gemini).findByText(/Failed with gemini-2.5-flash: The provider rejected the key./)).toBeInTheDocument();
    await userEvent.click(within(gemini).getByRole('button', { name: 'Delete' }));
    await waitFor(() => expect(within(gemini).getByText('Not set')).toBeInTheDocument());
    expect(calls.some((c) => c.method === 'DELETE' && c.path === '/admin/keys/gemini')).toBe(true);
    keys = [];
  });

  it('disables Test key for a slot without a key and checks the Cloudflare form', async () => {
    mockApi({ 'GET /auth/me': { body: { user: ADMIN } }, 'GET /admin/settings': { body: SETTINGS }, 'GET /admin/keys': { body: KEYS } });
    renderApp('/settings?tab=keys');
    const cf = (await screen.findByRole('heading', { name: 'Cloudflare Workers AI' })).closest('li')!;
    expect(within(cf).getByRole('button', { name: 'Test key' })).toBeDisabled();
    await userEvent.type(within(cf).getByLabelText('Cloudflare Workers AI key'), 'not-the-right-form');
    await userEvent.click(within(cf).getByRole('button', { name: 'Save' }));
    expect(within(cf).getByText(/account id/)).toBeInTheDocument();
    const yt = screen.getByRole('heading', { name: 'YouTube Data API' }).closest('li')!;
    expect(within(yt).getByLabelText('YouTube Data API key')).toBeInTheDocument();
  });
});
