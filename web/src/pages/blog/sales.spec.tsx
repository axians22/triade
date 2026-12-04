import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { ADMIN, mockApi, MODERATOR } from '../../test/api-mock.ts';
import { channel, channelScreen, NICHE_ID, product } from '../../test/fixtures.ts';
import { renderApp } from '../../test/render.tsx';
import { joinRows, splitRows, toInput } from '../channels/ChannelProduct.tsx';
import { safePaymentUrl } from './SalesPage.tsx';
import { salesText } from './sales-text.ts';

const identity = { tagline: 'Um minuto para virar o dia', about: 'Todo dia, um minuto de foco.', colors: { background: '#101820', primary: '#fee715', accent: '#ff5a36' } };
const card = { slug: 'energia', title: 'Energia Instantânea', language: 'pt-BR', identity, posts: 1, youtubeChannelId: 'UC123', pageSize: 24 };
const item = { id: 'VwSCg49tqDo', title: 'Foco em um minuto', excerpt: 'Um empurrão rápido.', publishedAt: '2026-12-01T10:00:00.000Z', aspect: '9:16' };
const page = (over: Record<string, unknown> = {}) => ({ body: { ...card, items: [item], page: 1, product: product(), offers: { items: [], seller: null, withdrawalDays: null }, ...over } });

describe('sales page of a channel', () => {
  it('speaks the language of the channel and fills the numbers in', () => {
    expect(salesText('pt-BR')('buyFor', { price: 'R$ 24' })).toBe('Comprar por R$ 24');
    expect(salesText('es')('withdrawal', { days: 7 })).toBe('7 días para desistir');
    expect(salesText('ja')('buy')).toBe('Buy now');
  });

  it('turns only https addresses into links', () => {
    expect(safePaymentUrl('https://pay.example.com/x')).toBe('https://pay.example.com/x');
    for (const bad of ['https:pay.example.com/x', 'javascript:alert(1)', 'http://pay.example.com', 'data:text/html,x', 'nope']) expect(safePaymentUrl(bad)).toBeNull();
  });

  it('shows the product, the buy link, the right to give up and who sells', async () => {
    const calls = mockApi({ 'GET /public/blog/energia': page() });
    renderApp('/blog/energia');
    expect(await screen.findByRole('heading', { level: 1, name: 'Construir riqueza sem depender da sorte' })).toBeInTheDocument();
    expect(screen.getByText('ideias')).toBeInTheDocument();
    expect(screen.getByText('páginas')).toBeInTheDocument();
    expect(screen.queryByText(/mensalidade|pagamento único/i)).not.toBeInTheDocument();
    const inside = screen.getByRole('region', { name: '8 ideias' });
    expect(within(inside).getAllByRole('listitem')).toHaveLength(2);
    expect(within(inside).getByRole('heading', { name: 'Sobra primeiro, gasto depois' })).toBeInTheDocument();
    expect(screen.getByText('Inverta a ordem.')).toBeInTheDocument();
    expect(within(screen.getByRole('region', { name: 'É para você?' })).getByText('Você procura dica de ação.')).toBeInTheDocument();

    const buy = screen.getByRole('link', { name: 'Comprar agora' });
    expect(buy).toHaveAttribute('href', 'https://pay.example.com/riqueza');
    expect(buy).toHaveAttribute('target', '_blank');
    expect(buy).toHaveAttribute('rel', 'noopener noreferrer nofollow');
    for (const jump of screen.getAllByRole('link', { name: 'Comprar por R$ 24' })) expect(jump).toHaveAttribute('href', '#sp-offer');

    expect(screen.getByRole('heading', { name: '7 dias para desistir' })).toBeInTheDocument();
    expect(screen.getByText(/sem precisar explicar o motivo\. Escreva para contato@example\.com\./)).toBeInTheDocument();
    expect(screen.getByText('Vendido por Fulano de Tal · 00.000.000/0001-00 · Rua Exemplo, 100 · contato@example.com')).toBeInTheDocument();
    expect(screen.getByText('Conteúdo educativo. Não é recomendação de investimento.')).toBeInTheDocument();
    expect(within(screen.getByRole('region', { name: 'Do canal Energia Instantânea' })).getByRole('link', { name: /Foco em um minuto/ })).toHaveAttribute('href', '/blog/energia/VwSCg49tqDo');
    await waitFor(() => expect(document.title).toBe('Construir riqueza sem depender da sorte · Energia Instantânea'));
    expect(calls.map((c) => c.path)).toEqual(['/public/blog/energia']);
  });

  it('never links to an address that is not https', async () => {
    mockApi({ 'GET /public/blog/energia': page({ product: product({ paymentUrl: 'javascript:alert(1)' }) }) });
    renderApp('/blog/energia');
    await screen.findByRole('heading', { level: 1 });
    expect(screen.queryByRole('link', { name: 'Comprar agora' })).not.toBeInTheDocument();
  });

  it('lets the reader make the letter larger and puts it back on leaving', async () => {
    mockApi({ 'GET /public/blog/energia': page() });
    const view = renderApp('/blog/energia');
    const larger = await screen.findByRole('button', { name: 'Aumentar a letra' });
    await waitFor(() => expect(document.documentElement.style.fontSize).toBe('106.25%'));
    await userEvent.click(larger);
    await userEvent.click(larger);
    await userEvent.click(larger);
    expect(larger).toBeDisabled();
    expect(Number.parseFloat(document.documentElement.style.fontSize)).toBeCloseTo(138.125);
    view.unmount();
    expect(document.documentElement.style.fontSize).toBe('');
  });

  it('without a product, and on older pages of videos, the page is the channel page', async () => {
    mockApi({ 'GET /public/blog/energia': (req) => page(req.query.get('page') === '2' ? { page: 2, posts: 60 } : { product: null }) });
    const first = renderApp('/blog/energia');
    expect(await screen.findByRole('heading', { level: 1, name: 'Energia Instantânea' })).toBeInTheDocument();
    expect(screen.queryByRole('link', { name: 'Comprar agora' })).not.toBeInTheDocument();
    first.unmount();
    renderApp('/blog/energia?page=2');
    expect(await screen.findByRole('heading', { level: 1, name: 'Energia Instantânea' })).toBeInTheDocument();
    expect(screen.queryByRole('link', { name: 'Comprar agora' })).not.toBeInTheDocument();
  });
});

const routes = (current: () => Record<string, unknown>) => ({
  ...channelScreen(),
  'GET /channels': () => ({ body: [current()] }),
});

describe('product of a channel in the panel', () => {
  it('reads lists typed one per line', () => {
    expect(splitRows('a | b\n\n  c|d | e \nf', 2)).toEqual([['a', 'b'], ['c', 'd | e'], ['f', '']]);
    expect(splitRows('one\ntwo', 1)).toEqual([['one'], ['two']]);
    expect(joinRows([['a', 'b'], ['c', 'd']])).toBe('a | b\nc | d');
    const draft = { title: ' T ', kicker: 'k', headline: 'h', subtitle: 's', format: 'f', pages: '', price: 'R$ 1', withdrawalDays: '7', paymentUrl: ' ', fitYes: 'a\nb', fitNo: '', chapters: 'c1 | s1', sampleTitle: '', sampleText: '', plan: 'l | t | x', gifts: '', faq: 'q | a', closing: '', legalNotice: '', sellerName: '', sellerTaxId: '', sellerAddress: '', sellerEmail: '' };
    expect(toInput({ ...draft, pages: '64', withdrawalDays: ' 14 ' })).toMatchObject({ pages: 64, withdrawalDays: 14 });
    expect(toInput({ ...draft, pages: 'many', withdrawalDays: '' })).toMatchObject({ pages: 'many', withdrawalDays: '' });
    expect(toInput(draft)).toMatchObject({ title: 'T', pages: null, paymentUrl: null, fitYes: ['a', 'b'], fitNo: [], chapters: [{ title: 'c1', summary: 's1' }], sample: null, plan: [{ label: 'l', title: 't', text: 'x' }], faq: [{ question: 'q', answer: 'a' }] });
  });

  it('an admin adds a product, sees what is missing, edits and removes it', async () => {
    let current: Record<string, unknown> = channel({ title: 'Energia Instantânea', publicSlug: 'energia' });
    const calls = mockApi({
      'GET /auth/me': { body: { user: ADMIN } },
      ...routes(() => current),
      'PUT /channels/:id/product': (req) => {
        const body = req.body as { paymentUrl: string | null };
        current = { ...current, product: { ...body, updatedAt: '2026-12-02T00:00:00.000Z' }, productMissing: body.paymentUrl ? [] : ['paymentUrl', 'seller.name'] };
        return { body: current };
      },
      'DELETE /channels/:id/product': () => {
        current = { ...current, product: null, productMissing: [] };
        return { body: current };
      },
    });
    vi.spyOn(window, 'confirm').mockReturnValue(true);
    renderApp(`/channels/${NICHE_ID}/page`);
    const section = await screen.findByRole('region', { name: 'Product of Energia Instantânea' });
    await userEvent.click(within(section).getByRole('button', { name: 'Add a product' }));
    await userEvent.type(within(section).getByLabelText('Title'), 'Riqueza sem sorte');
    await userEvent.type(within(section).getByLabelText('Price'), 'R$ 24');
    await userEvent.type(within(section).getByLabelText('Chapters'), 'Sorte não é plano | Por que esperar custa caro.');
    await userEvent.click(within(section).getByRole('button', { name: 'Save product' }));
    expect(await within(section).findByText('Not on the page yet')).toBeInTheDocument();
    expect(within(section).getByText('Still missing: the payment link, the seller name.')).toBeInTheDocument();
    expect(calls.find((c) => c.method === 'PUT')?.body).toMatchObject({ title: 'Riqueza sem sorte', price: 'R$ 24', withdrawalDays: 7, paymentUrl: null, chapters: [{ title: 'Sorte não é plano', summary: 'Por que esperar custa caro.' }], seller: { name: '', taxId: '', address: '', email: '' } });

    await userEvent.click(within(section).getByRole('button', { name: 'Edit product' }));
    expect(within(section).getByLabelText('Chapters')).toHaveValue('Sorte não é plano | Por que esperar custa caro.');
    await userEvent.type(within(section).getByLabelText('Payment link'), 'https://pay.example.com/x');
    await userEvent.click(within(section).getByRole('button', { name: 'Save product' }));
    expect(await within(section).findByText('On the public page')).toBeInTheDocument();
    expect(within(section).getByRole('link', { name: 'Open the sales page' })).toHaveAttribute('href', '/blog/energia');

    await userEvent.click(within(section).getByRole('button', { name: 'Remove product' }));
    expect(await within(section).findByRole('button', { name: 'Add a product' })).toBeInTheDocument();
    expect(calls.some((c) => c.method === 'DELETE' && c.path.endsWith('/product'))).toBe(true);
  });

  it('shows the error of a field the API refused', async () => {
    mockApi({
      'GET /auth/me': { body: { user: ADMIN } },
      ...routes(() => channel()),
      'PUT /channels/:id/product': { status: 400, body: { error: 'validation_failed', message: 'Invalid input', details: [{ path: 'chapters.0.summary', message: 'Too small' }, { path: 'seller.email', message: 'Invalid email' }] } },
    });
    renderApp(`/channels/${NICHE_ID}/page`);
    const section = await screen.findByRole('region', { name: 'Product of Inventions EN' });
    await userEvent.click(within(section).getByRole('button', { name: 'Add a product' }));
    await userEvent.click(within(section).getByRole('button', { name: 'Save product' }));
    expect(await within(section).findByText('Too small')).toBeInTheDocument();
    expect(within(section).getByLabelText('Chapters')).toBeInvalid();
    expect(within(section).getByLabelText('Contact e-mail')).toBeInvalid();
  });

  it('a moderator reads the product and cannot change it', async () => {
    mockApi({ 'GET /auth/me': { body: { user: MODERATOR } }, ...routes(() => channel({ publicSlug: 'inventions-en', product: { ...product(), updatedAt: '' } })) });
    renderApp(`/channels/${NICHE_ID}/page`);
    const section = await screen.findByRole('region', { name: 'Product of Inventions EN' });
    expect(within(section).getByText('On the public page')).toBeInTheDocument();
    expect(within(section).queryByRole('button', { name: 'Edit product' })).not.toBeInTheDocument();
    expect(within(section).queryByRole('button', { name: 'Remove product' })).not.toBeInTheDocument();
  });
});
