import { type FormEvent, useCallback, useEffect, useState } from 'react';
import { useUser } from '../auth/AuthContext.tsx';
import { AdminOnlyNotice } from '../components/Layout.tsx';
import { Badge, Button, Card, formatDateTime, Notice, Spinner } from '../components/ui.tsx';
import { api, errorMessage } from '../lib/api.ts';
import type { AdminUser, AdminUserPage, UserRole } from '../lib/types.ts';

const ROLES: { id: UserRole; label: string }[] = [
  { id: 'user', label: 'User (no access)' },
  { id: 'moderator', label: 'Moderator' },
  { id: 'admin', label: 'Admin' },
];
const PAGE_SIZE = 25;

function UserRow({ row, isSelf, onSaved }: { row: AdminUser; isSelf: boolean; onSaved: (u: AdminUser) => void }) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const change = async (role: UserRole) => {
    if (role === row.role) return;
    setBusy(true);
    setError(null);
    try {
      onSaved((await api<{ user: AdminUser }>('PATCH', `/admin/users/${row.id}`, { role })).user);
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setBusy(false);
    }
  };

  return (
    <li className="flex flex-col gap-2 border-b border-line py-3 last:border-b-0 sm:flex-row sm:items-center sm:gap-4">
      <div className="min-w-0 flex-1">
        <p className="truncate font-medium">
          {row.name ?? row.email} {isSelf && <Badge tone="info">you</Badge>}
        </p>
        <p className="truncate text-sm text-muted">{row.email}</p>
        <p className="text-xs text-muted">Last sign-in: {formatDateTime(row.lastLoginAt)}</p>
      </div>
      <div className="flex items-center gap-2">
        <label className="sr-only" htmlFor={`role-${row.id}`}>
          Role of {row.email}
        </label>
        <select
          id={`role-${row.id}`}
          value={row.role}
          disabled={busy}
          onChange={(e) => void change(e.target.value as UserRole)}
          className="rounded-md border border-line bg-surface px-3 py-2 text-sm"
        >
          {ROLES.map((r) => (
            <option key={r.id} value={r.id}>
              {r.label}
            </option>
          ))}
        </select>
        {busy && <Spinner />}
      </div>
      {error && (
        <div className="sm:basis-full">
          <Notice tone="danger">{error}</Notice>
        </div>
      )}
    </li>
  );
}

/** Admins give access: user → moderator or admin. The API keeps at least one admin (409 last_admin). */
export function UsersSection() {
  const me = useUser();
  const [query, setQuery] = useState('');
  const [applied, setApplied] = useState('');
  const [page, setPage] = useState(1);
  const [data, setData] = useState<AdminUserPage | null>(null);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback((q: string, p: number) => {
    const params = new URLSearchParams({ page: String(p), pageSize: String(PAGE_SIZE) });
    if (q) params.set('query', q);
    api<AdminUserPage>('GET', `/admin/users?${params}`)
      .then((d) => {
        setData(d);
        setError(null);
      })
      .catch((e: unknown) => setError(errorMessage(e)));
  }, []);

  useEffect(() => {
    if (me.isAdmin) load(applied, page);
  }, [me.isAdmin, load, applied, page]);

  if (!me.isAdmin) return <AdminOnlyNotice />;

  const search = (e: FormEvent) => {
    e.preventDefault();
    setPage(1);
    setApplied(query.trim());
  };
  const pages = data ? Math.max(1, Math.ceil(data.total / data.pageSize)) : 1;

  return (
    <div>
      <h2 className="text-lg font-semibold">Users</h2>
      <p className="mb-4 mt-1 text-sm text-muted">Everyone who signed in. New accounts wait as “user” until you give them a role.</p>
      <Card>
        <search>
        <form onSubmit={search} className="flex flex-wrap gap-2">
          <label htmlFor="user-search" className="sr-only">
            Search users
          </label>
          <input
            id="user-search"
            type="search"
            placeholder="Search by name or e-mail"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            maxLength={200}
            className="min-w-0 flex-1 rounded-md border border-line bg-surface px-3 py-2 text-sm"
          />
          <Button type="submit">Search</Button>
        </form>
        </search>
        <div className="mt-4">
          {error && <Notice tone="danger">{error}</Notice>}
          {!data && !error && <Spinner label="Loading users…" />}
          {data && data.users.length === 0 && <p className="text-sm text-muted">No users found.</p>}
          {data && data.users.length > 0 && (
            <ul>
              {data.users.map((u) => (
                <UserRow key={u.id} row={u} isSelf={u.id === me.id} onSaved={(next) => setData((d) => (d ? { ...d, users: d.users.map((x) => (x.id === next.id ? next : x)) } : d))} />
              ))}
            </ul>
          )}
        </div>
        {data && pages > 1 && (
          <nav aria-label="Pages" className="mt-4 flex items-center justify-between gap-2">
            <Button disabled={page <= 1} onClick={() => setPage((p) => p - 1)}>
              Previous
            </Button>
            <span className="text-sm text-muted">
              Page {page} of {pages}
            </span>
            <Button disabled={page >= pages} onClick={() => setPage((p) => p + 1)}>
              Next
            </Button>
          </nav>
        )}
      </Card>
    </div>
  );
}
