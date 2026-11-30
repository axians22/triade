import { http, HttpResponse } from 'msw';

export const GOOGLE_TOKEN_URL = 'https://oauth2.googleapis.com/token';
export const YOUTUBE_CHANNELS_URL = 'https://youtube.googleapis.com/youtube/v3/channels';

export interface FakeGoogleState {
  /** Codes the fake token endpoint accepts, and the refresh token each one yields. */
  codes: Map<string, { refreshToken?: string; accessToken: string }>;
  /** The channel each access token sees on channels.list(mine=true). */
  channels: Map<string, { id: string; title: string } | null>;
  tokenRequests: URLSearchParams[];
}

export function fakeGoogleState(): FakeGoogleState {
  return { codes: new Map(), channels: new Map(), tokenRequests: [] };
}

/** msw handlers for Google's OAuth token endpoint and YouTube channels.list. */
export function googleHandlers(state: FakeGoogleState) {
  return [
    http.post(GOOGLE_TOKEN_URL, async ({ request }) => {
      const form = new URLSearchParams(await request.text());
      state.tokenRequests.push(form);
      const grant = state.codes.get(form.get('code') ?? '');
      if (form.get('grant_type') !== 'authorization_code' || !grant) {
        return HttpResponse.json({ error: 'invalid_grant', error_description: 'Bad Request' }, { status: 400 });
      }
      return HttpResponse.json({
        access_token: grant.accessToken,
        expires_in: 3599,
        token_type: 'Bearer',
        scope: 'https://www.googleapis.com/auth/youtube.upload https://www.googleapis.com/auth/youtube.readonly',
        ...(grant.refreshToken ? { refresh_token: grant.refreshToken } : {}),
      });
    }),
    http.get(YOUTUBE_CHANNELS_URL, ({ request }) => {
      const url = new URL(request.url);
      const token = request.headers.get('authorization')?.replace(/^Bearer /, '') ?? '';
      if (url.searchParams.get('mine') !== 'true' || !state.channels.has(token)) {
        return HttpResponse.json({ error: { code: 401, message: 'Invalid Credentials' } }, { status: 401 });
      }
      const ch = state.channels.get(token);
      return HttpResponse.json({ kind: 'youtube#channelListResponse', items: ch ? [{ kind: 'youtube#channel', id: ch.id, snippet: { title: ch.title } }] : [] });
    }),
  ];
}
