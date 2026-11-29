import { createCipheriv, createDecipheriv, randomBytes } from 'node:crypto';

const ALGORITHM = 'aes-256-gcm';
export const KEY_BYTES = 32;
export const IV_BYTES = 12;
export const AUTH_TAG_BYTES = 16;
/** Bump when TOKEN_ENCRYPTION_KEY handling changes; stored next to each ciphertext. */
export const CURRENT_KEY_VERSION = 1;

export interface EncryptedSecret {
  ciphertext: Buffer;
  iv: Buffer;
  authTag: Buffer;
  keyVersion: number;
}

export class DecryptionError extends Error {
  constructor() {
    super('Could not decrypt the secret (wrong key, wrong context or tampered data)');
    this.name = 'DecryptionError';
  }
}

function assertKey(key: Buffer): void {
  if (key.length !== KEY_BYTES) throw new Error(`Encryption key must be ${KEY_BYTES} bytes`);
}

/**
 * AES-256-GCM with a fresh random 12-byte IV per call. `aad` binds the ciphertext to its context
 * (e.g. "ai-key:gemini" or "channel:<id>"), so a ciphertext copied to another row fails to decrypt.
 */
export function encryptSecret(plaintext: string, key: Buffer, aad: string): EncryptedSecret {
  assertKey(key);
  const iv = randomBytes(IV_BYTES);
  const cipher = createCipheriv(ALGORITHM, key, iv, { authTagLength: AUTH_TAG_BYTES });
  cipher.setAAD(Buffer.from(aad, 'utf8'));
  const ciphertext = Buffer.concat([cipher.update(plaintext, 'utf8'), cipher.final()]);
  return { ciphertext, iv, authTag: cipher.getAuthTag(), keyVersion: CURRENT_KEY_VERSION };
}

export function decryptSecret(secret: Omit<EncryptedSecret, 'keyVersion'>, key: Buffer, aad: string): string {
  assertKey(key);
  if (secret.iv.length !== IV_BYTES || secret.authTag.length !== AUTH_TAG_BYTES) throw new DecryptionError();
  try {
    const decipher = createDecipheriv(ALGORITHM, key, secret.iv, { authTagLength: AUTH_TAG_BYTES });
    decipher.setAAD(Buffer.from(aad, 'utf8'));
    decipher.setAuthTag(secret.authTag);
    return Buffer.concat([decipher.update(secret.ciphertext), decipher.final()]).toString('utf8');
  } catch {
    throw new DecryptionError();
  }
}

/** The last 4 characters, the only part of a token that is ever shown. */
export function last4(secret: string): string {
  return secret.slice(-4);
}

/** How a stored secret is shown in the API: "••••" and the last 4 characters, never more. */
export function maskSecret(secret: string): string {
  return `••••${last4(secret)}`;
}
