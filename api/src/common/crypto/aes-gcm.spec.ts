import { describe, expect, it } from 'vitest';
import { DecryptionError, decryptSecret, encryptSecret, last4, maskSecret } from './aes-gcm.js';

const KEY = Buffer.alloc(32, 9);
const TOKEN = '123456789:AAHdqTcvCH1vGWJxfSeofSAs0K5PALDsaw0';

describe('aes-gcm', () => {
  it('round-trips with a fresh IV each time, and the ciphertext does not contain the token', () => {
    const a = encryptSecret(TOKEN, KEY, 'ai-key:gemini');
    const b = encryptSecret(TOKEN, KEY, 'ai-key:gemini');
    expect(a.iv.equals(b.iv)).toBe(false);
    expect(a.ciphertext.toString('utf8')).not.toContain('AAHdq');
    expect(decryptSecret(a, KEY, 'ai-key:gemini')).toBe(TOKEN);
  });

  it('fails with another key, another context or tampered data', () => {
    const s = encryptSecret(TOKEN, KEY, 'ai-key:gemini');
    expect(() => decryptSecret(s, Buffer.alloc(32, 1), 'ai-key:gemini')).toThrow(DecryptionError);
    expect(() => decryptSecret(s, KEY, 'ai-key:groq')).toThrow(DecryptionError);
    const tampered = Buffer.from(s.ciphertext);
    tampered[0] = tampered[0]! ^ 1;
    expect(() => decryptSecret({ ...s, ciphertext: tampered }, KEY, 'ai-key:gemini')).toThrow(DecryptionError);
    expect(() => encryptSecret(TOKEN, Buffer.alloc(16), 'x')).toThrow(/32 bytes/);
  });

  it('shows only the last 4 characters', () => {
    expect(last4(TOKEN)).toBe('saw0');
    expect(maskSecret(TOKEN)).toBe('••••saw0');
  });
});
