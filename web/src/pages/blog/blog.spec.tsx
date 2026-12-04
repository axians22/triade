import { waitFor, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { ADMIN, mockApi, MODERATOR } from '../../test/api-mock.ts';
import { channel, channelScreen, NICHE_ID } from '../../test/fixtures.ts';
import { renderApp } from '../../test/render.tsx';
import { slugOf } from '../channels/ChannelPublicPage.tsx';
import { blogDate, blogText } from './blog-text.ts';

const identity = { tagline: 'Um minuto para virar o dia', about: 'Todo dia, um minuto de foco.', colors: { background: '#101820', primary: '#fee715', accent: '#ff5a36' } };
const card = { slug: 'energia', title: 'Energia Instantânea', language: 'pt-BR', identity, posts: 1, offers: { items: [], seller: null, withdrawalDays: null } };
const item = { id: 'VwSCg49tqDo', title: 'Foco em um minuto', excerpt: 'Um empurrão rápido.', publishedAt: '2026-12-01T10:00:00.000Z', aspect: '9:16' };

describe('public channel pages', () => {
  it('speaks the language of the channel', () => {
    expect(blogText('pt-BR').subscribe).toBe('Inscreva-se no YouTube');
    expect(blogText('es').videos).toBe('Videos');
    expect(blogText('ja').about).toBe('About');
    expect(blogDate('2026-12-01T10:00:00.000Z', 'pt-BR')).toBe('1 de dezembro de 2026');
  });

  it('shows the channel identity and its videos without signing in', async () => {
    const calls = mockApi({ 'GET /public/blog/energia': { body: { ...card, youtubeChannelId: 'UC123', items: [item], page: 1, pageSize: 24 } } });
    renderApp('/blog/energia');
    expect(await screen.findByRole('heading', { level: 1, name: 'Energia Instantânea' })).toBeInTheDocument();
    expect(screen.getByText('Um minuto para virar o dia')).toBeInTheDocument();
    expect(screen.getByText('Todo dia, um minuto de foco.')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Inscreva-se no YouTube' })).toHaveAttribute('href', 'https://www.youtube.com/channel/UC123?sub_confirmation=1');
    expect(screen.getByRole('link', { name: /Foco em um minuto/ })).toHaveAttribute('href', '/blog/energia/VwSCg49tqDo');
    expect(screen.getByText('1 de dezembro de 2026')).toBeInTheDocument();
    // The title is set by an effect, after the content is on the page.
    await waitFor(() => expect(document.title).toBe('Energia Instantânea: Um minuto para virar o dia'));
    // A public page never asks who is signed in.
    expect(calls.map((c) => c.path)).toEqual(['/public/blog/energia']);
  });

  it('pages a long channel: older and newer videos', async () => {
    const calls = mockApi({ 'GET /public/blog/energia': (req) => ({ body: { ...card, posts: 60, youtubeChannelId: 'UC123', items: [item], page: Number(req.query.get('page') ?? 1), pageSize: 24 } }) });
    renderApp('/blog/energia?page=2');
    const nav = await screen.findByRole('navigation', { name: 'Páginas' });
    expect(calls[0]!.path).toBe('/public/blog/energia?page=2');
    expect(within(nav).getByRole('link', { name: /Vídeos mais novos/ })).toHaveAttribute('href', '/blog/energia');
    await userEvent.click(within(nav).getByRole('link', { name: /Vídeos mais antigos/ }));
    await vi.waitFor(() => expect(calls.at(-1)!.path).toBe('/public/blog/energia?page=3'));
    await vi.waitFor(() => expect(within(screen.getByRole('navigation', { name: 'Páginas' })).queryByRole('link', { name: /Vídeos mais antigos/ })).not.toBeInTheDocument());
  });

  it('shows a post: the player, the narration as the article and more videos', async () => {
    mockApi({
      'GET /public/blog/energia/VwSCg49tqDo': { body: { ...item, description: 'd', text: 'Respire fundo.\n\nAgora vai lá e faz.', tags: ['foco'], channel: { ...card, youtubeChannelId: 'UC123' }, more: [{ ...item, id: 'otherVid001', title: 'Outro vídeo' }] } },
    });
    renderApp('/blog/energia/VwSCg49tqDo');
    expect(await screen.findByRole('heading', { level: 1, name: 'Foco em um minuto' })).toBeInTheDocument();
    expect(screen.getByTitle('Foco em um minuto')).toHaveAttribute('src', 'https://www.youtube-nocookie.com/embed/VwSCg49tqDo');
    expect(screen.getByText('Respire fundo.')).toBeInTheDocument();
    expect(screen.getByText('Agora vai lá e faz.')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Energia Instantânea' })).toHaveAttribute('href', '/blog/energia');
    expect(within(screen.getByRole('region', { name: 'Mais deste canal' })).getByRole('link', { name: /Outro vídeo/ })).toHaveAttribute('href', '/blog/energia/otherVid001');
  });

  it('lists the channels under their theme, those with none last, and says when a page does not exist', async () => {
    mockApi({ 'GET /public/blog': { body: { themes: [{ id: 't1', name: 'Motivation', channels: [card] }, { id: null, name: null, channels: [{ ...card, slug: 'solto', title: 'Solto' }] }] } } });
    const first = renderApp('/blog');
    const niche = await screen.findByRole('region', { name: 'Motivation' });
    expect(within(niche).getByRole('link', { name: /Energia Instantânea/ })).toHaveAttribute('href', '/blog/energia');
    expect(within(niche).getByText('1 vídeo')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: /Solto/ })).toHaveAttribute('href', '/blog/solto');
    first.unmount();
    renderApp('/blog/nope');
    expect(await screen.findByRole('alert')).toBeInTheDocument();
  });
});

describe('Public page of a channel in the panel', () => {
  it('suggests an address from the title', () => {
    expect(slugOf('Energia Instantânea')).toBe('energia-instantanea');
    expect(slugOf('  Energia Instantane_a!! ')).toBe('energia-instantane-a');
  });

  it('an admin publishes the page, checks YouTube and takes it offline', async () => {
    let current = channel({ title: 'Energia Instantânea' });
    const calls = mockApi({
      'GET /auth/me': { body: { user: ADMIN } },
      ...channelScreen(),
      'GET /channels': () => ({ body: [current] }),
      'PATCH /channels/:id': (req) => {
        current = { ...current, ...(req.body as object) };
        return { body: current };
      },
      'POST /blog/sync': { body: { channels: 1, checked: 3, public: 2, failed: 0 } },
    });
    vi.spyOn(window, 'confirm').mockReturnValue(true);
    renderApp(`/channels/${NICHE_ID}/page`);
    const section = await screen.findByRole('region', { name: 'Public page of Energia Instantânea' });
    expect(within(section).getByText('Not published')).toBeInTheDocument();
    const address = within(section).getByLabelText('Page address');
    expect(address).toHaveValue('energia-instantanea');
    await userEvent.clear(address);
    await userEvent.type(address, 'Bad Address');
    await userEvent.click(within(section).getByRole('button', { name: 'Publish page' }));
    expect(await within(section).findByText(/^Use 3 to 60 lowercase letters/)).toBeInTheDocument();
    await userEvent.clear(address);
    await userEvent.type(address, 'energia');
    await userEvent.click(within(section).getByRole('button', { name: 'Publish page' }));
    expect(await within(section).findByRole('link', { name: '/blog/energia' })).toHaveAttribute('href', '/blog/energia');
    expect(calls.find((c) => c.method === 'PATCH')?.body).toEqual({ publicSlug: 'energia' });

    await userEvent.click(within(section).getByRole('button', { name: 'Check YouTube now' }));
    expect(await within(section).findByText('2 of 3 uploaded videos are public on YouTube.')).toBeInTheDocument();
    await userEvent.click(within(section).getByRole('button', { name: 'Take offline' }));
    expect(await within(section).findByText('Not published')).toBeInTheDocument();
    expect(calls.findLast((c) => c.method === 'PATCH')?.body).toEqual({ publicSlug: null });
  });

  it('the channel page shows the public page of the channel', async () => {
    mockApi({
      'GET /auth/me': { body: { user: MODERATOR } },
      ...channelScreen(),
      'GET /channels': { body: [channel({ publicSlug: 'inventions-en' })] },
      'GET /automation': { body: { mode: 'direct', channels: [], ideas: [] } },
      'GET /videos': { body: { items: [], total: 0, page: 1, pageSize: 10 } },
    });
    renderApp(`/channels/${NICHE_ID}/page`);
    const section = await screen.findByRole('region', { name: 'Public page of Inventions EN' });
    expect(within(section).getByRole('link', { name: '/blog/inventions-en' })).toBeInTheDocument();
    expect(within(section).queryByRole('button', { name: 'Take offline' })).not.toBeInTheDocument();
  });
});

describe('cards of the public page', () => {
  const offers = {
    items: [
      { title: 'Checklist da manhã', description: 'Uma folha para imprimir.', price: '', url: 'https://example.com/checklist.pdf' },
      { title: 'Planner', description: 'Doze semanas.', price: 'R$ 19', url: 'https://pay.example.com/planner' },
      { title: 'Ruim', description: 'Endereço inseguro.', price: '', url: 'javascript:alert(1)' },
    ],
    seller: { name: 'Fulano de Tal', taxId: '00.000.000/0001-00', address: 'Rua Exemplo, 100', email: 'contato@example.com' },
    withdrawalDays: 30,
  };
  const body = { ...card, offers, youtubeChannelId: 'UC123', items: [item], page: 1, pageSize: 24 };

  it('shows free and paid cards, links only to https and says who sells', async () => {
    mockApi({ 'GET /public/blog/energia': { body } });
    renderApp('/blog/energia');
    expect(await screen.findByRole('heading', { name: 'Checklist da manhã' })).toBeInTheDocument();
    const hrefs = screen.getAllByRole('link').map((a) => a.getAttribute('href'));
    expect(hrefs).toContain('https://example.com/checklist.pdf');
    expect(hrefs).toContain('https://pay.example.com/planner');
    expect(hrefs.some((h) => h?.startsWith('javascript:'))).toBe(false);
    expect(screen.getByText('R$ 19')).toBeInTheDocument();
    expect(screen.getByText(/Fulano de Tal/)).toBeInTheDocument();
    expect(screen.getByText(/30 dias/)).toBeInTheDocument();
  });

  it('keeps the cards off older pages of videos', async () => {
    mockApi({ 'GET /public/blog/energia': { body: { ...body, posts: 60, page: 2 } } });
    renderApp('/blog/energia?page=2');
    expect(await screen.findByRole('navigation', { name: 'Páginas' })).toBeInTheDocument();
    expect(screen.queryByRole('heading', { name: 'Checklist da manhã' })).not.toBeInTheDocument();
  });
});
