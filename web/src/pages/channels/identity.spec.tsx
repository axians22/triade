import { screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { ADMIN, mockApi, MODERATOR } from '../../test/api-mock.ts';
import { channel, channelScreen, NICHE_ID } from '../../test/fixtures.ts';
import { renderApp } from '../../test/render.tsx';
import { voicesFor } from './ChannelIdentity.tsx';
import { avatarSvg, bannerSvg, initials, inkOn } from './identity-art.ts';

const identity = { tagline: 'Um minuto para virar o dia', about: 'Todo dia, um minuto de foco.', signOff: 'Agora vai lá e faz.', colors: { background: '#101820', primary: '#fee715', accent: '#ff5a36' }, createdAt: '2026-12-01T10:00:00.000Z' };
const pt = (over: Record<string, unknown> = {}) => channel({ title: 'Energia Instantânea', language: 'pt-BR', ...over });

describe('identity art', () => {
  it('draws the initials and the tagline, escaped, in the channel colours', () => {
    expect(initials('Energia Instantânea')).toBe('EI');
    expect(initials('  ')).toBe('?');
    expect(inkOn('#101820')).toBe('#ffffff');
    expect(inkOn('#fee715')).toBe('#000000');
    const avatar = avatarSvg('Energia Instantânea', identity);
    expect(avatar).toContain('>EI</text>');
    expect(avatar).toContain('fill="#101820"');
    const banner = bannerSvg('A <b> & B', { ...identity, tagline: 'Fast "wins"' });
    expect(banner).toContain('A &lt;b&gt; &amp; B');
    expect(banner).toContain('Fast &quot;wins&quot;');
    expect(banner).toContain('width="2560" height="1440"');
    // Anything that is not a plain #rrggbb never reaches the SVG.
    const forged = avatarSvg('X', { colors: { background: '"/><script>', primary: 'red', accent: '#00ff00' } });
    expect(forged).not.toContain('script');
    expect(forged).toContain('fill="#14161a"');
    expect(forged).toContain('stroke="#00ff00"');
  });

  it('offers the voices of the channel language', () => {
    expect(voicesFor('pt-BR').map((v) => v.id)).toEqual(['pt-BR-AntonioNeural', 'pt-BR-FranciscaNeural', 'pt-BR-ThalitaMultilingualNeural']);
    expect(voicesFor('pt').every((v) => v.locale.startsWith('pt-'))).toBe(true);
    expect(voicesFor('pt').length).toBeGreaterThan(3);
  });
});

describe('Channel identity', () => {
  it('puts the photo in the art; an admin searches pages of photos, picks one and credits the author', async () => {
    let current = pt({ identity });
    const photo = { id: '11', thumbnail: 'https://pixabay.com/get/web-11.jpg', author: 'author11', pageUrl: 'https://pixabay.com/photos/ruins-11/' };
    const calls = mockApi({
      'GET /auth/me': { body: { user: ADMIN } },
      ...channelScreen(),
      'GET /channels': () => ({ body: [current] }),
      'GET /channels/:id/identity/photos': ({ query }) => ({ body: { provider: 'pixabay', items: [photo], total: 20, page: Number(query.get('page')), pageSize: 9 } }),
      'GET /channels/:id/identity/photo': { body: 'bytes' },
      'PUT /channels/:id/identity/photo': () => {
        current = pt({ identity, identityPhoto: { provider: 'pixabay', author: 'author11', pageUrl: photo.pageUrl, query: 'ruins', version: 'v1' } });
        return { body: current };
      },
    });
    renderApp(`/channels/${NICHE_ID}/settings`);
    const card = within(await screen.findByRole('region', { name: 'Identity of Energia Instantânea' }));
    await userEvent.click(card.getByRole('button', { name: 'Add a photo' }));
    await userEvent.type(card.getByLabelText('Search photos'), 'ruins');
    await userEvent.click(card.getByRole('button', { name: 'Search' }));
    expect(await card.findByText('Page 1 of 3')).toBeInTheDocument();
    await userEvent.click(card.getByRole('button', { name: 'Next' }));
    expect(await card.findByText('Page 2 of 3')).toBeInTheDocument();
    await userEvent.click(card.getByRole('button', { name: 'Use the photo by author11' }));
    expect(await card.findByRole('link', { name: 'Photo by author11 on Pixabay' })).toHaveAttribute('href', photo.pageUrl);
    expect(calls.find((c) => c.method === 'PUT')?.body).toEqual({ provider: 'pixabay', photoId: '11', query: 'ruins' });
    expect(card.getByRole('button', { name: 'Remove photo' })).toBeInTheDocument();
  });

  it('draws only a JPEG or PNG data URL behind the text', () => {
    expect(bannerSvg('X', identity, 'data:image/jpeg;base64,/9j/AA==')).toContain('<image href="data:image/jpeg;base64,/9j/AA=="');
    expect(avatarSvg('X', identity, 'https://evil.example/x.jpg')).not.toContain('<image');
  });

  it('an admin creates the identity and sees the avatar, the banner and the texts', async () => {
    let current = pt();
    const calls = mockApi({
      'GET /auth/me': { body: { user: ADMIN } },
      ...channelScreen(),
      'GET /channels': () => ({ body: [current] }),
      'POST /channels/:id/identity': () => {
        current = pt({ identity });
        return { body: current };
      },
    });
    renderApp(`/channels/${NICHE_ID}/settings`);
    const card = await screen.findByRole('region', { name: 'Identity of Energia Instantânea' });
    expect(within(card).getByText(/^No identity yet/)).toBeInTheDocument();
    await userEvent.click(within(card).getByRole('button', { name: 'Create identity' }));
    expect(await within(card).findByText('Agora vai lá e faz.')).toBeInTheDocument();
    expect(calls.find((c) => c.method === 'POST')?.path).toBe(`/channels/${current.id}/identity`);
    expect(within(card).getByText('Um minuto para virar o dia')).toBeInTheDocument();
    expect(within(card).getByAltText('Avatar of Energia Instantânea').getAttribute('src')).toMatch(/^data:image\/svg\+xml/);
    expect(within(card).getByAltText('Banner of Energia Instantânea')).toBeInTheDocument();
    expect(within(card).getByRole('button', { name: 'Download avatar' })).toBeInTheDocument();
    expect(within(card).getByRole('button', { name: 'Download banner' })).toBeInTheDocument();
    expect(within(card).getByRole('button', { name: 'Write a new identity' })).toBeInTheDocument();
  });

  it('an admin edits the texts and picks the channel voice', async () => {
    let current = pt({ identity });
    const calls = mockApi({
      'GET /auth/me': { body: { user: ADMIN } },
      ...channelScreen(),
      'GET /channels': () => ({ body: [current] }),
      'PUT /channels/:id/identity': (req) => {
        current = pt({ identity: { ...(req.body as object), createdAt: identity.createdAt } });
        return { body: current };
      },
      'PATCH /channels/:id': (req) => {
        current = { ...current, ...(req.body as object) };
        return { body: current };
      },
    });
    renderApp(`/channels/${NICHE_ID}/settings`);
    await userEvent.click(await screen.findByRole('button', { name: 'Edit identity' }));
    const signOff = screen.getByLabelText('Sign-off');
    await userEvent.clear(signOff);
    await userEvent.type(signOff, 'Um passo hoje.');
    await userEvent.click(screen.getByRole('button', { name: 'Save identity' }));
    expect(await screen.findByText('Um passo hoje.')).toBeInTheDocument();
    expect(calls.find((c) => c.method === 'PUT')?.body).toEqual({ tagline: identity.tagline, about: identity.about, signOff: 'Um passo hoje.', colors: identity.colors });

    const voice = screen.getByLabelText('Channel voice');
    expect(voice).toHaveValue('');
    await userEvent.selectOptions(voice, 'Francisca (female)');
    await vi.waitFor(() => expect(screen.getByLabelText('Channel voice')).toHaveValue('pt-BR-FranciscaNeural'));
    expect(calls.find((c) => c.method === 'PATCH')?.body).toEqual({ voiceName: 'pt-BR-FranciscaNeural' });
  });

  it('a moderator reads the identity without the buttons that change it', async () => {
    mockApi({ 'GET /auth/me': { body: { user: MODERATOR } }, ...channelScreen(), 'GET /channels': { body: [pt({ identity })] } });
    renderApp(`/channels/${NICHE_ID}/settings`);
    const card = await screen.findByRole('region', { name: 'Identity of Energia Instantânea' });
    expect(within(card).getByText('Um minuto para virar o dia')).toBeInTheDocument();
    expect(within(card).getByRole('button', { name: 'Download avatar' })).toBeInTheDocument();
    expect(within(card).queryByRole('button', { name: 'Edit identity' })).not.toBeInTheDocument();
    expect(within(card).queryByRole('button', { name: 'Write a new identity' })).not.toBeInTheDocument();
    expect(within(card).queryByLabelText('Channel voice')).not.toBeInTheDocument();
  });
});
