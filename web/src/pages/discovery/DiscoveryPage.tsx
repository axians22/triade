import { useCallback, useEffect, useRef, useState } from 'react';
import { Link } from 'react-router';
import { useUser } from '../../auth/AuthContext.tsx';
import { Badge, Button, Card, Notice, PageHeader, SelectField, Spinner, formatDateTime } from '../../components/ui.tsx';
import { api, ApiError, errorMessage } from '../../lib/api.ts';
import { type CandidateStatus, DISCOVERY_LANGUAGES, type DiscoveryRun, type DiscoveryRuns, type NicheCandidate } from '../../lib/types.ts';

/** How often the page reads the run while it is going. */
export const POLL_MS = 3000;

const FLAGS: Record<string, string> = { en: '🇺🇸', pt: '🇧🇷', es: '🇲🇽' };
export const LANGUAGE_NAMES: Record<string, string> = { en: 'English', pt: 'Portuguese', es: 'Spanish' };

export const RUN_ERRORS: Record<string, string> = {
  youtube_key_missing: 'No YouTube Data API key. Add it in Settings › API keys, then run again.',
  youtube_key_invalid: 'YouTube rejected the key, or the YouTube Data API v3 is not enabled for it. Check it in Settings › API keys.',
  youtube_unavailable: 'YouTube did not answer. Try again later.',
  interrupted: 'The API restarted during the run. Run it again.',
  internal: 'The run failed. Check the API log.',
};
export const RUN_NOTES: Record<string, string> = {
  budget_reached: 'Stopped at the quota budget of a run; the next run continues with the seeds not searched yet.',
  youtube_quota_exceeded: "YouTube's daily quota ran out; what was found is kept. The quota resets at midnight Pacific time.",
};

const STATUS_FILTERS: { id: CandidateStatus | ''; label: string }[] = [
  { id: 'NEW', label: 'New' },
  { id: 'CREATED', label: 'Created' },
  { id: 'DISMISSED', label: 'Dismissed' },
  { id: '', label: 'All' },
];

/** Whether a run is still going. */
export const active = (run: DiscoveryRun | null | undefined) => run?.status === 'QUEUED' || run?.status === 'RUNNING';
const compact = (n: number) => new Intl.NumberFormat('en', { notation: 'compact', maximumFractionDigits: 1 }).format(n);
const duration = (s: number) => (s >= 3600 ? `${Math.floor(s / 3600)}:${String(Math.floor((s % 3600) / 60)).padStart(2, '0')}:${String(s % 60).padStart(2, '0')}` : `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`);

function RunStatus({ run }: { run: DiscoveryRun | null }) {
  if (!run) return <p className="text-sm text-muted">No run yet.</p>;
  const tone = run.status === 'DONE' ? 'ok' : run.status === 'FAILED' ? 'danger' : 'info';
  return (
    <div className="flex flex-col gap-2 text-sm">
      <div className="flex flex-wrap items-center gap-2">
        <Badge tone={tone}>{run.status === 'RUNNING' || run.status === 'QUEUED' ? 'Running' : run.status === 'DONE' ? 'Done' : 'Failed'}</Badge>
        <span className="text-muted">
          {run.trigger === 'weekly' ? 'Weekly run' : run.trigger === 'niche' ? 'Search from a channel' : 'Manual run'} · {formatDateTime(run.startedAt)}
        </span>
        {active(run) && <Spinner />}
      </div>
      <p>
        Searched {run.pairsDone} of {run.pairsPlanned || '…'} seed × language · {run.unitsUsed.toLocaleString('en')} of {run.unitsBudget.toLocaleString('en')} quota units · {run.candidates}{' '}
        candidate{run.candidates === 1 ? '' : 's'}
      </p>
      {run.error && <Notice tone="danger">{RUN_ERRORS[run.error] ?? `The run failed (${run.error}).`}</Notice>}
      {run.note && <Notice tone="warn">{run.trigger === 'niche' && run.note === 'budget_reached' ? 'The search stopped at the quota budget of a run (Settings › Discovery).' : (RUN_NOTES[run.note] ?? run.note)}</Notice>}
    </div>
  );
}

function CandidateCard({ candidate, admin, onChanged }: { candidate: NicheCandidate; admin: boolean; onChanged: (c: NicheCandidate) => void }) {
  const [busy, setBusy] = useState<'create' | 'dismiss' | null>(null);
  const [error, setError] = useState<string | null>(null);
  const c = candidate;
  const name = c.draft?.nicheName ?? c.seed;

  const create = async () => {
    setBusy('create');
    setError(null);
    try {
      const res = await api<{ candidate: NicheCandidate; nicheId: string }>('POST', `/discovery/candidates/${c.id}/create-niche`);
      onChanged(res.candidate);
    } catch (err) {
      setError(err instanceof ApiError && err.code === 'invalid_state' ? 'This candidate was already created or dismissed. Reload the page.' : errorMessage(err));
    } finally {
      setBusy(null);
    }
  };
  const dismiss = async () => {
    setBusy('dismiss');
    setError(null);
    try {
      onChanged(await api<NicheCandidate>('POST', `/discovery/candidates/${c.id}/dismiss`));
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setBusy(null);
    }
  };

  return (
    <li>
      <Card className="flex flex-col gap-4">
        <div className="flex flex-wrap items-start justify-between gap-2">
          <div className="min-w-0">
            <h2 className="text-lg font-semibold break-words">{name}</h2>
            <p className="text-xs text-muted">
              <span aria-hidden="true">{FLAGS[c.language]} </span>
              {c.language.toUpperCase()} · seed “{c.seed}”{c.draft ? ` · ${c.draft.format === 'short' ? 'Shorts' : 'Long videos'}` : ''}
            </p>
          </div>
          <div className="flex flex-wrap gap-2">
            {c.status === 'CREATED' && <Badge tone="ok">Created</Badge>}
            {c.status === 'DISMISSED' && <Badge>Dismissed</Badge>}
            <Badge tone="info">Score {c.score.toFixed(1)}</Badge>
          </div>
        </div>

        <dl className="grid grid-cols-3 gap-2 text-center text-sm">
          <div className="rounded-md bg-sunken p-2">
            <dt className="text-xs text-muted">Outlier channels</dt>
            <dd className="font-semibold">{c.outlierChannels}</dd>
          </div>
          <div className="rounded-md bg-sunken p-2">
            <dt className="text-xs text-muted">Median ratio</dt>
            <dd className="font-semibold">×{c.medianRatio.toFixed(1)}</dd>
          </div>
          <div className="rounded-md bg-sunken p-2">
            <dt className="text-xs text-muted">Outlier videos</dt>
            <dd className="font-semibold">{c.outlierCount}</dd>
          </div>
        </dl>

        {c.draft ? (
          <>
            <p className="text-sm">{c.draft.summary}</p>
            <details className="rounded-md border border-line p-3 text-sm">
              <summary className="cursor-pointer font-medium">Draft content</summary>
              <dl className="mt-3 flex flex-col gap-2">
                {(
                  [
                    ['Narrator', c.draft.north.narrator],
                    ['Central topic', c.draft.north.theme],
                    ['Promise', c.draft.north.promise],
                    ['Structure', c.draft.north.structure],
                    ['Tone and vocabulary', c.draft.north.tone],
                    ['Audience', c.draft.north.audience],
                    ['Forbidden topics', c.draft.north.forbidden.join(', ') || '—'],
                  ] as const
                ).map(([label, value]) => (
                  <div key={label}>
                    <dt className="text-xs font-semibold uppercase tracking-wide text-muted">{label}</dt>
                    <dd className="whitespace-pre-line break-words">{value}</dd>
                  </div>
                ))}
              </dl>
            </details>
          </>
        ) : (
          <p className="text-sm text-muted">
            {c.draftStatus === 'skipped'
              ? 'Found by “Find reference videos” on a channel: these are reference videos of that channel, so no draft was written.'
              : `${c.draftStatus === 'missing' ? 'No AI draft: no AI provider has a key (Settings › API keys).' : 'The AI did not write a draft for this one.'} The channel is then created without content, to write by hand.`}
          </p>
        )}

        <details className="text-sm" open>
          <summary className="cursor-pointer font-medium">Outlier videos ({c.samples.length})</summary>
          <ul className="mt-3 flex flex-col gap-3">
            {c.samples.map((v) => (
              <li key={v.videoId} className="flex gap-3">
                {v.thumbnail ? (
                  <img src={v.thumbnail} alt="" loading="lazy" referrerPolicy="no-referrer" className="h-[4.5rem] w-32 shrink-0 rounded object-cover" />
                ) : (
                  <div className="h-[4.5rem] w-32 shrink-0 rounded bg-sunken" />
                )}
                <div className="min-w-0 flex-1">
                  <a href={v.url} target="_blank" rel="noopener noreferrer" className="line-clamp-2 font-medium break-words text-info hover:underline">
                    {v.title}
                  </a>
                  <p className="text-xs text-muted">
                    {compact(v.views)} views · <span className="font-semibold text-ink">×{v.ratio.toFixed(1)}</span> · {duration(v.durationSeconds)}
                  </p>
                  <a href={v.channelUrl} target="_blank" rel="noopener noreferrer" className="block truncate text-xs text-muted hover:underline">
                    {v.channelTitle}
                  </a>
                </div>
              </li>
            ))}
          </ul>
        </details>

        {error && <Notice tone="danger">{error}</Notice>}
        <div className="flex flex-wrap gap-2">
          {c.status === 'CREATED' && c.createdNicheId && (
            <Link to={admin ? `/themes/new?step=theme&channel=${c.createdNicheId}` : `/channels/${c.createdNicheId}`} className="inline-flex min-h-10 items-center rounded-md border border-brand bg-brand px-4 py-2 text-sm font-medium text-on-brand">
              {admin ? 'Set up channel' : 'Open channel'}
            </Link>
          )}
          {admin && c.status === 'NEW' && (
            <>
              <Button variant="primary" onClick={() => void create()} busy={busy === 'create'} disabled={busy !== null}>
                Create channel
              </Button>
              <Button onClick={() => void dismiss()} busy={busy === 'dismiss'} disabled={busy !== null}>
                Dismiss
              </Button>
            </>
          )}
        </div>
      </Card>
    </li>
  );
}

/**
 * Discovery (ADR 0015): channel ideas found from outlier videos on YouTube. Admins run it and turn a candidate into a channel;
 * moderators only read.
 */
export function DiscoveryPage() {
  const user = useUser();
  const admin = user.isAdmin;
  const [runs, setRuns] = useState<DiscoveryRuns | null>(null);
  const [candidates, setCandidates] = useState<NicheCandidate[] | null>(null);
  const [language, setLanguage] = useState('');
  // The niche searched for (the seed) whose candidates are listed; empty lists every niche.
  const [seed, setSeed] = useState('');
  const [seeds, setSeeds] = useState<string[]>([]);
  const [status, setStatus] = useState<CandidateStatus | ''>('NEW');
  const [error, setError] = useState<string | null>(null);
  const [starting, setStarting] = useState(false);
  const wasActive = useRef(false);

  // Only the answer to the latest request is shown: a slower, older one must not replace the list of the niche picked now.
  const request = useRef(0);

  const loadSeeds = useCallback(() => {
    // The filter is a convenience, so it fails quietly.
    api<string[]>('GET', '/discovery/seeds')
      .then(setSeeds)
      .catch(() => undefined);
  }, []);

  const loadCandidates = useCallback(() => {
    const mine = ++request.current;
    const q = new URLSearchParams();
    if (language) q.set('language', language);
    if (status) q.set('status', status);
    if (seed) q.set('seed', seed);
    const qs = q.toString();
    api<NicheCandidate[]>('GET', `/discovery/candidates${qs ? `?${qs}` : ''}`)
      .then((list) => mine === request.current && setCandidates(list))
      .catch((e: unknown) => mine === request.current && setError(errorMessage(e)));
  }, [language, status, seed]);

  const loadRuns = useCallback(() => {
    api<DiscoveryRuns>('GET', '/discovery/runs')
      .then(setRuns)
      .catch((e: unknown) => setError(errorMessage(e)));
  }, []);

  useEffect(loadRuns, [loadRuns]);
  useEffect(loadCandidates, [loadCandidates]);
  useEffect(loadSeeds, [loadSeeds]);

  // While a run goes, read it every few seconds; when it ends, reload the candidates.
  const running = active(runs?.latest);
  useEffect(() => {
    if (!running) {
      if (wasActive.current) {
        loadCandidates();
        // The run may have brought a niche that had no candidates.
        loadSeeds();
      }
      wasActive.current = false;
      return;
    }
    wasActive.current = true;
    const t = setInterval(loadRuns, POLL_MS);
    return () => clearInterval(t);
  }, [running, loadRuns, loadCandidates, loadSeeds]);

  const runNow = async () => {
    setStarting(true);
    setError(null);
    try {
      const run = await api<DiscoveryRun>('POST', '/discovery/runs');
      setRuns((r) => ({ latest: run, recent: [run, ...(r?.recent ?? [])] }));
    } catch (err) {
      if (err instanceof ApiError && err.code === 'discovery_running') loadRuns();
      else setError(errorMessage(err));
    } finally {
      setStarting(false);
    }
  };

  const changed = (c: NicheCandidate) => setCandidates((list) => list?.map((x) => (x.id === c.id ? c : x)) ?? list);

  return (
    <div className="flex flex-col gap-6">
      <PageHeader
        title="Discovery"
        description="Channel ideas found from YouTube videos that got far more views than their channel usually gets."
        actions={
          admin && (
            <Button variant="primary" onClick={() => void runNow()} busy={starting} disabled={running}>
              {running ? 'Running…' : 'Run now'}
            </Button>
          )
        }
      />
      {error && <Notice tone="danger">{error}</Notice>}
      <Card>
        <h2 className="mb-3 text-sm font-semibold uppercase tracking-wide text-muted">Latest run</h2>
        {runs ? <RunStatus run={runs.latest} /> : <Spinner label="Loading…" />}
      </Card>

      <div className="flex flex-wrap items-end gap-4">
        <div className="w-56">
          <SelectField label="Topic" value={seed} onChange={(e) => setSeed(e.target.value)}>
            <option value="">All topics</option>
            {/* A niche picked before its candidates were removed stays in the list, so the select never shows a blank. */}
            {[...new Set([...seeds, ...(seed ? [seed] : [])])].map((s) => (
              <option key={s} value={s}>
                {s.charAt(0).toUpperCase() + s.slice(1)}
              </option>
            ))}
          </SelectField>
        </div>
        <div className="w-44">
          <SelectField label="Language" value={language} onChange={(e) => setLanguage(e.target.value)}>
            <option value="">All languages</option>
            {DISCOVERY_LANGUAGES.map((l) => (
              <option key={l} value={l}>
                {FLAGS[l]} {LANGUAGE_NAMES[l]}
              </option>
            ))}
          </SelectField>
        </div>
        <fieldset className="flex flex-wrap gap-1">
          <legend className="sr-only">Status</legend>
          {STATUS_FILTERS.map((f) => (
            <Button key={f.label} variant={status === f.id ? 'primary' : 'secondary'} aria-pressed={status === f.id} onClick={() => setStatus(f.id)} className="px-3">
              {f.label}
            </Button>
          ))}
        </fieldset>
      </div>

      {!candidates && !error && <Spinner label="Loading candidates…" />}
      {candidates?.length === 0 && (seed || language) && (
        <Card>
          <h2 className="font-semibold">Nothing matches these filters</h2>
          <p className="mt-2 text-sm text-muted">
            No {status ? `${STATUS_FILTERS.find((f) => f.id === status)?.label.toLowerCase()} ` : ''}candidates{seed ? ` for the topic “${seed}”` : ''}
            {language ? ` in ${LANGUAGE_NAMES[language as keyof typeof LANGUAGE_NAMES] ?? language}` : ''}. Pick another status, or go back to all topics and languages.
          </p>
          <div className="mt-3">
            <Button
              onClick={() => {
                setSeed('');
                setLanguage('');
              }}
            >
              Show all topics
            </Button>
          </div>
        </Card>
      )}
      {candidates?.length === 0 && !seed && !language && (
        <Card>
          <h2 className="font-semibold">No candidates{status ? ` (${STATUS_FILTERS.find((f) => f.id === status)?.label.toLowerCase()})` : ''} yet</h2>
          <ol className="mt-2 list-decimal space-y-1 pl-5 text-sm text-muted">
            <li>
              Create an API key in your Google Cloud project (APIs &amp; Services › Credentials › API key), restricted to the YouTube Data API v3.
            </li>
            <li>
              Paste it in{' '}
              <Link to="/settings" className="text-info underline">
                Settings › API keys › YouTube Data API
              </Link>
              . An AI key there also lets Discovery draft each channel&apos;s content.
            </li>
            <li>{admin ? 'Press Run now. A run takes a few minutes and spends at most the quota set in Settings › Discovery.' : 'Ask an admin to run Discovery.'}</li>
          </ol>
        </Card>
      )}
      {candidates && candidates.length > 0 && (
        <ul className="flex flex-col gap-4">
          {candidates.map((c) => (
            <CandidateCard key={c.id} candidate={c} admin={admin} onChanged={changed} />
          ))}
        </ul>
      )}
    </div>
  );
}
