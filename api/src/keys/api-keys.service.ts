import { Injectable, Logger } from '@nestjs/common';
import { DecryptionError, decryptSecret, encryptSecret, last4, maskSecret } from '../common/crypto/aes-gcm.js';
import { AppConfig } from '../config/app-config.service.js';
import { PrismaService } from '../prisma/prisma.service.js';
import { isAiSlot, KEY_SLOTS, type KeySlot } from './key-slots.js';

export interface KeyStatus {
  slot: KeySlot;
  kind: 'ai' | 'stock';
  configured: boolean;
  /** "••••1234", or null when there is no key. The key itself never leaves the server. */
  masked: string | null;
  /** A stored key exists but cannot be decrypted (TOKEN_ENCRYPTION_KEY changed): enter it again. */
  unreadable?: boolean;
}

/** The associated data binding a ciphertext to its slot: a row copied to another slot fails to decrypt. */
const aadOf = (slot: KeySlot) => `api-key:${slot}`;

/** Third-party API keys, encrypted at rest (AES-256-GCM) and entered only in the admin page. Never logged. */
@Injectable()
export class ApiKeysService {
  private readonly logger = new Logger(ApiKeysService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly config: AppConfig,
  ) {}

  /** The plain key for a slot, or null when there is none (or it cannot be decrypted). */
  async resolve(slot: KeySlot): Promise<string | null> {
    const row = await this.prisma.apiKey.findUnique({ where: { slot } });
    if (!row) return null;
    try {
      return decryptSecret(
        { ciphertext: Buffer.from(row.ciphertext), iv: Buffer.from(row.iv), authTag: Buffer.from(row.authTag) },
        this.config.encryptionKey,
        aadOf(slot),
      );
    } catch (err) {
      if (!(err instanceof DecryptionError)) throw err;
      this.logger.warn(`Stored ${slot} key is unreadable (TOKEN_ENCRYPTION_KEY changed?); enter it again in Settings`);
      return null;
    }
  }

  async set(slot: KeySlot, key: string): Promise<KeyStatus> {
    const trimmed = key.trim();
    const enc = encryptSecret(trimmed, this.config.encryptionKey, aadOf(slot));
    const data = {
      ciphertext: new Uint8Array(enc.ciphertext),
      iv: new Uint8Array(enc.iv),
      authTag: new Uint8Array(enc.authTag),
      keyVersion: enc.keyVersion,
      last4: last4(trimmed),
    };
    await this.prisma.apiKey.upsert({ where: { slot }, create: { slot, ...data }, update: data });
    this.logger.log(`The ${slot} key was saved`);
    return { slot, kind: kindOf(slot), configured: true, masked: maskSecret(trimmed) };
  }

  async remove(slot: KeySlot): Promise<void> {
    await this.prisma.apiKey.deleteMany({ where: { slot } });
  }

  async status(): Promise<KeyStatus[]> {
    const rows = await this.prisma.apiKey.findMany({ select: { slot: true, last4: true } });
    return Promise.all(
      KEY_SLOTS.map(async (slot) => {
        const row = rows.find((r) => r.slot === slot);
        if (!row) return { slot, kind: kindOf(slot), configured: false, masked: null };
        const readable = (await this.resolve(slot)) !== null;
        return { slot, kind: kindOf(slot), configured: readable, masked: maskSecret(row.last4), ...(readable ? {} : { unreadable: true }) };
      }),
    );
  }
}

function kindOf(slot: KeySlot): 'ai' | 'stock' {
  return isAiSlot(slot) ? 'ai' : 'stock';
}
