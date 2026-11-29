import { describe, expect, it } from 'vitest';
import { generateSetupCode, hashSetupCode, normalizeSetupCode, SETUP_CODE_ALPHABET, setupCodeMatches } from './setup-code.domain.js';

describe('setup code', () => {
  it('is 4 groups of 4 characters from an alphabet without look-alikes', () => {
    const code = generateSetupCode();
    expect(code).toMatch(/^[A-Z0-9]{4}-[A-Z0-9]{4}-[A-Z0-9]{4}-[A-Z0-9]{4}$/);
    for (const ch of code.replaceAll('-', '')) expect(SETUP_CODE_ALPHABET).toContain(ch);
    expect(SETUP_CODE_ALPHABET).not.toMatch(/[01OIL]/);
  });

  it('is random', () => {
    const codes = new Set(Array.from({ length: 200 }, () => generateSetupCode()));
    expect(codes.size).toBe(200);
  });

  it('hashes to sha256 hex, never containing the code', () => {
    const code = generateSetupCode();
    const hash = hashSetupCode(code);
    expect(hash).toMatch(/^[0-9a-f]{64}$/);
    expect(hash).not.toContain(code.replaceAll('-', '').toLowerCase());
  });

  it('accepts the code typed in lowercase, with spaces or without dashes', () => {
    const code = 'ABCD-EFGH-JKMN-PQRS';
    const hash = hashSetupCode(code);
    expect(normalizeSetupCode(' abcd efgh-jkmn pqrs ')).toBe('ABCDEFGHJKMNPQRS');
    expect(setupCodeMatches('abcdefghjkmnpqrs', hash)).toBe(true);
    expect(setupCodeMatches('ABCD-EFGH-JKMN-PQRT', hash)).toBe(false);
    expect(setupCodeMatches('', hash)).toBe(false);
  });
});
