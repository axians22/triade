import { screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { ADMIN, mockApi, type MockHandler, MODERATOR } from '../test/api-mock.ts';
import { channel, channelScreen, niche, NICHE_ID, video, VIDEO_ID } from '../test/fixtures.ts';
import { renderApp } from '../test/render.tsx';

const CHANNEL_ID = channel().id;
const page = (items: unknown[], total = items.length) => ({ items, total, page: 1, pageSize: 10 });

function routes(over: Record<string, MockHandler> = {}): Record<string, MockHandler> {
  return {
    'GET /auth/me': { body: { user: ADMIN } },
    'GET /channels': { body: [channel()] },
    'GET /channels/:id/next-video': { body: { blocked: null, outliersLeft: 9 } },
    'GET /videos': { body: page([]) },
    ...channelScreen({ name: 'Inventions EN' }),
    'GET /niches/:id': (_req, p) => (p.id === NICHE_ID ? { body: niche({ name: 'Inventions EN' }) } : { status: 404, body: { error: 'not_found' } }),
    ...over,
  };
}

describe('Needs you, atop Channels', () => {
  it('lists the connections to renew', async () => {
    mockApi(
      routes({
        'GET /channels': { body: [channel(), channel({ id: 'c2', name: 'Cosmos', nicheId: 'n2', tokenState: 'expired' })] },
        'GET /niches/lines': { body: { items: [], total: 0, page: 1, pageSize: 50 } },
      }),
    );
    renderApp('/');
    const todo = within((await screen.findByRole('heading', { name: 'Needs you' })).closest('section')!);
    expect(todo.getByText(/Cosmos · the YouTube connection stopped working/)).toBeInTheDocument();
    expect(todo.getAllByRole('link', { name: 'Open channel' }).map((a) => a.getAttribute('href'))).toEqual(['/channels/n2/settings']);
  });
});

describe('Channel page', () => {
  it('lists the videos of the channel page by page and generates a new one with nothing to type', async () => {
    let made = false;
    const calls = mockApi(
      routes({
        'GET /videos': (req) => (req.query.get('page') === '2' ? { body: { ...page([video({ id: 'v9', theme: 'Old one', state: 'CANCELLED' })], 11), page: 2 } } : { body: page(made ? [video({ id: 'v-new', theme: 'Brand new' })] : [video({ state: 'UPLOADED', title: 'The stapler story', source: { title: 'Outlier A', url: 'https://www.youtube.com/watch?v=a', views: 1, ratio: 2, channelTitle: 'X' } })], 11) }),
        'POST /channels/:id/next-video': () => {
          made = true;
          return { body: { result: 'video' } };
        },
      }),
    );
    renderApp(`/channels/${NICHE_ID}`);
    expect(await screen.findByRole('heading', { name: 'Inventions EN', level: 1 })).toBeInTheDocument();
    expect(within(screen.getByRole('navigation', { name: 'Main' })).getAllByRole('link').filter((l) => l.getAttribute('aria-current')).map((l) => l.textContent)).toEqual(['Channels']);
    const crumbs = within(screen.getByRole('navigation', { name: 'Breadcrumb' }));
    expect(crumbs.getByText('Inventions EN')).toHaveAttribute('aria-current', 'page');
    expect(await screen.findByRole('link', { name: 'The stapler story' })).toHaveAttribute('href', `/videos/${VIDEO_ID}`);
    expect(screen.getByText(/modelled on “Outlier A”/)).toBeInTheDocument();
    expect(screen.getByText('Uploaded (private)')).toBeInTheDocument();
    expect(screen.getByText(/9 reference videos left to model\./)).toBeInTheDocument();
    expect(calls.find((c) => c.path.startsWith('/videos?'))?.path).toBe(`/videos?channelId=${CHANNEL_ID}&page=1&pageSize=10`);

    await userEvent.click(screen.getByRole('button', { name: 'Next' }));
    expect(await screen.findByRole('link', { name: 'Old one' })).toBeInTheDocument();
    expect(screen.getByText('Page 2 of 2 · 11 videos')).toBeInTheDocument();

    await userEvent.click(screen.getByRole('button', { name: 'Generate new video' }));
    expect(await screen.findByText(/A new video is being made/)).toBeInTheDocument();
    expect(await screen.findByRole('link', { name: 'Brand new' })).toBeInTheDocument();
    expect(calls.find((c) => c.method === 'POST')).toMatchObject({ path: `/channels/${CHANNEL_ID}/next-video`, body: undefined });
    // A video being made cannot be deleted.
    expect(screen.queryByRole('button', { name: 'Delete: Brand new' })).not.toBeInTheDocument();
  });

  it('says why a video cannot be generated, and deletes a video after a confirmation', async () => {
    let deleted = false;
    const confirm = vi.spyOn(window, 'confirm').mockReturnValue(true);
    const calls = mockApi(
      routes({
        'GET /videos': () => ({ body: page(deleted ? [] : [video({ state: 'UPLOADED', title: 'The stapler story', youtubeVideoId: 'yt1' })]) }),
        'POST /channels/:id/next-video': { body: { result: 'no_outliers' } },
        'DELETE /videos/:id': () => {
          deleted = true;
          return { status: 204 };
        },
      }),
    );
    renderApp(`/channels/${NICHE_ID}`);
    await userEvent.click(await screen.findByRole('button', { name: 'Generate new video' }));
    expect(await screen.findByText(/No unused reference video left/)).toBeInTheDocument();

    await userEvent.click(screen.getByRole('button', { name: 'Delete: The stapler story' }));
    expect(confirm).toHaveBeenCalledWith(expect.stringContaining('It stays on YouTube'));
    expect(await screen.findByText(/No videos yet\./)).toBeInTheDocument();
    expect(calls.find((c) => c.method === 'DELETE')?.path).toBe(`/videos/${VIDEO_ID}`);
    confirm.mockRestore();
  });

  it('a moderator sees the videos but neither generates nor deletes; an unknown channel is not found', async () => {
    mockApi(routes({ 'GET /auth/me': { body: { user: MODERATOR } }, 'GET /videos': { body: page([video({ state: 'FAILED', failureReason: 'script_invalid' })]) } }));
    const first = renderApp(`/channels/${NICHE_ID}`);
    expect(await screen.findByRole('link', { name: 'The stapler' })).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Generate new video' })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /^Delete/ })).not.toBeInTheDocument();
    first.unmount();
    renderApp('/channels/nope');
    expect(await screen.findByText('Not found. It may have been removed.')).toBeInTheDocument();
  });
});

describe('Video page', () => {
  it('shows where the video sits and deletes it, going back to its channel', async () => {
    const confirm = vi.spyOn(window, 'confirm').mockReturnValue(true);
    const calls = mockApi(routes({ 'GET /videos/:id': { body: video({ state: 'UPLOADED', title: 'The stapler story', jobs: [] }) }, 'DELETE /videos/:id': { status: 204 } }));
    renderApp(`/videos/${VIDEO_ID}`);
    const crumbs = within(await screen.findByRole('navigation', { name: 'Breadcrumb' }));
    expect(crumbs.getAllByRole('link').map((a) => a.getAttribute('href'))).toEqual(['/channels', `/channels/${NICHE_ID}`]);
    await userEvent.click(screen.getByRole('button', { name: 'Delete video' }));
    expect(await screen.findByRole('heading', { name: 'Inventions EN', level: 1 })).toBeInTheDocument();
    expect(calls.some((c) => c.method === 'DELETE' && c.path === `/videos/${VIDEO_ID}`)).toBe(true);
    confirm.mockRestore();
  });
});
