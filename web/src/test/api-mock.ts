import { vi } from 'vitest';

export interface MockRequest {
  method: string;
  /** Path after /api, with the query string. */
  path: string;
  query: URLSearchParams;
  body: unknown;
}

export type MockAnswer = { status?: number; body?: unknown };
export type MockHandler = MockAnswer | ((req: MockRequest, params: Record<string, string>) => MockAnswer | Promise<MockAnswer>);

/**
 * Replaces fetch with a tiny router over `/api`: keys are "METHOD /path" with `:param` segments, values an answer
 * or a function of the request. Unknown routes answer 404 not_found. Returns every request made, for assertions.
 */
export function mockApi(routes: Record<string, MockHandler>): MockRequest[] {
  const calls: MockRequest[] = [];
  const table = Object.entries(routes).map(([key, handler]) => {
    const [method, pattern] = key.split(' ') as [string, string];
    const names: string[] = [];
    const re = new RegExp(`^${pattern.replace(/:[a-zA-Z]+/g, (m) => (names.push(m.slice(1)), '([^/]+)'))}$`);
    return { method, re, names, handler };
  });
  // Like the API: a literal route (/niches/lines) wins over one with a parameter (/niches/:id).
  table.sort((a, b) => a.names.length - b.names.length);
  vi.stubGlobal(
    'fetch',
    vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = new URL(String(input), 'http://localhost');
      const method = (init?.method ?? 'GET').toUpperCase();
      const path = url.pathname.replace(/^\/api/, '');
      const body = typeof init?.body === 'string' ? JSON.parse(init.body) : undefined;
      const req: MockRequest = { method, path: path + url.search, query: url.searchParams, body };
      calls.push(req);
      for (const r of table) {
        const m = r.method === method ? r.re.exec(path) : null;
        if (!m) continue;
        const params = Object.fromEntries(r.names.map((n, i) => [n, decodeURIComponent(m[i + 1]!)]));
        const answer = typeof r.handler === 'function' ? await r.handler(req, params) : r.handler;
        return jsonResponse(answer.status ?? 200, answer.body);
      }
      return jsonResponse(404, { error: 'not_found', message: `No mock for ${method} ${path}` });
    }),
  );
  return calls;
}

function jsonResponse(status: number, body: unknown): Response {
  if (status === 204 || body === undefined) return new Response(null, { status: status === 200 ? 204 : status });
  return new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } });
}

export const ADMIN = { id: 'u-admin', email: 'admin@example.com', name: 'Ada Admin', avatarUrl: null, role: 'admin', isAdmin: true, isStaff: true } as const;
export const MODERATOR = { id: 'u-mod', email: 'mod@example.com', name: 'Mo Mod', avatarUrl: null, role: 'moderator', isAdmin: false, isStaff: true } as const;
export const PLAIN_USER = { id: 'u-user', email: 'user@example.com', name: 'Uma User', avatarUrl: null, role: 'user', isAdmin: false, isStaff: false } as const;
