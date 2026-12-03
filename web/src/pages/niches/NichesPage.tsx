import { type FormEvent, useEffect, useState } from 'react';
import { Link, useNavigate } from 'react-router';
import { useUser } from '../../auth/AuthContext.tsx';
import { Badge, Button, buttonClass, Card, Notice, PageHeader, SelectField, Spinner, TextField } from '../../components/ui.tsx';
import { api, errorMessage, fieldErrors } from '../../lib/api.ts';
import { countriesOf, countryName, flagOf } from '../../lib/country.ts';
import type { Channel, Niche, NicheSummary } from '../../lib/types.ts';
import { ChannelLine } from './NicheChannels.tsx';

function NewNicheForm({ onCancel }: { onCancel: () => void }) {
  const navigate = useNavigate();
  const [name, setName] = useState('');
  const [slug, setSlug] = useState('');
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    const found: Record<string, string> = {};
    if (!name.trim()) found.name = 'Required.';
    if (slug.trim() && !/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(slug.trim())) found.slug = 'Lowercase letters, digits and single hyphens.';
    setErrors(found);
    setError(null);
    if (Object.keys(found).length) return;
    setBusy(true);
    try {
      const niche = await api<Niche>('POST', '/niches', { name: name.trim(), ...(slug.trim() ? { slug: slug.trim() } : {}) });
      navigate(`/niches/${niche.id}`);
    } catch (err) {
      setErrors(fieldErrors(err));
      setError(errorMessage(err));
      setBusy(false);
    }
  };

  return (
    <Card>
      <h2 className="text-lg font-semibold">New niche by hand</h2>
      <p className="mt-1 text-sm text-muted">A niche made here starts without reference videos, so its channels get no automatic videos yet. Open the niche and use Find reference videos, or let Discovery create the niche with them.</p>
      <form onSubmit={submit} noValidate className="mt-4 grid gap-4 sm:grid-cols-[1fr_1fr_auto] sm:items-start">
        <TextField label="Name" name="name" value={name} onChange={(e) => setName(e.target.value)} error={errors.name} maxLength={100} />
        <TextField label="Slug" name="slug" value={slug} onChange={(e) => setSlug(e.target.value)} error={errors.slug} hint="Optional: made from the name." maxLength={60} />
        <div className="flex gap-2 sm:pt-6">
          <Button type="submit" variant="primary" busy={busy}>
            Create niche
          </Button>
          <Button variant="ghost" onClick={onCancel}>
            Cancel
          </Button>
        </div>
      </form>
      {error && !Object.keys(errors).length && (
        <div className="mt-3">
          <Notice tone="danger">{error}</Notice>
        </div>
      )}
    </Card>
  );
}

/** Every niche with its channels: the way into a niche, a channel and its videos without the walkthrough. */
export function NichesPage() {
  const user = useUser();
  const [niches, setNiches] = useState<NicheSummary[] | null>(null);
  const [channels, setChannels] = useState<Channel[]>([]);
  // The form to create a niche by hand stays closed until its button is pressed.
  const [creating, setCreating] = useState(false);
  // The country whose niches are listed; empty lists every niche.
  const [country, setCountry] = useState('');
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    Promise.all([api<NicheSummary[]>('GET', '/niches'), api<Channel[]>('GET', '/channels')])
      .then(([n, c]) => {
        if (cancelled) return;
        setNiches(n);
        setChannels(c);
      })
      .catch((e: unknown) => !cancelled && setError(errorMessage(e)));
    return () => {
      cancelled = true;
    };
  }, []);

  // The countries of the niches on the list, by name; a niche with no language yet shows under "All countries" only.
  const countries = [...new Set((niches ?? []).flatMap((n) => countriesOf(n.languages)))].toSorted((a, b) => countryName(a).localeCompare(countryName(b)));
  const shown = country ? niches?.filter((n) => countriesOf(n.languages).includes(country)) : niches;

  return (
    <div className="flex flex-col gap-6">
      <PageHeader
        title="Niches"
        description="Your niches and the channels of each one. Open a channel to see and generate its videos."
        actions={
          <>
            {user.isAdmin && (
              <Button aria-expanded={creating} onClick={() => setCreating((c) => !c)}>
                New niche by hand
              </Button>
            )}
            <Link to="/discovery" className={buttonClass('primary')}>
              New niche (Discovery)
            </Link>
          </>
        }
      />
      {user.isAdmin && creating && <NewNicheForm onCancel={() => setCreating(false)} />}
      {error && <Notice tone="danger">{error}</Notice>}
      {!niches && !error && <Spinner label="Loading niches…" />}
      {niches?.length === 0 && (
        <Card>
          <p className="text-sm text-muted">No niches yet. Discovery finds one with proof that it works.</p>
        </Card>
      )}
      {countries.length > 0 && (
        <div className="w-56">
          <SelectField label="Country" value={country} onChange={(e) => setCountry(e.target.value)}>
            <option value="">All countries</option>
            {countries.map((c) => (
              <option key={c} value={c}>
                {flagOf(c)} {countryName(c)}
              </option>
            ))}
          </SelectField>
        </div>
      )}
      {shown?.map((n) => {
        const mine = channels.filter((c) => c.nicheId === n.id);
        const own = countriesOf(n.languages);
        return (
          <Card key={n.id}>
            <div className="flex flex-wrap items-center gap-3">
              <h2 className="min-w-0 flex-1 text-lg font-semibold">
                <Link to={`/niches/${n.id}`} className="text-brand underline-offset-2 hover:underline">
                  {n.name}
                </Link>
              </h2>
              {own.length > 0 && (
                <span className="text-sm" title={own.map(countryName).join(', ')}>
                  <span aria-hidden="true">{own.map(flagOf).join(' ')}</span>
                  <span className="sr-only">{own.map(countryName).join(', ')}</span>
                </span>
              )}
              <span className="text-sm text-muted">{mine.length === 1 ? '1 channel' : `${mine.length} channels`}</span>
              {n.northVersion ? <Badge tone="ok">Content v{n.northVersion}</Badge> : <Badge tone="warn">No content yet</Badge>}
            </div>
            {mine.length === 0 ? (
              <p className="mt-2 text-sm text-muted">No channel yet: open the niche to connect one.</p>
            ) : (
              <ul className="mt-1">
                {mine.map((c) => (
                  <ChannelLine key={c.id} channel={c} />
                ))}
              </ul>
            )}
          </Card>
        );
      })}
    </div>
  );
}
