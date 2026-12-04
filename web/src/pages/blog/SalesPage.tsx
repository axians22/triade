import { type ReactNode, useEffect, useState } from 'react';
import { Link } from 'react-router';
import type { BlogChannel, PublicProduct } from '../../lib/types.ts';
import { blogText } from './blog-text.ts';
import { salesText } from './sales-text.ts';
import './sales.css';

const SCALES = [0.9, 1, 1.1, 1.2, 1.3] as const;
/** The root text size the page is drawn for (17px when the reader's own setting is 16px). */
const BASE_PERCENT = 106.25;

/** Only an https address becomes a link, whatever the API sent. */
export function safePaymentUrl(url: string): string | null {
  try {
    // "https:host" parses as a URL, but in a link the browser reads it as a path of this page.
    return /^https:\/\/[^/\\]/i.test(url) && new URL(url).protocol === 'https:' ? url : null;
  } catch {
    return null;
  }
}

const paragraphs = (text: string) => text.split(/\n{2,}/).map((p) => p.trim()).filter(Boolean);

/** The reader's letter size: every size on the page follows the root, so the root is what changes while it is open. */
function useLetterSize(): { index: number; change: (by: number) => void } {
  const [index, setIndex] = useState(1);
  useEffect(() => {
    const root = document.documentElement;
    const before = root.style.fontSize;
    root.style.fontSize = `${BASE_PERCENT * SCALES[index]!}%`;
    return () => {
      root.style.fontSize = before;
    };
  }, [index]);
  return { index, change: (by) => setIndex((i) => Math.min(SCALES.length - 1, Math.max(0, i + by))) };
}

/**
 * The public page of a channel that sells a product (ADR 0021): what it is, who it is for, what is inside, an
 * excerpt, the price, the right to give up and who sells. Tríade takes no payment: Buy opens the seller's link.
 * There is no countdown, crossed-out price, testimonial or pop-up, by design.
 */
export function SalesPage({ channel, product, offers, videos }: { channel: BlogChannel; product: PublicProduct; offers: ReactNode; videos: ReactNode }) {
  const t = salesText(channel.language);
  const size = useLetterSize();
  const pay = safePaymentUrl(product.paymentUrl);
  const days = product.withdrawalDays;
  // "8 ideias" -> the 8 of the cover and of the first fact, and what it counts.
  const number = /\d+/.exec(product.kicker)?.[0];
  const counted = number ? product.kicker.replace(number, '').trim() : '';
  const pagesWord = product.pages === 1 ? t('page') : t('pages');
  const { seller } = product;

  return (
    <div lang={channel.language} className="sp">
      <div className="sp-top">
        <div className="sp-wrap">
          <span className="sp-brand">{channel.title}</span>
          <div className="sp-sizer">
            <span>{t('size')}</span>
            <button type="button" onClick={() => size.change(-1)} disabled={size.index === 0} aria-label={t('smaller')}>
              A−
            </button>
            <button type="button" onClick={() => size.change(1)} disabled={size.index === SCALES.length - 1} aria-label={t('larger')}>
              A+
            </button>
          </div>
        </div>
      </div>

      <main>
        <section className="sp-hero">
          <div className="sp-wrap">
            <p className="sp-eyebrow">{product.kicker}</p>
            <h1>{product.headline}</h1>
            <p className="sp-rule">{product.format}</p>
            <p className="sp-lead">{product.subtitle}</p>
            <div className="sp-stage">
              {/* Drawn from the title: everything on it is already said on the page. */}
              <div className="sp-book" aria-hidden="true">
                <span className="k">{product.kicker}</span>
                <span className="t">{product.title}</span>
                <span className="bar" />
                {number && <span className="n">{number}</span>}
                <span className="f" style={number ? undefined : { marginTop: 'auto' }}>
                  {channel.title}
                </span>
              </div>
            </div>
            <a className="sp-btn" href="#sp-offer">
              {t('buyFor', { price: product.price })}
            </a>
            <p className="sp-under">{t('under', { days })}</p>
            <div className="sp-facts">
              {number && counted && (
                <div>
                  <b>{number}</b>
                  <span>{counted}</span>
                </div>
              )}
              {product.pages !== null && (
                <div>
                  <b>{product.pages}</b>
                  <span>{pagesWord}</span>
                </div>
              )}
              <div>
                <b>{product.price}</b>
                <span>{t('price')}</span>
              </div>
              <div>
                <b>{t('days', { days })}</b>
                <span>{t('toWithdraw')}</span>
              </div>
            </div>
          </div>
        </section>

        {(product.fitYes.length > 0 || product.fitNo.length > 0) && (
          <section aria-labelledby="sp-fit">
            <div className="sp-wrap sp-center">
              <p className="sp-eyebrow">{t('before')}</p>
              <h2 id="sp-fit">{t('fit')}</h2>
              <div className="sp-fit">
                {product.fitYes.length > 0 && (
                  <div className="sp-card sp-yes">
                    <h3>{t('fitYes')}</h3>
                    <ul>
                      {product.fitYes.map((line, i) => (
                        <li key={`${i}-${line}`}>{line}</li>
                      ))}
                    </ul>
                  </div>
                )}
                {product.fitNo.length > 0 && (
                  <div className="sp-card sp-no">
                    <h3>{t('fitNo')}</h3>
                    <ul>
                      {product.fitNo.map((line, i) => (
                        <li key={`${i}-${line}`}>{line}</li>
                      ))}
                    </ul>
                  </div>
                )}
              </div>
            </div>
          </section>
        )}

        <section aria-labelledby="sp-inside">
          <div className="sp-wrap sp-center">
            <p className="sp-eyebrow">{t('inside')}</p>
            <h2 id="sp-inside">{product.kicker}</h2>
            <ol className="sp-ideas">
              {product.chapters.map((c, i) => (
                <li key={`${i}-${c.title}`}>
                  <div>
                    <h3>{c.title}</h3>
                    <p>{c.summary}</p>
                  </div>
                </li>
              ))}
            </ol>
          </div>
        </section>

        {product.sample && (
          <section aria-labelledby="sp-sample">
            <div className="sp-narrow sp-center">
              <p className="sp-eyebrow">{t('sampleEyebrow')}</p>
              <h2 id="sp-sample">{t('sample')}</h2>
              <div className="sp-sample">
                <h3>{product.sample.title}</h3>
                {paragraphs(product.sample.text).map((p, i) => (
                  // The paragraphs of one fixed text: their order never changes.
                  // oxlint-disable-next-line react/no-array-index-key
                  <p key={i}>{p}</p>
                ))}
              </div>
            </div>
          </section>
        )}

        {product.plan.length > 0 && (
          <section aria-labelledby="sp-plan">
            <div className="sp-wrap sp-center">
              <p className="sp-eyebrow">{t('planEyebrow')}</p>
              <h2 id="sp-plan">{t('plan')}</h2>
              <div className="sp-steps">
                {product.plan.map((s, i) => (
                  <div className="sp-card" key={`${i}-${s.title}`}>
                    <b>{s.label}</b>
                    <h3>{s.title}</h3>
                    <p>{s.text}</p>
                  </div>
                ))}
              </div>
            </div>
          </section>
        )}

        {product.gifts.length > 0 && (
          <section aria-labelledby="sp-gifts">
            <div className="sp-wrap sp-center">
              <p className="sp-eyebrow">{t('giftsEyebrow')}</p>
              <h2 id="sp-gifts">{t('gifts')}</h2>
              <div className="sp-two">
                {product.gifts.map((g, i) => (
                  <div className="sp-card" key={`${i}-${g.title}`}>
                    <span className="sp-free">{t('included')}</span>
                    <h3>{g.title}</h3>
                    <p>{g.description}</p>
                  </div>
                ))}
              </div>
            </div>
          </section>
        )}

        {channel.items.length > 0 && (
          <section aria-labelledby="sp-videos">
            <div className="sp-wrap sp-center">
              <p className="sp-eyebrow">{t('by')}</p>
              <h2 id="sp-videos">{t('fromChannel', { title: channel.title })}</h2>
              {channel.identity && <p className="sp-lead">{channel.identity.tagline}</p>}
              <div className="sp-videos">{videos}</div>
            </div>
          </section>
        )}

        <section className="sp-offer" id="sp-offer" aria-labelledby="sp-offer-title">
          <div className="sp-wrap sp-center">
            <p className="sp-eyebrow">{t('offerEyebrow')}</p>
            <h2 id="sp-offer-title">{t('offer')}</h2>
            <div className="sp-box">
              <ul>
                <li>
                  <strong>{product.title}</strong>: {product.format}
                  {product.pages !== null && `, ${product.pages} ${pagesWord}`}
                </li>
                {product.gifts.map((g, i) => (
                  <li key={`${i}-${g.title}`}>{g.title}</li>
                ))}
              </ul>
              <div className="sp-price">
                <div className="v">{product.price}</div>
                {pay && (
                  <a className="sp-btn" href={pay} target="_blank" rel="noopener noreferrer nofollow">
                    {t('buy')}
                  </a>
                )}
                <p className="sp-under">{t('buyNote')}</p>
              </div>
            </div>
          </div>
        </section>

        <section aria-labelledby="sp-withdrawal">
          <div className="sp-narrow sp-guar">
            <div className="sp-seal" aria-hidden="true">
              {days}
            </div>
            <div>
              <h2 id="sp-withdrawal">{t('withdrawal', { days })}</h2>
              <p>{t('withdrawalText', { days, email: seller.email })}</p>
            </div>
          </div>
        </section>

        {offers && (
          <section>
            <div className="sp-wrap">{offers}</div>
          </section>
        )}

        {product.faq.length > 0 && (
          <section aria-labelledby="sp-faq">
            <div className="sp-narrow sp-center">
              <p className="sp-eyebrow">{t('faqEyebrow')}</p>
              <h2 id="sp-faq" style={{ marginBottom: '1.6rem' }}>
                {t('faq')}
              </h2>
              {product.faq.map((f, i) => (
                <details key={`${i}-${f.question}`}>
                  <summary>{f.question}</summary>
                  <p>{f.answer}</p>
                </details>
              ))}
            </div>
          </section>
        )}

        <section className="sp-center" aria-labelledby="sp-closing">
          <div className="sp-narrow">
            <p className="sp-eyebrow">{t('closingEyebrow')}</p>
            <h2 id="sp-closing">{product.closing || product.headline}</h2>
            <p style={{ marginTop: '1.6rem' }}>
              <a className="sp-btn" href="#sp-offer">
                {t('buyFor', { price: product.price })}
              </a>
            </p>
          </div>
        </section>
      </main>

      <footer className="sp-foot">
        <div className="sp-wrap">
          {product.legalNotice && <p>{product.legalNotice}</p>}
          <p>
            {t('soldBy', { name: seller.name })} · {seller.taxId} · {seller.address} · {seller.email}
          </p>
          <p>
            <Link to="/blog" className="underline">
              {blogText(channel.language).back}
            </Link>
          </p>
        </div>
      </footer>

      <div className="sp-stick">
        <div>
          <b>{product.price}</b>
        </div>
        <a className="sp-btn" href="#sp-offer">
          {t('stickyBuy')}
        </a>
      </div>
    </div>
  );
}
