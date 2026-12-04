import { screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { ADMIN, mockApi, type MockHandler, MODERATOR } from '../test/api-mock.ts';
import { channel, channelScreen, niche, NICHE_ID, video, VIDEO_ID } from '../test/fixtures.ts';
import { renderApp } from '../test/render.tsx';

const CHANNEL_ID = channel().id;
const plan = (over: Record<string, unknown> = {}) => ({ channelId: CHANNEL_ID, channelTitle: 'Inventions EN', nicheName: 'Inventions', state: 'waiting', reason: null, nextAt: '2026-12-04T12:00:00.000Z', outliersLeft: 9, ...over });
const idea = { id: 'i1', channelId: CHANNEL_ID, channelTitle: 'Inventions EN', theme: 'The zipper', howItShouldBe: '', status: 'SUGGESTED', videoId: null, source: null, createdAt: '' };
const page = (items: unknown[], total = items.length) => ({ items, total, page: 1, pageSize: 10 });

function routes(over: Record<string, MockHandler> = {}): Record<string, MockHandler> {
  return {
    'GET /auth/me': { body: { user: ADMIN } },
    'GET /channels': { body: [channel()] },
    'GET /automation': { body: { mode: 'auto', channels: [plan()], ideas: [] } },
    'GET /videos': { body: page([]) },
    ...channelScreen({ name: 'Inventions EN' }),
    'GET /niches/:id': (_req, p) => (p.id === NICHE_ID ? { body: niche({ name: 'Inventions EN' }) } : { status: 404, body: { error: 'not_found' } }),
    ...over,
  };
}

describe('Needs you, atop Themes', () => {
  it('lists the videos to publish, the topics to approve and the connections to renew', async () => {
    mockApi(
      routes({
        'GET /channels': { body: [channel(), channel({ id: 'c2', name: 'Cosmos', nicheId: 'n2', tokenState: 'expired' })] },
        'GET /automation': { body: { mode: 'suggest', channels: [plan()], ideas: [idea] } },
        'GET /overview': { body: { counts: { niches: 2, channels: 3, videosLive: 4, videosInProgress: 1 }, toPublish: { total: 7, items: [video({ state: 'UPLOADED', title: 'The stapler story', youtubeVideoId: 'yt1' })] }, latest: [] } },
        'GET /themes/tree': { body: { items: [], total: 0, page: 1, pageSize: 50 } },
      }),
    );
    renderApp('/');
    const todo = within((await screen.findByRole('heading', { name: 'Needs you' })).closest('section')!);
    expect(todo.getByRole('link', { name: 'Open video' })).toHaveAttribute('href', `/videos/${VIDEO_ID}`);
    expect(todo.getByText(/“The zipper” is waiting for your approval/)).toBeInTheDocument();
    expect(todo.getByText(/Cosmos · the YouTube connection stopped working/)).toBeInTheDocument();
    expect(todo.getAllByRole('link', { name: 'Open channel' }).map((a) => a.getAttribute('href'))).toEqual([`/channels/${NICHE_ID}`, '/channels/n2/settings']);
    expect(todo.getByText(/And 6 more videos waiting/)).toBeInTheDocument();
  });
});

describe('Channel page', () => {
  it('lists the videos of the channel page by page and generates a new one with nothing to type', async () => {
    let made = false;
    const calls = mockApi(
      routes({
        'GET /videos': (req) => (req.query.get('page') === '2' ? { body: { ...page([video({ id: 'v9', theme: 'Old one', state: 'CANCELLED' })], 11), page: 2 } } : { body: page(made ? [video({ id: 'v-new', theme: 'Brand new' })] : [video({ state: 'UPLOADED', title: 'The stapler story', source: { title: 'Outlier A', url: 'https://www.youtube.com/watch?v=a', views: 1, ratio: 2, channelTitle: 'X' } })], 11) }),
        'POST /automation/channels/:id/make': () => {
          made = true;
          return { body: { result: 'video' } };
        },
      }),
    );
    renderApp(`/channels/${NICHE_ID}`);
    expect(await screen.findByRole('heading', { name: 'Inventions EN', level: 1 })).toBeInTheDocument();
    expect(within(screen.getByRole('navigation', { name: 'Main' })).getAllByRole('link').filter((l) => l.getAttribute('aria-current')).map((l) => l.textContent)).toEqual(['Themes']);
    const crumbs = within(screen.getByRole('navigation', { name: 'Breadcrumb' }));
    expect(crumbs.getByText('Inventions EN')).toHaveAttribute('aria-current', 'page');
    expect(await screen.findByRole('link', { name: 'The stapler story' })).toHaveAttribute('href', `/videos/${VIDEO_ID}`);
    expect(screen.getByText(/modelled on “Outlier A”/)).toBeInTheDocument();
    expect(screen.getByText('Private: watch and publish')).toBeInTheDocument();
    expect(screen.getByText(/9 outliers left\./)).toBeInTheDocument();
    expect(calls.find((c) => c.path.startsWith('/videos?'))?.path).toBe(`/videos?channelId=${CHANNEL_ID}&page=1&pageSize=10`);

    await userEvent.click(screen.getByRole('button', { name: 'Next' }));
    expect(await screen.findByRole('link', { name: 'Old one' })).toBeInTheDocument();
    expect(screen.getByText('Page 2 of 2 · 11 videos')).toBeInTheDocument();

    await userEvent.click(screen.getByRole('button', { name: 'Generate new video' }));
    expect(await screen.findByText(/A new video is being made/)).toBeInTheDocument();
    expect(await screen.findByRole('link', { name: 'Brand new' })).toBeInTheDocument();
    expect(calls.find((c) => c.method === 'POST')).toMatchObject({ path: `/automation/channels/${CHANNEL_ID}/make`, body: undefined });
    // A video being made cannot be deleted.
    expect(screen.queryByRole('button', { name: 'Delete: Brand new' })).not.toBeInTheDocument();
  });

  it('says why a video cannot be generated, and deletes a video after a confirmation', async () => {
    let deleted = false;
    const confirm = vi.spyOn(window, 'confirm').mockReturnValue(true);
    const calls = mockApi(
      routes({
        'GET /videos': () => ({ body: page(deleted ? [] : [video({ state: 'UPLOADED', title: 'The stapler story', youtubeVideoId: 'yt1' })]) }),
        'POST /automation/channels/:id/make': { body: { result: 'no_outliers' } },
        'DELETE /videos/:id': () => {
          deleted = true;
          return { status: 204 };
        },
      }),
    );
    renderApp(`/channels/${NICHE_ID}`);
    await userEvent.click(await screen.findByRole('button', { name: 'Generate new video' }));
    expect(await screen.findByText(/No unused reference \(outlier\) videos left/)).toBeInTheDocument();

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
    expect(crumbs.getAllByRole('link').map((a) => a.getAttribute('href'))).toEqual(['/themes', `/channels/${NICHE_ID}`]);
    await userEvent.click(screen.getByRole('button', { name: 'Delete video' }));
    expect(await screen.findByRole('heading', { name: 'Inventions EN', level: 1 })).toBeInTheDocument();
    expect(calls.some((c) => c.method === 'DELETE' && c.path === `/videos/${VIDEO_ID}`)).toBe(true);
    confirm.mockRestore();
  });
});
