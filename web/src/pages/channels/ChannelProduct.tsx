import { type FormEvent, useState } from 'react';
import { Badge, Button, Notice, TextArea, TextField } from '../../components/ui.tsx';
import { api, errorMessage, fieldErrors } from '../../lib/api.ts';
import type { Channel, ChannelProduct as Product, ProductDraft, ProductInput, ProductRequirement } from '../../lib/types.ts';
import { ChannelEbook } from './ChannelEbook.tsx';

/** "a | b" on each line -> rows of trimmed parts; empty lines are skipped and missing parts are empty. */
export function splitRows(text: string, parts: number): string[][] {
  return text
    .split('\n')
    .map((line) => line.trim())
    .filter(Boolean)
    .map((line) => {
      const cells = line.split('|').map((c) => c.trim());
      // A "|" inside the last part belongs to it.
      const row = [...cells.slice(0, parts - 1), cells.slice(parts - 1).join(' | ')];
      return Array.from({ length: parts }, (_, i) => row[i] ?? '');
    });
}

export const joinRows = (rows: string[][]) => rows.map((r) => r.join(' | ')).join('\n');
const lines = (text: string) => splitRows(text, 1).map((r) => r[0]!);
/** A whole number, or the text as typed so that the API refuses it and the field shows why. */
const whole = (text: string) => (/^\d+$/.test(text.trim()) ? Number(text.trim()) : text.trim()) as number;

const MISSING: Record<ProductRequirement, string> = {
  paymentUrl: 'the payment link',
  'seller.name': 'the seller name',
  'seller.taxId': 'the seller CPF or CNPJ',
  'seller.address': 'the seller address',
  'seller.email': 'the contact e-mail',
  ebook: 'your approval of the e-book',
};

interface Draft {
  title: string;
  kicker: string;
  headline: string;
  subtitle: string;
  format: string;
  pages: string;
  price: string;
  withdrawalDays: string;
  paymentUrl: string;
  fitYes: string;
  fitNo: string;
  chapters: string;
  sampleTitle: string;
  sampleText: string;
  plan: string;
  gifts: string;
  faq: string;
  closing: string;
  legalNotice: string;
  sellerName: string;
  sellerTaxId: string;
  sellerAddress: string;
  sellerEmail: string;
}

const EMPTY: Draft = {
  title: '', kicker: '', headline: '', subtitle: '', format: '', pages: '', price: '', withdrawalDays: '7', paymentUrl: '', fitYes: '', fitNo: '', chapters: '',
  sampleTitle: '', sampleText: '', plan: '', gifts: '', faq: '', closing: '', legalNotice: '', sellerName: '', sellerTaxId: '', sellerAddress: '', sellerEmail: '',
};

function toDraft(p: ProductInput): Draft {
  return {
    title: p.title, kicker: p.kicker, headline: p.headline, subtitle: p.subtitle, format: p.format, pages: p.pages === null ? '' : String(p.pages), price: p.price,
    withdrawalDays: String(p.withdrawalDays), paymentUrl: p.paymentUrl ?? '', fitYes: p.fitYes.join('\n'), fitNo: p.fitNo.join('\n'),
    chapters: joinRows(p.chapters.map((c) => [c.title, c.summary])), sampleTitle: p.sample?.title ?? '', sampleText: p.sample?.text ?? '',
    plan: joinRows(p.plan.map((s) => [s.label, s.title, s.text])), gifts: joinRows(p.gifts.map((g) => [g.title, g.description])),
    faq: joinRows(p.faq.map((f) => [f.question, f.answer])), closing: p.closing, legalNotice: p.legalNotice,
    sellerName: p.seller.name, sellerTaxId: p.seller.taxId, sellerAddress: p.seller.address, sellerEmail: p.seller.email,
  };
}

/** The body of PUT /channels/:id/product from what was typed. */
export function toInput(d: Draft): ProductInput {
  const sampleTitle = d.sampleTitle.trim();
  const sampleText = d.sampleText.trim();
  return {
    title: d.title.trim(),
    kicker: d.kicker.trim(),
    headline: d.headline.trim(),
    subtitle: d.subtitle.trim(),
    format: d.format.trim(),
    pages: d.pages.trim() === '' ? null : whole(d.pages),
    price: d.price.trim(),
    withdrawalDays: whole(d.withdrawalDays),
    paymentUrl: d.paymentUrl.trim() || null,
    fitYes: lines(d.fitYes),
    fitNo: lines(d.fitNo),
    chapters: splitRows(d.chapters, 2).map(([title = '', summary = '']) => ({ title, summary })),
    sample: sampleTitle || sampleText ? { title: sampleTitle, text: sampleText } : null,
    plan: splitRows(d.plan, 3).map(([label = '', title = '', text = '']) => ({ label, title, text })),
    gifts: splitRows(d.gifts, 2).map(([title = '', description = '']) => ({ title, description })),
    faq: splitRows(d.faq, 2).map(([question = '', answer = '']) => ({ question, answer })),
    closing: d.closing.trim(),
    legalNotice: d.legalNotice.trim(),
    seller: { name: d.sellerName.trim(), taxId: d.sellerTaxId.trim(), address: d.sellerAddress.trim(), email: d.sellerEmail.trim() },
  };
}

/** The API names a field by its path (chapters.0.title, seller.email): the first error under a field shows on it. */
function errorUnder(errors: Record<string, string>, path: string): string | undefined {
  const key = Object.keys(errors).find((k) => k === path || k.startsWith(`${path}.`));
  return key === undefined ? undefined : errors[key];
}

const BLANK: ProductInput = { title: '', kicker: '', headline: '', subtitle: '', format: '', pages: null, price: '', withdrawalDays: 7, paymentUrl: null, fitYes: [], fitNo: [], chapters: [], sample: null, plan: [], gifts: [], faq: [], closing: '', legalNotice: '', seller: { name: '', taxId: '', address: '', email: '' } };

/** What the form opens with: the saved product, with what the e-book says about itself on top when asked. */
export function startDraft(product: ProductInput | null, fromEbook: ProductDraft | null): Draft {
  if (!product && !fromEbook) return EMPTY;
  return toDraft({ ...(product ?? BLANK), ...fromEbook });
}

function ProductForm({ channel, product, fromEbook, onSaved, onCancel }: { channel: Channel; product: Product | null; fromEbook: ProductDraft | null; onSaved: () => void; onCancel: () => void }) {
  const [draft, setDraft] = useState<Draft>(() => startDraft(product, fromEbook));
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const field = (key: keyof Draft, path: string = key) => ({
    name: `${key}-${channel.id}`,
    value: draft[key],
    onChange: (e: { target: { value: string } }) => setDraft((d) => ({ ...d, [key]: e.target.value })),
    error: errorUnder(errors, path),
  });

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setError(null);
    setErrors({});
    try {
      await api('PUT', `/channels/${channel.id}/product`, toInput(draft));
      onSaved();
    } catch (err) {
      setErrors(fieldErrors(err));
      setError(errorMessage(err));
      setBusy(false);
    }
  };

  return (
    <form onSubmit={submit} noValidate className="flex flex-col gap-3">
      {fromEbook && (
        <Notice tone="info">
          Filled from the e-book: every text about the product (title, headline, lists, chapters, pages, sample, gifts, questions and notice) is now the book’s. Price, days, payment link and seller were kept. Add the questions about payment and delivery again, then save.
        </Notice>
      )}
      <div className="grid gap-3 sm:grid-cols-2">
        <TextField label="Title" {...field('title')} maxLength={80} hint="The name of the product, on its cover." />
        <TextField label="Number and unit" {...field('kicker')} maxLength={40} hint="Such as “8 ideias” or “30 hábitos”." />
      </div>
      <TextField label="Headline" {...field('headline')} maxLength={120} hint="The large title of the page. Say what the product is about, not what the buyer will earn." />
      <TextField label="Subtitle" {...field('subtitle')} maxLength={300} />
      <div className="grid gap-3 sm:grid-cols-4">
        <TextField label="Format" {...field('format')} maxLength={60} hint="Such as “Guia prático em PDF”." />
        <TextField label="Pages" {...field('pages')} inputMode="numeric" maxLength={4} hint="Optional." />
        <TextField label="Price" {...field('price')} maxLength={20} hint="As the buyer reads it: R$ 24." />
        <TextField label="Days to give up" {...field('withdrawalDays')} inputMode="numeric" maxLength={2} hint="At least 7, counted from delivery." />
      </div>
      <TextField label="Payment link" {...field('paymentUrl')} type="url" maxLength={500} placeholder="https://" hint="The checkout address you already use. The Buy button opens it in another tab; Tríade takes no payment." />
      <div className="grid gap-3 sm:grid-cols-2">
        <TextArea label="It is for you if" {...field('fitYes')} rows={4} hint="One sentence per line, up to 6." />
        <TextArea label="It is not for you if" {...field('fitNo')} rows={4} hint="One sentence per line, up to 6." />
      </div>
      <TextArea label="Chapters" {...field('chapters')} rows={6} hint="One per line: title | one-sentence summary. Up to 12." />
      <TextField label="Sample: title" {...field('sampleTitle', 'sample.title')} maxLength={80} hint="Optional. An excerpt the visitor reads before paying." />
      <TextArea label="Sample: text" {...field('sampleText', 'sample.text')} rows={5} maxLength={2000} hint="Copy it word for word from the file you sell." />
      <TextArea label="How to use it" {...field('plan')} rows={4} hint="Optional. One per line: label | title | text. Such as “Semana 1 | Enxergar | Ideias 1 e 2.”" />
      <TextArea label="Gifts" {...field('gifts')} rows={3} hint="Optional. One per line: title | description. Only what the buyer really receives." />
      <TextArea label="Questions and answers" {...field('faq')} rows={5} hint="Optional. One per line: question | answer." />
      <TextField label="Closing line" {...field('closing')} maxLength={120} hint="Optional. The last title of the page." />
      <TextArea label="Legal notice in the footer" {...field('legalNotice')} rows={2} maxLength={600} hint="Optional. Such as “Conteúdo educativo. Não é recomendação de investimento.”" />
      <fieldset className="flex flex-col gap-3 rounded-md border border-line p-3">
        <legend className="px-1 text-sm font-semibold">Who sells</legend>
        <p className="text-sm text-muted">Shown in the footer. The product goes on the public page only when the four are filled.</p>
        <div className="grid gap-3 sm:grid-cols-2">
          <TextField label="Seller name" {...field('sellerName', 'seller.name')} maxLength={120} />
          <TextField label="CPF or CNPJ" {...field('sellerTaxId', 'seller.taxId')} maxLength={40} />
          <TextField label="Address" {...field('sellerAddress', 'seller.address')} maxLength={240} />
          <TextField label="Contact e-mail" {...field('sellerEmail', 'seller.email')} type="email" maxLength={200} hint="Refund requests go here." />
        </div>
      </fieldset>
      <div className="flex flex-wrap gap-2">
        <Button type="submit" variant="primary" busy={busy}>
          Save product
        </Button>
        <Button onClick={onCancel} disabled={busy}>
          Cancel
        </Button>
      </div>
      {error && <Notice tone="danger">{error}</Notice>}
    </form>
  );
}

/**
 * What the channel sells on its public page (ADR 0021): a digital product an admin describes. With a payment link and
 * an identified seller, /blog/<address> becomes its sales page. Admins edit; staff read.
 */
export function ChannelProduct({ channel, admin, onChanged }: { channel: Channel; admin: boolean; onChanged: () => void }) {
  const [editing, setEditing] = useState(false);
  const [fromEbook, setFromEbook] = useState<ProductDraft | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const { product, productMissing: missing } = channel;
  const close = () => {
    setEditing(false);
    setFromEbook(null);
  };
  const live = product !== null && missing.length === 0 && channel.publicSlug !== null;

  const remove = async () => {
    if (!product || !window.confirm(`Remove “${product.title}” from “${channel.title}”? The public page goes back to showing only the videos.`)) return;
    setBusy(true);
    setError(null);
    try {
      await api('DELETE', `/channels/${channel.id}/product`);
      onChanged();
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setBusy(false);
    }
  };

  return (
    <section aria-label={`Product of ${channel.title}`} className="flex flex-col gap-3 rounded-md border border-line p-3">
      <div className="flex flex-wrap items-center gap-2">
        <h4 className="text-sm font-semibold">Product for sale</h4>
        {product && <Badge tone={live ? 'ok' : 'warn'}>{live ? 'On the public page' : 'Not on the page yet'}</Badge>}
      </div>
      {editing ? (
        <ProductForm
          channel={channel}
          product={product}
          fromEbook={fromEbook}
          onCancel={close}
          onSaved={() => {
            close();
            onChanged();
          }}
        />
      ) : (
        <>
          <ChannelEbook
            channel={channel}
            admin={admin}
            onChanged={onChanged}
            onUse={(draft) => {
              setFromEbook(draft);
              setEditing(true);
            }}
          />
          {!product && <p className="text-sm text-muted">Nothing for sale: the public page shows only the videos. Describe a digital product (an e-book, a guide) and the page becomes its sales page.</p>}
          {product && (
            <p className="text-sm">
              <span className="font-medium">{product.title}</span> · {product.price} · {product.chapters.length} chapters
            </p>
          )}
          {product && missing.length > 0 && <Notice tone="warn">Still missing: {missing.map((m) => MISSING[m]).join(', ')}.</Notice>}
          {product && missing.length === 0 && !channel.publicSlug && <Notice tone="warn">Publish the public page of this channel for the product to show.</Notice>}
          {live && (
            <p className="text-sm">
              <a href={`/blog/${channel.publicSlug}`} target="_blank" rel="noreferrer" className="font-medium text-brand underline">
                Open the sales page
              </a>
            </p>
          )}
          {admin && (
            <div className="flex flex-wrap gap-2">
              <Button variant={product ? 'secondary' : 'primary'} onClick={() => setEditing(true)} disabled={busy}>
                {product ? 'Edit product' : 'Add a product'}
              </Button>
              {product && (
                <Button variant="danger" onClick={() => void remove()} busy={busy}>
                  Remove product
                </Button>
              )}
            </div>
          )}
        </>
      )}
      {error && <Notice tone="danger">{error}</Notice>}
    </section>
  );
}
