import type { BlogChannel } from '../../lib/types.ts';
import { safePaymentUrl } from './SalesPage.tsx';
import { salesText } from './sales-text.ts';
import './sales.css';

/** The buyer's legal minimum to give up an online purchase (CDC art. 49). */
const WITHDRAWAL_DAYS = 7;

/** The cards of a channel page besides its product (ADR 0025). Paid ones come with who sells and the right to give up. */
export function Offers({ channel }: { channel: BlogChannel }) {
  const t = salesText(channel.language);
  const { items, seller, withdrawalDays } = channel.offers;
  return (
    <div className="offers">
      <h2>{t('more')}</h2>
      <ul>
        {items.map((o, i) => {
          const url = safePaymentUrl(o.url);
          return (
            <li key={`${i}-${o.title}`}>
              <h3>{o.title}</h3>
              <p>{o.description}</p>
              <p className="offers-price">{o.price || t('free')}</p>
              {url && (
                <a href={url} target="_blank" rel="noreferrer noopener" aria-label={`${o.price ? t('buy') : t('get')}: ${o.title}`}>
                  {o.price ? t('buy') : t('get')}
                </a>
              )}
            </li>
          );
        })}
      </ul>
      {seller && (
        <p className="offers-seller">
          {t('withdrawalText', { days: withdrawalDays ?? WITHDRAWAL_DAYS, email: seller.email })} {t('soldBy', { name: seller.name })} · {seller.taxId} · {seller.address} · {seller.email}
        </p>
      )}
    </div>
  );
}
