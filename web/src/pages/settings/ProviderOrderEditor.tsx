import { useId, useState } from 'react';
import { Button } from '../../components/ui.tsx';
import { AI_PROVIDERS, type AiProvider, FALLBACK_ONLY_PROVIDERS } from '../../lib/types.ts';
import { PROVIDER_LABELS } from './settings-form.ts';

/** The AI providers to try for a script, in order: move up and down, remove, add. */
export function ProviderOrderEditor({ value, onChange, error }: { value: string[]; onChange: (next: string[]) => void; error?: string }) {
  const unused = AI_PROVIDERS.filter((p) => !value.includes(p));
  const [toAdd, setToAdd] = useState<string>('');
  const id = useId();
  const pick = toAdd && unused.includes(toAdd as AiProvider) ? toAdd : (unused[0] ?? '');

  const move = (i: number, by: number) => {
    const next = [...value];
    const [item] = next.splice(i, 1);
    next.splice(i + by, 0, item!);
    onChange(next);
  };

  return (
    <fieldset className="flex flex-col gap-2" aria-describedby={error ? `${id}-error` : undefined}>
      <legend className="text-sm font-medium">Provider order</legend>
      <p className="text-xs text-muted">The script step tries these in order and falls back to the next on a failure. NVIDIA and Cloudflare can only be fallbacks.</p>
      <ol className="flex flex-col gap-2">
        {value.map((p, i) => (
          <li key={p} className="flex items-center gap-2 rounded-md border border-line bg-sunken px-3 py-2">
            <span className="w-6 text-sm text-muted">{i + 1}.</span>
            <span className="min-w-0 flex-1 text-sm font-medium">
              {PROVIDER_LABELS[p] ?? p}
              {FALLBACK_ONLY_PROVIDERS.includes(p as AiProvider) && <span className="ml-2 text-xs font-normal text-muted">(fallback only)</span>}
            </span>
            <span className="flex shrink-0 items-center gap-1">
            <Button variant="ghost" className="min-h-8 px-2 py-1" aria-label={`Move ${PROVIDER_LABELS[p]} up`} disabled={i === 0} onClick={() => move(i, -1)}>
              ↑
            </Button>
            <Button variant="ghost" className="min-h-8 px-2 py-1" aria-label={`Move ${PROVIDER_LABELS[p]} down`} disabled={i === value.length - 1} onClick={() => move(i, 1)}>
              ↓
            </Button>
            <Button variant="ghost" className="min-h-8 px-2 py-1" aria-label={`Remove ${PROVIDER_LABELS[p]}`} onClick={() => onChange(value.filter((x) => x !== p))}>
              Remove
            </Button>
            </span>
          </li>
        ))}
      </ol>
      {unused.length > 0 && (
        <div className="flex flex-wrap items-end gap-2">
          <label className="flex flex-col gap-1 text-sm">
            <span className="sr-only">Provider to add</span>
            <select value={pick} onChange={(e) => setToAdd(e.target.value)} className="rounded-md border border-line bg-surface px-3 py-2 text-sm">
              {unused.map((p) => (
                <option key={p} value={p}>
                  {PROVIDER_LABELS[p]}
                </option>
              ))}
            </select>
          </label>
          <Button onClick={() => pick && onChange([...value, pick])}>Add provider</Button>
        </div>
      )}
      {error && (
        <p id={`${id}-error`} className="text-xs font-medium text-danger">
          {error}
        </p>
      )}
    </fieldset>
  );
}
