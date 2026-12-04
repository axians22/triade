import { z } from 'zod';

/** Refresh tokens with sensitive scopes last 7 days while the Google OAuth app is in Testing mode (ADR 0007). */
export const CHANNEL_TOKEN_DAYS = 7;
/** The panel warns this many days before the expiry. */
export const EXPIRING_WITHIN_DAYS = 2;
const DAY_MS = 86_400_000;

/** The only scopes asked for: upload, and read the channel's own data. */
export const YOUTUBE_SCOPES = ['https://www.googleapis.com/auth/youtube.upload', 'https://www.googleapis.com/auth/youtube.readonly'] as const;

export const TOKEN_STATES = ['connected', 'expiring', 'expired', 'error'] as const;
export type ChannelTokenState = (typeof TOKEN_STATES)[number];

/**
 * A short BCP-47 tag: language (2-3 letters), optional script (4 letters) and region (2 letters or 3 digits).
 * Normalized to the usual case: "pt-br" becomes "pt-BR", "zh-hant" becomes "zh-Hant".
 */
export const languageSchema = z
  .string()
  .trim()
  .regex(/^[A-Za-z]{2,3}(?:-[A-Za-z]{4})?(?:-(?:[A-Za-z]{2}|\d{3}))?$/, 'must be a language tag such as en, pt or pt-BR')
  .transform((tag) =>
    tag
      .split('-')
      .map((part, i) => {
        if (i === 0) return part.toLowerCase();
        if (part.length === 4) return part[0]!.toUpperCase() + part.slice(1).toLowerCase();
        return part.toUpperCase();
      })
      .join('-'),
  );

export function channelExpiresAt(connectedAt: Date): Date {
  return new Date(connectedAt.getTime() + CHANNEL_TOKEN_DAYS * DAY_MS);
}

/**
 * The token state shown in the panel. "error" and "expired" come from Google refusing the token and stay
 * until the admin reconnects; otherwise it follows the 7-day expiry: "expiring" within the last 2 days.
 */
export function computeTokenState(channel: { expiresAt: Date; tokenState: ChannelTokenState }, now: Date): ChannelTokenState {
  const left = channel.expiresAt.getTime() - now.getTime();
  if (left <= 0 || channel.tokenState === 'expired') return 'expired';
  if (channel.tokenState === 'error') return 'error';
  return left <= EXPIRING_WITHIN_DAYS * DAY_MS ? 'expiring' : 'connected';
}

/** A name an admin gives to a channel or to its page: one line of plain text. */
export const channelNameSchema = z.string().trim().min(1).max(100).regex(/^[^<>\p{Cc}\p{Zl}\p{Zp}]+$/u, 'must be one line of plain text');

/** The channel's name in the panel: the one an admin gave, else its YouTube title. */
export function channelName(c: { displayName: string | null; title: string }): string {
  return c.displayName ?? c.title;
}

/** The name of the channel's public page, also on what it sells. */
export function pageName(c: { pageName: string | null; title: string }): string {
  return c.pageName ?? c.title;
}
