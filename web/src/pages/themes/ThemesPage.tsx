import { type FormEvent, useCallback, useEffect, useState } from 'react';
import { Link, useSearchParams } from 'react-router';
import { useUser } from '../../auth/AuthContext.tsx';
import { Badge, Button, buttonClass, Card, Notice, PageHeader, Spinner, TextField } from '../../components/ui.tsx';
import { api, ApiError, errorMessage } from '../../lib/api.ts';
import type { TreeChannel, TreePage, TreeRow } from '../../lib/types.ts';
import { CONNECT_FAILURES } from '../channels/ChannelConnection.tsx';
import { channelState } from '../channels/channel-state.ts';
import { NeedsYou } from './NeedsYou.tsx';

export const TREE_PAGE_SIZE = 50;
export const THEME_TAKEN = 'There is already a theme with this name.';

export const themeError = (err: unknown) => (err instanceof ApiError && err.code === 'conflict' ? THEME_TAKEN : errorMessage(err));

function ChannelLine({ channel, admin }: { channel: TreeChannel; admin: boolean }) {
  const state = channelState(channel.youtube);
  return (
    <li className="flex flex-wrap items-center gap-3 border-b border-line py-3 last:border-b-0">
      <div className="min-w-0 flex-1">
        <Link to={`/channels/${channel.id}`} className="break-words font-medium text-brand underline-offset-2 hover:underline">
          {channel.name}
        </Link>
        <p className="text-sm text-muted">{!channel.youtube ? 'Not on YouTube yet' : channel.youtube.connected ? channel.youtube.language : `${channel.youtube.language} · not on YouTube yet`}</p>
      </div>
      {!channel.hasContent && admin && (
        <Link to={`/themes/new?channel=${channel.id}&step=content`} className="text-sm text-brand underline" aria-label={`Continue setup: ${channel.name}`}>
          Continue setup
        </Link>
      )}
      <Badge tone={state.tone}>{state.label}</Badge>
    </li>
  );
}

/** One theme and its channels on this page of the tree; admins rename and delete it. */
function ThemeGroup({ theme, channels, admin, onChanged }: { theme: TreeRow['theme']; channels: TreeChannel[]; admin: boolean; onChanged: () => void }) {
  const [editing, setEditing] = useState(false);
  const [name, setName] = useState(theme?.name ?? '');
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const title = theme?.name ?? 'No theme';
  const total = theme?.channels ?? channels.length;

  const run = async (action: () => Promise<unknown>) => {
    setBusy(true);
    setError(null);
    try {
      await action();
      setEditing(false);
      onChanged();
    } catch (err) {
      setError(themeError(err));
    } finally {
      setBusy(false);
    }
  };

  const rename = (e: FormEvent) => {
    e.preventDefault();
    if (!name.trim()) return setError('Required.');
    void run(() => api('PATCH', `/themes/${theme!.id}`, { name: name.trim() }));
  };

  const remove = () => {
    if (window.confirm(`Delete the theme “${title}”? Its channels stay, with no theme.`)) void run(() => api('DELETE', `/themes/${theme!.id}`));
  };

  return (
    <li className="border-b border-line py-2 last:border-b-0">
      <details open>
        <summary className="cursor-pointer py-2 text-lg font-semibold">
          {title} <span className="text-sm font-normal text-muted">{total === 1 ? '1 channel' : `${total} channels`}</span>
        </summary>
        <div className="pl-4 sm:pl-6">
          {channels.length > 0 ? (
            <ul aria-label={`Channels of ${title}`}>
              {channels.map((c) => (
                <ChannelLine key={c.id} channel={c} admin={admin} />
              ))}
            </ul>
          ) : (
            <p className="py-2 text-sm text-muted">No channel yet.</p>
          )}
          {admin && theme && (
            <div className="flex flex-wrap gap-2 py-2">
              <Link to={`/themes/new?theme=${theme.id}&step=channel`} className={buttonClass('secondary')} aria-label={`New channel in ${title}`}>
                + Channel
              </Link>
              <Button variant="ghost" aria-label={`Rename theme ${title}`} aria-expanded={editing} onClick={() => setEditing((v) => !v)}>
                Rename
              </Button>
              <Button variant="ghost" aria-label={`Delete theme ${title}`} disabled={busy} onClick={remove}>
                Delete
              </Button>
            </div>
          )}
          {editing && (
            <form onSubmit={rename} noValidate className="grid gap-3 py-2 sm:grid-cols-[minmax(0,20rem)_auto] sm:items-start">
              <TextField label="Theme name" name="theme-name" value={name} onChange={(e) => setName(e.target.value)} maxLength={60} />
              <div className="sm:pt-6">
                <Button type="submit" busy={busy}>
                  Save theme
                </Button>
              </div>
            </form>
          )}
          {error && <Notice tone="danger">{error}</Notice>}
        </div>
      </details>
    </li>
  );
}

/** The lines of a page of the tree, put together by theme (they come in order). */
function groups(rows: TreeRow[]): { theme: TreeRow['theme']; channels: TreeChannel[] }[] {
  const out: { theme: TreeRow['theme']; channels: TreeChannel[] }[] = [];
  for (const row of rows) {
    let last = out.at(-1);
    if (!last || last.theme?.id !== row.theme?.id) out.push((last = { theme: row.theme, channels: [] }));
    if (row.channel) last.channels.push(row.channel);
  }
  return out;
}

/** The first page: what depends on the person, then every theme with its channels (ADR 0025). */
export function ThemesPage() {
  const user = useUser();
  const [params, setParams] = useSearchParams();
  // Google's redirect lands here when it cannot tell which channel it was for.
  const [result] = useState(() => ({ result: params.get('result'), reason: params.get('reason') }));
  const [query, setQuery] = useState({ page: 1 });
  const [tree, setTree] = useState<TreePage | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (params.has('result')) setParams({}, { replace: true });
  }, [params, setParams]);

  useEffect(() => {
    let cancelled = false;
    api<TreePage>('GET', `/themes/tree?page=${query.page}&pageSize=${TREE_PAGE_SIZE}`)
      .then((t) => {
        if (cancelled) return;
        if (t.items.length === 0 && t.total > 0 && query.page > 1) return setQuery({ page: Math.ceil(t.total / t.pageSize) });
        setTree(t);
        setError(null);
      })
      .catch((e: unknown) => !cancelled && setError(errorMessage(e)));
    return () => {
      cancelled = true;
    };
  }, [query]);

  const reload = useCallback(() => setQuery((q) => ({ ...q })), []);
  const pages = tree ? Math.max(1, Math.ceil(tree.total / tree.pageSize)) : 1;

  return (
    <div className="flex flex-col gap-6">
      <PageHeader
        title="Themes"
        description="Each theme has its channels; each channel has its videos and one page where it sells."
        actions={
          <>
            <Link to="/discovery" className={buttonClass('secondary')}>
              Discovery
            </Link>
            {user.isAdmin && (
              <Link to="/themes/new" className={buttonClass('primary')}>
                + New
              </Link>
            )}
          </>
        }
      />
      {result.result === 'error' && (
        <Notice tone="danger" title="The YouTube account was not connected">
          {CONNECT_FAILURES[result.reason ?? ''] ?? 'Something went wrong with Google. Try again.'}
        </Notice>
      )}
      <NeedsYou />
      {error && <Notice tone="danger">{error}</Notice>}
      {!tree && !error && <Spinner label="Loading themes…" />}
      {tree?.total === 0 && (
        <Card>
          <p className="text-sm text-muted">{user.isAdmin ? 'No themes yet. Press “+ New” to create the first one and its channel.' : 'No themes yet.'}</p>
        </Card>
      )}
      {tree && tree.items.length > 0 && (
        <Card>
          <ul>
            {groups(tree.items).map((g) => (
              <ThemeGroup key={`${g.theme?.id ?? 'none'}:${g.theme?.name ?? ''}`} theme={g.theme} channels={g.channels} admin={user.isAdmin} onChanged={reload} />
            ))}
          </ul>
          {pages > 1 && (
            <nav aria-label="Pages" className="mt-4 flex items-center justify-between gap-2">
              <Button disabled={query.page <= 1} onClick={() => setQuery((q) => ({ page: q.page - 1 }))}>
                Previous
              </Button>
              <span className="text-sm text-muted">
                Page {query.page} of {pages}
              </span>
              <Button disabled={query.page >= pages} onClick={() => setQuery((q) => ({ page: q.page + 1 }))}>
                Next
              </Button>
            </nav>
          )}
        </Card>
      )}
    </div>
  );
}

