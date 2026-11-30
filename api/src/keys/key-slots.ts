import { AI_PROVIDERS, type AiProviderId } from '../ai/provider-ids.js';

/** Stock footage for the video factory (MoneyPrinterTurbo); Pixabay is optional. */
export const STOCK_PROVIDERS = ['pexels', 'pixabay'] as const;
export type StockProviderId = (typeof STOCK_PROVIDERS)[number];

/**
 * Every third-party key the admin enters in Settings. None of them lives in the environment: only the Google
 * sign-in credentials, SESSION_SECRET and TOKEN_ENCRYPTION_KEY do.
 */
export const KEY_SLOTS = [...AI_PROVIDERS, ...STOCK_PROVIDERS] as const;
export type KeySlot = AiProviderId | StockProviderId;

export function isAiSlot(slot: KeySlot): slot is AiProviderId {
  return (AI_PROVIDERS as readonly string[]).includes(slot);
}

/** A Cloudflare account id: 32 hex characters. It goes into the request URL, so nothing else is accepted. */
const CLOUDFLARE_ACCOUNT_ID = /^[0-9a-f]{32}$/i;

/** Splits a Cloudflare key, "<account id>:<API token>". Null when it is not in that form. */
export function parseCloudflareKey(key: string): { accountId: string; token: string } | null {
  const at = key.indexOf(':');
  if (at < 0) return null;
  const accountId = key.slice(0, at).trim();
  const token = key.slice(at + 1).trim();
  return CLOUDFLARE_ACCOUNT_ID.test(accountId) && /^\S{8,}$/.test(token) ? { accountId: accountId.toLowerCase(), token } : null;
}
