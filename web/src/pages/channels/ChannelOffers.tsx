import { type FormEvent, useRef, useState } from 'react';
import { Badge, Button, Notice, TextField } from '../../components/ui.tsx';
import { api, errorMessage, fieldErrors } from '../../lib/api.ts';
import type { Channel, Offer } from '../../lib/types.ts';
import { safePaymentUrl } from '../blog/SalesPage.tsx';

export const OFFERS_MAX = 6;
const EMPTY: Offer = { title: '', description: '', price: '', url: '' };

/** The first thing wrong in each field, keyed like the API's paths ("offers.0.title"). */
export function offerErrors(offers: Offer[]): Record<string, string> {
  const out: Record<string, string> = {};
  offers.forEach((o, i) => {
    const at = (field: keyof Offer, message: string) => (out[`offers.${i}.${field}`] = message);
    if (o.title.trim().length < 3) at('title', 'At least 3 characters.');
    if (!o.description.trim()) at('description', 'Required.');
    if (!safePaymentUrl(o.url.trim())) at('url', 'An https:// address.');
    for (const field of ['title', 'description', 'price'] as const) if (/[<>]/.test(o[field])) at(field, 'Plain text, without < >.');
  });
  return out;
}

/** The cards the page shows besides the product (ADR 0025): free ones, or paid ones that open the seller's link. */
export function ChannelOffers({ channel, admin, onChanged }: { channel: Channel; admin: boolean; onChanged: () => void }) {
  const [rows, setRows] = useState(() => channel.offers.map((offer, key) => ({ key, offer })));
  // The key of the next card added: a removed card never gives its key to another.
  const nextKey = useRef(channel.offers.length);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [error, setError] = useState<string | null>(null);
  const [saved, setSaved] = useState(false);
  const [busy, setBusy] = useState(false);
  const paid = rows.some((r) => r.offer.price.trim() !== '');

  const set = (key: number, field: keyof Offer, value: string) => {
    setSaved(false);
    setRows((all) => all.map((r) => (r.key === key ? { ...r, offer: { ...r.offer, [field]: value } } : r)));
  };

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    const offers = rows.map((r) => ({ title: r.offer.title.trim(), description: r.offer.description.trim(), price: r.offer.price.trim(), url: r.offer.url.trim() }));
    const found = offerErrors(offers);
    setErrors(found);
    setError(null);
    setSaved(false);
    if (Object.keys(found).length) return;
    setBusy(true);
    try {
      await api('PUT', `/channels/${channel.id}/offers`, { offers });
      setSaved(true);
      onChanged();
    } catch (err) {
      setErrors(fieldErrors(err));
      setError(errorMessage(err));
    } finally {
      setBusy(false);
    }
  };

  return (
    <section aria-label={`More cards on the page of ${channel.name}`} className="flex flex-col gap-3 rounded-md border border-line p-3">
      <div className="flex flex-wrap items-center gap-2">
        <h4 className="text-sm font-semibold">More cards on the page</h4>
        <Badge>
          {rows.length} of {OFFERS_MAX}
        </Badge>
      </div>
      <p className="text-sm text-muted">Other things the page offers, free or paid. A paid card opens your own payment link.</p>
      {paid && !channel.sellerIdentified && <Notice tone="warn">Paid cards stay off the page until the seller (name, CPF or CNPJ, address and e-mail) is filled in under Product for sale.</Notice>}
      {!admin && (
        <ul>
          {channel.offers.map((o, i) => (
            <li key={`${i}-${o.title}`} className="border-b border-line py-2 text-sm last:border-b-0">
              <strong>{o.title}</strong> · {o.price || 'Free'} <span className="block text-muted">{o.description}</span>
            </li>
          ))}
        </ul>
      )}
      {admin && (
        <form onSubmit={submit} noValidate className="flex flex-col gap-3">
          {rows.map((r, i) => (
            <fieldset key={r.key} className="grid gap-3 rounded-md bg-sunken p-3 sm:grid-cols-2">
              <legend className="sr-only">Card {i + 1}</legend>
              <TextField label={`Card ${i + 1}: title`} name={`offer-title-${r.key}`} value={r.offer.title} onChange={(e) => set(r.key, 'title', e.target.value)} error={errors[`offers.${i}.title`]} maxLength={80} />
              <TextField label={`Card ${i + 1}: price`} name={`offer-price-${r.key}`} value={r.offer.price} onChange={(e) => set(r.key, 'price', e.target.value)} error={errors[`offers.${i}.price`]} hint="As the visitor reads it; empty means free." maxLength={20} />
              <TextField label={`Card ${i + 1}: description`} name={`offer-description-${r.key}`} value={r.offer.description} onChange={(e) => set(r.key, 'description', e.target.value)} error={errors[`offers.${i}.description`]} maxLength={240} />
              <TextField label={`Card ${i + 1}: link`} name={`offer-url-${r.key}`} value={r.offer.url} onChange={(e) => set(r.key, 'url', e.target.value)} error={errors[`offers.${i}.url`]} hint="https:// address of the file or of the payment page." maxLength={500} />
              <div className="sm:col-span-2">
                <Button
                  variant="danger"
                  aria-label={`Remove card ${i + 1}`}
                  onClick={() => {
                    setSaved(false);
                    setErrors({});
                    setRows((all) => all.filter((x) => x.key !== r.key));
                  }}
                >
                  Remove
                </Button>
              </div>
            </fieldset>
          ))}
          <div className="flex flex-wrap items-center gap-3">
            <Button disabled={rows.length >= OFFERS_MAX} onClick={() => {
                const key = nextKey.current++;
                setRows((all) => [...all, { key, offer: EMPTY }]);
              }}>
              Add a card
            </Button>
            <Button type="submit" variant="primary" busy={busy}>
              Save cards
            </Button>
            {saved && <output className="text-sm text-muted">Saved.</output>}
          </div>
          {error && <Notice tone="danger">{error}</Notice>}
        </form>
      )}
    </section>
  );
}
