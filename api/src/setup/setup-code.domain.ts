import { createHash, randomInt, timingSafeEqual } from 'node:crypto';

/** Crockford-like alphabet: no 0/O, 1/I/L, so the code survives being read from a log and typed by hand. */
export const SETUP_CODE_ALPHABET = '23456789ABCDEFGHJKMNPQRSTUVWXYZ';
const GROUPS = 4;
const GROUP_LENGTH = 4;

/** A random one-time code like "7KQM-2XHD-RT9C-WP4N" (16 characters, about 79 bits). */
export function generateSetupCode(): string {
  const groups: string[] = [];
  for (let g = 0; g < GROUPS; g++) {
    let group = '';
    for (let i = 0; i < GROUP_LENGTH; i++) group += SETUP_CODE_ALPHABET[randomInt(SETUP_CODE_ALPHABET.length)];
    groups.push(group);
  }
  return groups.join('-');
}

/** Uppercase, without spaces or dashes: what is hashed. */
export function normalizeSetupCode(code: string): string {
  return code.toUpperCase().replace(/[\s-]+/g, '');
}

/** sha256 hex of the normalized code: the only form ever stored. */
export function hashSetupCode(code: string): string {
  return createHash('sha256').update(normalizeSetupCode(code)).digest('hex');
}

/** Constant-time comparison of a typed code with the stored hash. */
export function setupCodeMatches(typed: string, storedHash: string): boolean {
  const normalized = normalizeSetupCode(typed);
  if (normalized === '') return false;
  const a = Buffer.from(hashSetupCode(normalized), 'hex');
  const b = Buffer.from(storedHash, 'hex');
  return a.length === b.length && timingSafeEqual(a, b);
}
