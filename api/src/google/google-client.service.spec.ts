import { describe, expect, it } from 'vitest';
import { GoogleClientService, googleClientSchema } from './google-client.service.js';

type Row = {
  id: number;
  clientId: string;
  secretCiphertext: Uint8Array;
  secretIv: Uint8Array;
  secretAuthTag: Uint8Array;
  keyVersion: number;
  secretLast4: string;
};

/** An in-memory stand-in for prisma.googleClient that counts reads. */
function fakePrisma() {
  let row: Row | null = null;
  const reads = { count: 0 };
  const googleClient = {
    findUnique: async ({ select }: { select?: Record<string, boolean> }) => {
      reads.count++;
      if (!row) return null;
      return select ? Object.fromEntries(Object.keys(select).map((k) => [k, row![k as keyof Row]])) : { ...row };
    },
    upsert: async ({ create, update }: { create: Row; update: Omit<Row, 'id'> }) => {
      row = row ? { ...row, ...update } : { ...create };
      return row;
    },
    deleteMany: async () => {
      row = null;
      return { count: 1 };
    },
  };
  return { prisma: { googleClient }, reads, raw: () => row };
}

const config = (key = Buffer.alloc(32, 7)) => ({ encryptionKey: key, publicUrl: 'http://127.0.0.1:8180', appOrigins: ['http://127.0.0.1:8180'] });
const SECRET = 'GOCSPX-super-secret-value-1234';
const input = { clientId: '123-abc.apps.googleusercontent.com', clientSecret: SECRET };

describe('GoogleClientService', () => {
  it('stores the secret encrypted and shows only its last 4 characters', async () => {
    const { prisma, raw } = fakePrisma();
    const svc = new GoogleClientService(prisma as never, config() as never);
    const status = await svc.set(input);
    expect(status).toEqual({
      configured: true,
      clientId: input.clientId,
      secretMasked: '••••1234',
      javascriptOrigins: ['http://127.0.0.1:8180'],
      redirectUri: 'http://127.0.0.1:8180/api/channels/oauth/callback',
    });
    expect(JSON.stringify(status)).not.toContain(SECRET);
    const row = raw()!;
    expect(row.secretLast4).toBe('1234');
    expect(Buffer.from(row.secretCiphertext).toString('utf8')).not.toContain('super-secret');
    expect(await svc.get()).toEqual({ clientId: input.clientId, clientSecret: SECRET });
  });

  it('is not configured before anything is saved', async () => {
    const svc = new GoogleClientService(fakePrisma().prisma as never, config() as never);
    expect(await svc.get()).toBeNull();
    expect(await svc.clientId()).toBeNull();
    expect(await svc.status()).toMatchObject({ configured: false, clientId: null, secretMasked: null });
  });

  it('caches the client and drops the cache on every write', async () => {
    const { prisma, reads } = fakePrisma();
    const svc = new GoogleClientService(prisma as never, config() as never);
    expect(await svc.clientId()).toBeNull();
    expect(await svc.clientId()).toBeNull();
    expect(reads.count).toBe(1);
    await svc.set(input);
    expect(await svc.clientId()).toBe(input.clientId);
    const after = reads.count;
    await svc.clientId();
    expect(reads.count).toBe(after);
    await svc.set({ ...input, clientId: 'other.apps.googleusercontent.com' });
    expect(await svc.clientId()).toBe('other.apps.googleusercontent.com');
    await svc.remove();
    expect(await svc.get()).toBeNull();
  });

  it('a secret encrypted with another key is unreadable: not configured, flagged, never thrown', async () => {
    const { prisma } = fakePrisma();
    await new GoogleClientService(prisma as never, config(Buffer.alloc(32, 1)) as never).set(input);
    const svc = new GoogleClientService(prisma as never, config(Buffer.alloc(32, 2)) as never);
    expect(await svc.get()).toBeNull();
    expect(await svc.status()).toMatchObject({ configured: false, unreadable: true, clientId: input.clientId, secretMasked: '••••1234' });
  });

  it('validates the input: trims, refuses spaces, short values and unknown keys', () => {
    expect(googleClientSchema.parse({ clientId: ` ${input.clientId} `, clientSecret: ` ${SECRET} ` })).toEqual(input);
    expect(googleClientSchema.safeParse({ ...input, clientSecret: 'has space inside' }).success).toBe(false);
    expect(googleClientSchema.safeParse({ ...input, clientId: 'x' }).success).toBe(false);
    expect(googleClientSchema.safeParse({ ...input, clientId: 'bad id/with slash' }).success).toBe(false);
    expect(googleClientSchema.safeParse({ ...input, extra: 1 }).success).toBe(false);
  });
});
