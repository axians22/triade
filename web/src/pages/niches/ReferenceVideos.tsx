import { type FormEvent, useEffect, useState } from 'react';
import { Button, Card, Notice, SelectField, Spinner, TextField } from '../../components/ui.tsx';
import { api, ApiError, errorMessage, fieldErrors } from '../../lib/api.ts';
import { DISCOVERY_LANGUAGES, type DiscoveryRun, type DiscoveryRuns, type Niche, type NicheReferences } from '../../lib/types.ts';
import { ReferenceDialog } from './ReferenceDialog.tsx';
import { active, LANGUAGE_NAMES, POLL_MS, RUN_ERRORS, RUN_NOTES } from '../discovery/DiscoveryPage.tsx';

const NO_REFERENCES: NicheReferences = { sources: [], videos: 0 };
/** The same rule as the API: a plain topic, like a seed of Settings › Discovery. */
const PLAIN_TOPIC = /^[^<>{}]+$/;

export const NO_VIDEO_STOOD_OUT = 'No video stood out for this term. Try a broader term.';
const RUNNING_ELSEWHERE = 'Another search is running (a Discovery run, or the search of another channel). Wait for it to end, then try again.';
/** Discovery's own text for this note speaks of the seeds of a full run, which a search of one term does not have. */
const BUDGET_REACHED = 'The search stopped at the quota budget of a run (Settings › Discovery), so it may have missed videos.';

const videosText = (n: number) => (n === 1 ? '1 reference video' : `${n.toLocaleString('en')} reference videos`);
const languageName = (id: string) => LANGUAGE_NAMES[id] ?? id;

export function seedError(seed: string): string | undefined {
  if (!seed) return 'Required.';
  if (seed.length < 2 || seed.length > 60) return 'Between 2 and 60 characters.';
  return PLAIN_TOPIC.test(seed) ? undefined : 'A plain topic, without < > { }.';
}

interface Outcome {
  tone: 'ok' | 'warn' | 'danger';
  text: string;
  note?: string;
}

/** What a finished search did, from its run (null when it is no longer among the latest runs) and the count before and after. */
export function searchOutcome(run: DiscoveryRun | null, before: number, after: number): Outcome {
  if (run?.error) return { tone: 'danger', text: RUN_ERRORS[run.error] ?? `The search failed (${run.error}).` };
  const note = run?.note ? (run.note === 'budget_reached' ? BUDGET_REACHED : (RUN_NOTES[run.note] ?? run.note)) : undefined;
  // Stopped before the only term was searched: it says nothing about the term.
  if (run?.note && run.pairsDone === 0) return { tone: 'warn', text: 'The search did not finish. Try again later.', note };
  if (after > before) return { tone: 'ok', text: `Found ${videosText(after - before).replace('reference', 'new reference')}. This channel now has ${videosText(after)}.`, note };
  // The search found outliers, but every one of them was already here.
  if (run && run.candidates > 0) return { tone: 'warn', text: `This search found only videos the channel already has (${videosText(after)}). Try another term.`, note };
  return { tone: 'warn', text: NO_VIDEO_STOOD_OUT, note };
}

interface Pending {
  runId: string;
  /** The reference videos the niche had when the search started. */
  before: number;
}

/**
 * The reference (outlier) videos of a niche: how many it has and the searches they came from. An admin searches one
 * term in one language; the search is a Discovery run of that single pair, read every few seconds until it ends.
 */
export function ReferenceVideosCard({ niche, canEdit, onChanged }: { niche: Niche; canEdit: boolean; onChanged: (r: NicheReferences) => void }) {
  const references = niche.references ?? NO_REFERENCES;
  const [seed, setSeed] = useState('');
  const [language, setLanguage] = useState<string>(DISCOVERY_LANGUAGES[0]);
  const [errors, setErrors] = useState<Record<string, string | undefined>>({});
  const [error, setError] = useState<string | null>(null);
  const [starting, setStarting] = useState(false);
  const [pending, setPending] = useState<Pending | null>(null);
  const [outcome, setOutcome] = useState<Outcome | null>(null);
  const [watching, setWatching] = useState(false);
  const nicheId = niche.id;
  const busy = starting || pending !== null;

  useEffect(() => {
    if (!pending) return;
    // Set when the search is settled or the card goes away: an answer that comes after that changes nothing.
    let done = false;
    let checking = false;
    let failures = 0;
    const check = async () => {
      if (checking) return;
      checking = true;
      try {
        const runs = await api<DiscoveryRuns>('GET', '/discovery/runs');
        if (done) return;
        const run = runs.recent.find((r) => r.id === pending.runId) ?? null;
        if (active(run)) {
          failures = 0;
          setError(null);
          return;
        }
        const fresh = (await api<Niche>('GET', `/niches/${nicheId}`)).references ?? NO_REFERENCES;
        if (done) return;
        done = true;
        clearInterval(timer);
        setError(null);
        onChanged(fresh);
        setOutcome(searchOutcome(run, pending.before, fresh.videos));
        setPending(null);
      } catch (err) {
        if (done) return;
        // A lost answer, of the run or of the niche, is not the end of the search: ask again on the next tick.
        failures += 1;
        const refused = err instanceof ApiError && err.status >= 400 && err.status < 500;
        if (!refused && failures < 4) return;
        done = true;
        clearInterval(timer);
        setError(errorMessage(err));
        setPending(null);
      } finally {
        checking = false;
      }
    };
    const timer = setInterval(() => void check(), POLL_MS);
    return () => {
      done = true;
      clearInterval(timer);
    };
  }, [pending, nicheId, onChanged]);

  const search = async (term: string, lang: string) => {
    setError(null);
    setOutcome(null);
    setStarting(true);
    try {
      const run = await api<DiscoveryRun>('POST', `/niches/${nicheId}/reference-search`, { seed: term, language: lang });
      setPending({ runId: run.id, before: references.videos });
    } catch (err) {
      const fields = fieldErrors(err);
      setErrors({ seed: fields.seed, language: fields.language });
      if (err instanceof ApiError && err.code === 'discovery_running') setError(RUNNING_ELSEWHERE);
      else if (!fields.seed && !fields.language) setError(errorMessage(err));
    } finally {
      setStarting(false);
    }
  };

  const submit = (e: FormEvent) => {
    e.preventDefault();
    const term = seed.trim();
    const bad = seedError(term);
    setErrors({ seed: bad });
    if (!bad) void search(term, language);
  };

  return (
    <Card>
      <h2 className="text-lg font-semibold">Reference videos</h2>
      <p className="mt-1 text-sm text-muted">
        Videos of other channels that got far more views than their channel usually gets. Each automatic video of this channel is a new, original topic modelled on one of them; without reference videos it
        gets no automatic videos.
      </p>
      <div className="mt-3 flex flex-wrap items-center gap-3">
        <p className="min-w-0 flex-1 font-medium">{references.videos === 0 ? 'No reference videos yet.' : `This channel has ${videosText(references.videos)}.`}</p>
        {references.videos > 0 && <Button onClick={() => setWatching(true)}>Watch videos</Button>}
      </div>
      {watching && <ReferenceDialog nicheId={nicheId} onClose={() => setWatching(false)} />}
      {references.sources.length > 0 && (
        <ul className="mt-2" aria-label="Searches the reference videos come from">
          {references.sources.map((s) => (
            <li key={`${s.language}:${s.seed}`} className="flex flex-wrap items-center gap-3 border-b border-line py-2 last:border-b-0">
              <span className="min-w-0 flex-1 break-words text-sm">
                {s.seed} · {languageName(s.language)}
              </span>
              {canEdit && (
                <Button className="min-h-8 py-1" disabled={busy} aria-label={`Search again: ${s.seed} · ${languageName(s.language)}`} onClick={() => void search(s.seed, s.language)}>
                  Search again
                </Button>
              )}
            </li>
          ))}
        </ul>
      )}
      {canEdit && (
        <form onSubmit={submit} noValidate className="mt-4 grid gap-4 sm:grid-cols-[minmax(0,1fr)_minmax(0,12rem)_auto] sm:items-start">
          <TextField label="Search term" name="seed" value={seed} onChange={(e) => setSeed(e.target.value)} error={errors.seed} hint="What you would type on YouTube, such as stoicism or ancient Rome." maxLength={60} />
          <SelectField label="Language" name="language" value={language} onChange={(e) => setLanguage(e.target.value)} error={errors.language}>
            {DISCOVERY_LANGUAGES.map((l) => (
              <option key={l} value={l}>
                {languageName(l)}
              </option>
            ))}
          </SelectField>
          <div className="sm:pt-6">
            <Button type="submit" variant="primary" busy={starting} disabled={busy}>
              Find reference videos
            </Button>
          </div>
        </form>
      )}
      {!canEdit && references.videos === 0 && <p className="mt-2 text-sm text-muted">An admin can search for them here.</p>}
      <div className="mt-3 flex flex-col gap-2" aria-live="polite">
        {pending && <Spinner label="Searching YouTube… This usually takes less than a minute." />}
        {error && <Notice tone="danger">{error}</Notice>}
        {outcome && <Notice tone={outcome.tone}>{outcome.text}</Notice>}
        {outcome?.note && <Notice tone="warn">{outcome.note}</Notice>}
      </div>
      {canEdit && <p className="mt-3 text-xs text-muted">A search spends YouTube quota (about 100 units) and only one runs at a time, together with Discovery.</p>}
    </Card>
  );
}
