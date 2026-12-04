import { act, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { ADMIN, mockApi, MODERATOR } from '../../test/api-mock.ts';
import { channel, video, VIDEO_ID } from '../../test/fixtures.ts';
import { renderApp } from '../../test/render.tsx';
import { REFRESH_MS } from './video-display.tsx';

const me = { body: { user: MODERATOR } };

describe('New video', () => {
  it('creates a video on a channel shown with theme and language, then opens it', async () => {
    const calls = mockApi({
      'GET /auth/me': me,
      'GET /channels': { body: [channel(), channel({ id: 'c-off', title: 'Gone', active: false })] },
      'POST /videos': { body: video() },
      'GET /videos/:id': { body: video({ jobs: [] }) },
    });
    renderApp('/videos/new');
    const select = await screen.findByLabelText('Channel');
    expect(within(select).getByRole('option', { name: 'Inventions EN · en' })).toBeInTheDocument();
    expect(within(select).queryByRole('option', { name: /Gone/ })).not.toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: 'Create video' }));
    expect(screen.getByText('Required.')).toBeInTheDocument();
    await userEvent.type(screen.getByLabelText('Topic'), 'The stapler');
    await userEvent.type(screen.getByLabelText('How it should be'), 'Funny');
    await userEvent.click(screen.getByRole('button', { name: 'Create video' }));
    expect(await screen.findByRole('heading', { name: 'The stapler' })).toBeInTheDocument();
    expect(calls.find((c) => c.method === 'POST')?.body).toEqual({ channelId: channel().id, theme: 'The stapler', howItShouldBe: 'Funny' });
  });

  it('comes with the channel it was opened from', async () => {
    mockApi({ 'GET /auth/me': me, 'GET /channels': { body: [channel(), channel({ id: 'c2', title: 'Cosmos' })] } });
    renderApp('/videos/new?channel=c2');
    expect(await screen.findByLabelText('Channel')).toHaveValue('c2');
  });

  it('limits the topic to 200 characters and shows north_missing', async () => {
    mockApi({ 'GET /auth/me': me, 'GET /channels': { body: [channel()] }, 'POST /videos': { status: 409, body: { error: 'north_missing' } } });
    renderApp('/videos/new');
    const theme = await screen.findByLabelText('Topic');
    await userEvent.click(theme);
    await userEvent.paste('x'.repeat(201));
    await userEvent.click(screen.getByRole('button', { name: 'Create video' }));
    expect(screen.getByText('At most 200 characters.')).toBeInTheDocument();
    await userEvent.clear(theme);
    await userEvent.type(theme, 'ok');
    await userEvent.click(screen.getByRole('button', { name: 'Create video' }));
    expect(await screen.findByText(/has no content yet/)).toBeInTheDocument();
  });

  it('points to Themes when none is connected', async () => {
    mockApi({ 'GET /auth/me': me, 'GET /channels': { body: [] } });
    renderApp('/videos/new');
    expect(await screen.findByRole('link', { name: 'Connect one in a channel’s settings' })).toHaveAttribute('href', '/themes');
  });
});

describe('Videos list', () => {
  it('shows state badges and refreshes while a video is in progress', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    let state = 'RENDERING';
    const calls = mockApi({
      'GET /auth/me': me,
      'GET /automation': { body: { mode: 'direct', channels: [], ideas: [] } },
      'GET /videos': () => ({
        body: { items: [video({ state, title: 'The stapler story' }), video({ id: 'v2', theme: 'Glue', state: 'FAILED', failureReason: 'token_expired' })], total: 2, page: 1, pageSize: 20 },
      }),
    });
    renderApp('/videos');
    expect(await screen.findByText('Rendering')).toBeInTheDocument();
    expect(screen.getByText('Failed')).toBeInTheDocument();
    expect(screen.getByText(/token expired/)).toBeInTheDocument();
    expect(screen.getByText(/refreshes every few seconds/)).toBeInTheDocument();
    state = 'UPLOADED';
    await act(async () => {
      await vi.advanceTimersByTimeAsync(REFRESH_MS);
    });
    expect(await screen.findByText('Uploaded (private)')).toBeInTheDocument();
    const listCalls = calls.filter((c) => c.path.startsWith('/videos?')).length;
    // Nothing in progress any more: no further polling.
    await act(async () => {
      await vi.advanceTimersByTimeAsync(REFRESH_MS * 3);
    });
    expect(calls.filter((c) => c.path.startsWith('/videos?')).length).toBe(listCalls);
  });
});

const ch = (over: Record<string, unknown> = {}) => ({ channelId: 'c1', channelTitle: 'Energia', nicheName: 'Motivation', state: 'blocked', reason: 'pending', nextAt: null, outliersLeft: 9, ...over });

describe('Automation on the Videos page', () => {
  const source = { videoId: 'yt1', title: 'Obsession never stops', url: 'https://www.youtube.com/watch?v=yt1', views: 9_784_274, ratio: 3801.94, channelTitle: 'Other channel' };
  const idea = { id: 'i1', channelId: 'c1', channelTitle: 'Energia', theme: 'A disciplina vence o cansaço', howItShouldBe: 'Abra com uma pergunta.', status: 'SUGGESTED', videoId: null, source, createdAt: '2026-12-01T10:00:00.000Z' };
  const empty = { body: { items: [], total: 0, page: 1, pageSize: 20 } };

  it('shows a suggested topic with its outlier and turns it into a video', async () => {
    let ideas = [idea];
    const calls = mockApi({
      'GET /auth/me': me,
      'GET /videos': empty,
      'GET /automation': () => ({ body: { mode: 'suggest', channels: [ch()], ideas } }),
      'POST /automation/ideas/:id/accept': () => {
        ideas = [];
        return { body: { ...idea, status: 'ACCEPTED', videoId: VIDEO_ID } };
      },
    });
    renderApp('/videos');
    const waiting = await screen.findByRole('region', { name: 'Topics waiting for approval' });
    expect(within(waiting).getByText('A disciplina vence o cansaço')).toBeInTheDocument();
    expect(within(waiting).getByRole('link', { name: 'Obsession never stops' })).toHaveAttribute('href', source.url);
    expect(within(waiting).getByText(/9,784,274 views · 3801\.9× its channel median/)).toBeInTheDocument();
    expect(screen.getByText('9 outliers left')).toBeInTheDocument();
    expect(screen.getByText('A topic is waiting for your approval.')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Check now' })).not.toBeInTheDocument();
    const before = calls.filter((c) => c.path.startsWith('/videos?')).length;
    await userEvent.click(screen.getByRole('button', { name: 'Make the video: A disciplina vence o cansaço' }));
    expect(calls.find((c) => c.method === 'POST')?.path).toBe('/automation/ideas/i1/accept');
    await vi.waitFor(() => expect(screen.queryByRole('region', { name: 'Topics waiting for approval' })).not.toBeInTheDocument());
    expect(calls.filter((c) => c.path.startsWith('/videos?')).length).toBeGreaterThan(before);
  });

  it('tells an admin when each channel gets its next video and checks now', async () => {
    const calls = mockApi({
      'GET /auth/me': { body: { user: ADMIN } },
      'GET /videos': empty,
      'GET /automation': { body: { mode: 'auto', channels: [ch({ state: 'waiting', reason: null, nextAt: '2026-12-04T10:00:00.000Z' }), ch({ channelId: 'c2', channelTitle: 'Manual', reason: 'no_outliers', outliersLeft: 0 })], ideas: [] } },
      'POST /automation/run': { body: { mode: 'auto', channels: [ch({ reason: 'busy', outliersLeft: 8 })], ideas: [] } },
    });
    renderApp('/videos');
    expect(await screen.findByText(/^Automatic: each channel gets a new video by itself/)).toBeInTheDocument();
    expect(screen.getByText(/^Next video on /)).toBeInTheDocument();
    expect(screen.getByText(/^No unused reference \(outlier\) videos left: open the channel settings and use Find reference videos/)).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Change in Settings' })).toHaveAttribute('href', '/settings?tab=automation');
    await userEvent.click(screen.getByRole('button', { name: 'Check now' }));
    expect(await screen.findByText('A video is being made; the next topic comes after it.')).toBeInTheDocument();
    expect(calls.some((c) => c.method === 'POST' && c.path === '/automation/run')).toBe(true);
  });
});

describe('Video detail', () => {
  it('names the outlier a video was modelled on', async () => {
    mockApi({ 'GET /auth/me': me, [`GET /videos/${VIDEO_ID}`]: { body: video({ source: { title: 'Obsession never stops', url: 'https://www.youtube.com/watch?v=yt1', views: 1000, ratio: 12, channelTitle: 'Other channel' }, jobs: [] }) } });
    renderApp(`/videos/${VIDEO_ID}`);
    expect(await screen.findByRole('link', { name: 'Obsession never stops' })).toHaveAttribute('href', 'https://www.youtube.com/watch?v=yt1');
    expect(screen.getByText('Modelled on')).toBeInTheDocument();
  });

  it('shows the script, search terms and the YouTube link of an uploaded video', async () => {
    mockApi({
      'GET /auth/me': me,
      'GET /videos/:id': {
        body: video({ state: 'UPLOADED', title: 'The stapler story', script: 'Once upon a time…', searchTerms: ['stapler', 'office'], youtubeVideoId: 'yt123', uploadedAt: '2026-11-30T11:00:00Z', jobs: [{ step: 'SCRIPT', status: 'DONE', attempts: 1, runAfter: '', lastError: null }] }),
      },
    });
    renderApp(`/videos/${VIDEO_ID}`);
    expect(await screen.findByRole('heading', { name: 'The stapler story' })).toBeInTheDocument();
    expect(screen.getByText('Once upon a time…')).toBeInTheDocument();
    expect(screen.getByText('office')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Open on YouTube' })).toHaveAttribute('href', 'https://www.youtube.com/watch?v=yt123');
    expect(screen.queryByRole('button', { name: 'Retry' })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Cancel video' })).not.toBeInTheDocument();
  });

  it('shows the failure reason and retries a failed video', async () => {
    let retried = false;
    const current = () => (retried ? video({ state: 'QUEUED', jobs: [] }) : video({ state: 'FAILED', failedStep: 'RENDER', failureReason: 'stock_key_missing', jobs: [] }));
    const calls = mockApi({
      'GET /auth/me': me,
      'GET /videos/:id': () => ({ body: current() }),
      'POST /videos/:id/retry': () => {
        retried = true;
        return { body: current() };
      },
    });
    renderApp(`/videos/${VIDEO_ID}`);
    expect(await screen.findByText('Failed at the Render step')).toBeInTheDocument();
    expect(screen.getByText(/No Pexels key/)).toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: 'Retry' }));
    expect(await screen.findByText('Queued')).toBeInTheDocument();
    expect(calls.some((c) => c.method === 'POST' && c.path === `/videos/${VIDEO_ID}/retry`)).toBe(true);
  });

  it('cancels a queued video and shows invalid_state', async () => {
    let fail = true;
    let state = 'QUEUED';
    mockApi({
      'GET /auth/me': me,
      'GET /videos/:id': () => ({ body: video({ state, jobs: [] }) }),
      'POST /videos/:id/cancel': () => {
        if (fail) return { status: 409, body: { error: 'invalid_state' } };
        state = 'CANCELLED';
        return { body: video({ state, jobs: [] }) };
      },
    });
    vi.spyOn(window, 'confirm').mockReturnValue(true);
    renderApp(`/videos/${VIDEO_ID}`);
    await userEvent.click(await screen.findByRole('button', { name: 'Cancel video' }));
    expect(await screen.findByText(/current state does not allow this/)).toBeInTheDocument();
    fail = false;
    await userEvent.click(screen.getByRole('button', { name: 'Cancel video' }));
    expect(await screen.findByText('Cancelled')).toBeInTheDocument();
  });
});
