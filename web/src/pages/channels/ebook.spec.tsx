import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { ADMIN, mockApi, MODERATOR } from '../../test/api-mock.ts';
import { channel, product } from '../../test/fixtures.ts';
import { renderApp } from '../../test/render.tsx';
import { stopReason } from './ChannelEbook.tsx';
import { startDraft } from './ChannelProduct.tsx';

const summary = (over: Record<string, unknown> = {}) => ({ startedAt: '2026-12-02T10:00:00.000Z', status: 'READY', error: null, done: 6, total: 6, pages: 24, approved: false, ...over });
const draft = {
  title: 'Riqueza sem sorte', kicker: '3 ideias', headline: 'Como organizar o que você ganha', subtitle: 'Para quem não sabe para onde o dinheiro foi.', format: 'Guia prático em PDF', pages: 24,
  fitYes: ['Você quer um plano simples.'], fitNo: ['Você procura dica de investimento.'], chapters: [{ title: 'Ideia um', summary: 'O que ela explica.' }], sample: { title: 'Ideia um', text: 'Texto do livro.' },
  plan: [], gifts: [{ title: 'Trinta lembretes', description: 'Uma frase por dia.' }], faq: [], closing: 'Plano não depende de sorte.', legalNotice: 'Conteúdo educativo.',
};
const full = (over: Record<string, unknown> = {}) => ({
  ...summary(over), brief: { topic: 'Dinheiro do mês', chapters: 3, notes: '' }, finishedAt: '', productDraft: draft,
  files: [{ index: 0, title: 'Riqueza sem sorte', name: 'riqueza-sem-sorte.pdf' }, { index: 1, title: 'Trinta lembretes', name: 'trinta-lembretes.pdf' }],
});
const routes = (current: () => Record<string, unknown>) => ({ 'GET /niches': { body: [] }, 'GET /channels': () => ({ body: [current()] }) });

describe('e-book of a channel in the panel', () => {
  it('says why the writing stopped', () => {
    expect(stopReason('ai_rate_limited')).toMatch(/reached its limit/);
    expect(stopReason('interrupted')).toMatch(/restarted/);
    expect(stopReason('something_else')).toMatch(/Continue/);
  });

  it('opens the product form with what the book says and keeps what the admin already saved', () => {
    expect(startDraft(null, null).withdrawalDays).toBe('7');
    const fresh = startDraft(null, draft);
    expect(fresh).toMatchObject({ title: 'Riqueza sem sorte', pages: '24', chapters: 'Ideia um | O que ela explica.', price: '', sellerName: '' });
    const kept = startDraft(product({ price: 'R$ 24' }) as never, draft);
    expect(kept).toMatchObject({ kicker: '3 ideias', price: 'R$ 24', paymentUrl: 'https://pay.example.com/riqueza', sellerName: 'Fulano de Tal', sampleText: 'Texto do livro.' });
  });

  it('an admin asks for a book, sees it being written and then reads, approves and uses it', async () => {
    let current: Record<string, unknown> = channel({ title: 'Energia Instantânea', language: 'pt-BR' });
    const calls = mockApi({
      'GET /auth/me': { body: { user: ADMIN } },
      ...routes(() => current),
      'POST /channels/:id/ebook': () => {
        current = { ...current, ebook: summary({ status: 'WRITING', done: 2, total: 6, pages: null }) };
        return { status: 202, body: current.ebook };
      },
      'GET /channels/:id/ebook': () => ({ body: full(current.ebook as Record<string, unknown>) }),
      'POST /channels/:id/ebook/approve': () => {
        current = { ...current, ebook: summary({ approved: true }) };
        return { body: current.ebook };
      },
    });
    renderApp(`/channels/${channel().id}/page`);
    const section = await screen.findByRole('region', { name: 'E-book of Energia Instantânea' });
    await userEvent.click(within(section).getByRole('button', { name: 'Write the e-book with AI' }));
    await userEvent.type(within(section).getByLabelText('What the e-book is about'), 'Ideias simples para o dinheiro do mês');
    await userEvent.clear(within(section).getByLabelText('Chapters'));
    await userEvent.type(within(section).getByLabelText('Chapters'), '3');
    await userEvent.click(within(section).getByRole('button', { name: 'Write the e-book' }));
    expect(await within(section).findByText(/Writing part 3 of 6/)).toBeInTheDocument();
    expect(calls.find((c) => c.method === 'POST')?.body).toEqual({ topic: 'Ideias simples para o dinheiro do mês', chapters: 3, notes: '' });
    expect(within(section).queryByRole('button', { name: 'Delete e-book' })).not.toBeInTheDocument();

    // The next time the panel asks, the book is ready.
    current = { ...current, ebook: summary() };
    const book = await within(section).findByRole('link', { name: 'Download: Riqueza sem sorte' }, { timeout: 5000 });
    expect(book).toHaveAttribute('href', `/api/channels/${channel().id}/ebook/files/0`);
    expect(within(section).getByRole('link', { name: 'Download: Trinta lembretes' })).toHaveAttribute('href', `/api/channels/${channel().id}/ebook/files/1`);
    expect(within(section).getByText('Waiting for you to read it')).toBeInTheDocument();
    expect(within(section).getByText(/24 pages\./)).toBeInTheDocument();

    await userEvent.click(within(section).getByRole('button', { name: 'I read it: approve for sale' }));
    expect(await within(section).findByText('Approved')).toBeInTheDocument();
    expect(calls.find((c) => c.path.endsWith('/approve'))?.body).toEqual({ startedAt: '2026-12-02T10:00:00.000Z' });
    expect(within(section).queryByRole('button', { name: 'I read it: approve for sale' })).not.toBeInTheDocument();

    await userEvent.click(within(section).getByRole('button', { name: 'Fill the product from the e-book' }));
    const form = screen.getByRole('region', { name: 'Product of Energia Instantânea' });
    expect(within(form).getByLabelText('Title')).toHaveValue('Riqueza sem sorte');
    expect(within(form).getByLabelText('Chapters')).toHaveValue('Ideia um | O que ela explica.');
    expect(within(form).getByLabelText('Pages')).toHaveValue('24');
    expect(within(form).getByText(/Filled from the e-book/)).toBeInTheDocument();
  }, 15_000);

  it('a book that stopped can be continued or deleted', async () => {
    let current: Record<string, unknown> = channel({ ebook: summary({ status: 'FAILED', error: 'ai_rate_limited', done: 2, pages: null }) });
    const calls = mockApi({
      'GET /auth/me': { body: { user: ADMIN } },
      ...routes(() => current),
      'POST /channels/:id/ebook/resume': () => {
        current = { ...current, ebook: summary({ status: 'WRITING', done: 2, pages: null }) };
        return { status: 202, body: current.ebook };
      },
    });
    renderApp(`/channels/${channel().id}/page`);
    const section = await screen.findByRole('region', { name: 'E-book of Inventions EN' });
    expect(within(section).getByText(/reached its limit for now.*2 of 6 parts are written/)).toBeInTheDocument();
    expect(within(section).getByRole('button', { name: 'Delete e-book' })).toBeInTheDocument();
    await userEvent.click(within(section).getByRole('button', { name: 'Continue' }));
    expect(await within(section).findByText(/Writing part 3 of 6/)).toBeInTheDocument();
    expect(calls.some((c) => c.method === 'POST' && c.path.endsWith('/ebook/resume'))).toBe(true);
  });

  it('offers approval only after the book was read, retries and warns before deleting an unapproved one', async () => {
    let current: Record<string, unknown> = channel({ ebook: summary(), product: { ...product(), updatedAt: '' }, productMissing: ['ebook'] });
    let fail = true;
    const calls = mockApi({
      'GET /auth/me': { body: { user: ADMIN } },
      ...routes(() => current),
      'GET /channels/:id/ebook': () => (fail ? { status: 500, body: { error: 'internal', message: 'boom' } } : { body: full() }),
      'DELETE /channels/:id/ebook': () => {
        current = { ...current, ebook: null };
        return { status: 204 };
      },
    });
    const confirm = vi.spyOn(window, 'confirm').mockReturnValue(false);
    renderApp(`/channels/${channel().id}/page`);
    const section = await screen.findByRole('region', { name: 'E-book of Inventions EN' });
    const retry = await within(section).findByRole('button', { name: 'Try again' });
    expect(within(section).queryByRole('button', { name: 'I read it: approve for sale' })).not.toBeInTheDocument();
    fail = false;
    await userEvent.click(retry);
    expect(await within(section).findByRole('button', { name: 'I read it: approve for sale' })).toBeInTheDocument();

    await userEvent.click(within(section).getByRole('button', { name: 'Delete e-book' }));
    expect(confirm.mock.calls[0]![0]).toMatch(/payment link leaves the product/);
    expect(calls.some((c) => c.method === 'DELETE')).toBe(false);
    confirm.mockReturnValue(true);
    await userEvent.click(within(section).getByRole('button', { name: 'Delete e-book' }));
    expect(await within(section).findByRole('button', { name: 'Write the e-book with AI' })).toBeInTheDocument();
    expect(calls.find((c) => c.method === 'DELETE')?.path).toContain('/ebook?startedAt=2026-12-02');
  });

  it('says why an approval was refused and reads the channel again', async () => {
    const calls = mockApi({
      'GET /auth/me': { body: { user: ADMIN } },
      ...routes(() => channel({ ebook: summary() })),
      'GET /channels/:id/ebook': { body: full() },
      'POST /channels/:id/ebook/approve': { status: 409, body: { error: 'invalid_state', message: 'Only the finished e-book you read can be approved; reload the page' } },
    });
    renderApp(`/channels/${channel().id}/page`);
    const section = await screen.findByRole('region', { name: 'E-book of Inventions EN' });
    const before = () => calls.filter((c) => c.method === 'GET' && c.path === '/channels').length;
    const approve = await within(section).findByRole('button', { name: 'I read it: approve for sale' });
    const listed = before();
    await userEvent.click(approve);
    expect(await within(section).findByText(/Only the finished e-book you read/)).toBeInTheDocument();
    await waitFor(() => expect(before()).toBeGreaterThan(listed));
  });

  it('the product says it waits for the approval, and a moderator cannot download or approve', async () => {
    mockApi({
      'GET /auth/me': { body: { user: MODERATOR } },
      ...routes(() => channel({ publicSlug: 'inventions-en', product: { ...product(), updatedAt: '' }, productMissing: ['ebook'], ebook: summary() })),
      'GET /channels/:id/ebook': { body: full() },
    });
    renderApp(`/channels/${channel().id}/page`);
    const section = await screen.findByRole('region', { name: 'Product of Inventions EN' });
    expect(within(section).getByText('Not on the page yet')).toBeInTheDocument();
    expect(within(section).getByText('Still missing: your approval of the e-book.')).toBeInTheDocument();
    const ebook = within(section).getByRole('region', { name: 'E-book of Inventions EN' });
    await waitFor(() => expect(within(ebook).getByText(/24 pages\./)).toBeInTheDocument());
    expect(within(ebook).queryByRole('link', { name: /Download/ })).not.toBeInTheDocument();
    expect(within(ebook).queryByRole('button')).not.toBeInTheDocument();
  });

  it('a moderator sees nothing where there is no e-book', async () => {
    mockApi({ 'GET /auth/me': { body: { user: MODERATOR } }, ...routes(() => channel()) });
    renderApp(`/channels/${channel().id}/page`);
    await screen.findByRole('region', { name: 'Product of Inventions EN' });
    expect(screen.queryByRole('region', { name: 'E-book of Inventions EN' })).not.toBeInTheDocument();
  });
});
