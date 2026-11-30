import { type FormEvent, useEffect, useState } from 'react';
import { Link, useNavigate } from 'react-router';
import { useUser } from '../../auth/AuthContext.tsx';
import { Badge, Button, Card, Notice, PageHeader, Spinner, TextField } from '../../components/ui.tsx';
import { api, errorMessage, fieldErrors } from '../../lib/api.ts';
import type { Niche, NicheSummary } from '../../lib/types.ts';

function NewNicheForm() {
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
      <h2 className="text-lg font-semibold">New niche</h2>
      <form onSubmit={submit} noValidate className="mt-4 grid gap-4 sm:grid-cols-[1fr_1fr_auto] sm:items-start">
        <TextField label="Name" name="name" value={name} onChange={(e) => setName(e.target.value)} error={errors.name} maxLength={100} />
        <TextField label="Slug" name="slug" value={slug} onChange={(e) => setSlug(e.target.value)} error={errors.slug} hint="Optional: made from the name." maxLength={60} />
        <div className="sm:pt-6">
          <Button type="submit" variant="primary" busy={busy}>
            Create niche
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

/** Niches and whether each has a north. Admins create them. */
export function NichesPage() {
  const user = useUser();
  const [niches, setNiches] = useState<NicheSummary[] | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    api<NicheSummary[]>('GET', '/niches')
      .then((n) => !cancelled && setNiches(n))
      .catch((e: unknown) => !cancelled && setError(errorMessage(e)));
    return () => {
      cancelled = true;
    };
  }, []);

  return (
    <div className="flex flex-col gap-6">
      <PageHeader title="Niches" description="Each niche has a north: the rules every script of its channels follows." />
      {user.isAdmin && <NewNicheForm />}
      <Card>
        {error && <Notice tone="danger">{error}</Notice>}
        {!niches && !error && <Spinner label="Loading niches…" />}
        {niches?.length === 0 && <p className="text-sm text-muted">No niches yet.{user.isAdmin ? ' Create the first one above.' : ''}</p>}
        {niches && niches.length > 0 && (
          <ul>
            {niches.map((n) => (
              <li key={n.id} className="flex flex-wrap items-center gap-3 border-b border-line py-3 last:border-b-0">
                <div className="min-w-0 flex-1">
                  <Link to={`/niches/${n.id}`} className="font-medium text-brand underline-offset-2 hover:underline">
                    {n.name}
                  </Link>
                  <p className="text-xs text-muted">{n.slug}</p>
                </div>
                {n.northVersion ? <Badge tone="ok">North v{n.northVersion}</Badge> : <Badge tone="warn">No north yet</Badge>}
              </li>
            ))}
          </ul>
        )}
      </Card>
    </div>
  );
}
