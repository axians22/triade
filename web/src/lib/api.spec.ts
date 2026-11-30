import { api, ApiError, errorMessage, fieldErrors, UNAUTHENTICATED_EVENT } from './api.ts';
import { mockApi } from '../test/api-mock.ts';

describe('api', () => {
  it('sends JSON and reads JSON', async () => {
    const calls = mockApi({ 'POST /things': { body: { ok: true } } });
    await expect(api('POST', '/things', { a: 1 })).resolves.toEqual({ ok: true });
    expect(calls[0]).toMatchObject({ method: 'POST', path: '/things', body: { a: 1 } });
  });

  it('turns the error body into an ApiError with the code and details', async () => {
    mockApi({ 'PUT /x': { status: 400, body: { error: 'validation_failed', message: 'Request validation failed', details: [{ path: 'name', message: 'Too short' }] } } });
    const err = await api('PUT', '/x', {}).catch((e: unknown) => e);
    expect(err).toBeInstanceOf(ApiError);
    expect((err as ApiError).code).toBe('validation_failed');
    expect(fieldErrors(err)).toEqual({ name: 'Too short' });
    expect(errorMessage(err)).toMatch(/not valid/);
  });

  it('fires the unauthenticated event on 401', async () => {
    mockApi({ 'GET /me': { status: 401, body: { error: 'unauthenticated' } } });
    const seen = vi.fn<() => void>();
    window.addEventListener(UNAUTHENTICATED_EVENT, seen);
    await api('GET', '/me').catch(() => undefined);
    window.removeEventListener(UNAUTHENTICATED_EVENT, seen);
    expect(seen).toHaveBeenCalledTimes(1);
  });

  it('maps a network failure and a non-JSON error page to client codes', async () => {
    vi.stubGlobal('fetch', vi.fn().mockRejectedValue(new TypeError('Failed to fetch')));
    expect(((await api('GET', '/a').catch((e: unknown) => e)) as ApiError).code).toBe('network');
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(new Response('<html>bad gateway</html>', { status: 502 })));
    const err = (await api('GET', '/a').catch((e: unknown) => e)) as ApiError;
    expect(err.code).toBe('service_unavailable');
    expect(errorMessage(err)).toMatch(/not available/);
  });

  it('falls back to a generic message for unknown codes', () => {
    expect(errorMessage(new ApiError(500, 'weird', 'x'))).toMatch(/Something went wrong/);
    expect(errorMessage(new Error('x'))).toMatch(/Something went wrong/);
  });
});
