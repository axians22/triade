import { screen, within } from '@testing-library/react';
import { ADMIN, mockApi, MODERATOR } from '../../test/api-mock.ts';
import { renderApp } from '../../test/render.tsx';
import { GUIDE_STEPS } from './GuidePage.tsx';

describe('Guide page', () => {
  it('shows every step with a link to its page and its pictures', async () => {
    mockApi({ 'GET /auth/me': { body: { user: ADMIN } } });
    renderApp('/guide');
    expect(await screen.findByRole('heading', { name: 'Guide' })).toBeInTheDocument();
    expect(screen.getAllByRole('heading', { level: 2 })).toHaveLength(GUIDE_STEPS.length);
    expect(screen.getByRole('heading', { level: 2, name: /Run Discovery$/ })).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Open Settings › API keys' })).toHaveAttribute('href', '/settings?tab=keys');
    expect(screen.getAllByRole('link', { name: 'Open Themes' })[0]).toHaveAttribute('href', '/themes');
    const steps = within(screen.getByRole('navigation', { name: 'Guide steps' })).getAllByRole('link');
    expect(steps.map((a) => a.getAttribute('href'))).toEqual(GUIDE_STEPS.map((s) => `#${s.id}`));
    expect(screen.getByAltText(/^The candidate card/)).toHaveAttribute('src', '/guide/candidate.webp');
    expect(screen.getByLabelText('Clip of step 5: Read the candidates and pick a channel')).toHaveAttribute('src', '/guide/pick-niche.webm');
    // The screens changed in ADR 0025: those steps wait for new recordings.
    expect(screen.queryByLabelText(/^Clip of step 6/)).not.toBeInTheDocument();
  });

  it('is in the menu for a moderator too', async () => {
    mockApi({ 'GET /auth/me': { body: { user: MODERATOR } } });
    renderApp('/guide');
    expect(await screen.findByRole('heading', { name: 'Guide' })).toBeInTheDocument();
    expect(screen.getAllByRole('link', { name: 'Guide' })[0]).toHaveAttribute('href', '/guide');
  });
});
