import { describe, expect, it } from 'vitest';
import { LOCAL_ADMIN_EMAIL, LocalUserService } from './local-user.service.js';

type U = { id: string; email: string; name: string | null; role: string };

function fakePrisma() {
  const users = new Map<string, U>();
  let next = 1;
  return {
    users,
    prisma: {
      user: {
        findUnique: async ({ where }: { where: { id: string } }) => [...users.values()].find((u) => u.id === where.id) ?? null,
        upsert: async ({ where, create, update }: { where: { email: string }; create: Omit<U, 'id'>; update: Partial<U> }) => {
          const found = users.get(where.email);
          const user = found ? { ...found, ...update } : { id: `id-${next++}`, ...create };
          users.set(where.email, user);
          return user;
        },
      },
    },
  };
}

const config = (adminEmails: string[] = [], localMode = true) => ({ adminEmails, localMode });

describe('LocalUserService', () => {
  it('creates the local admin as local@triade.local when ADMIN_EMAILS is empty', async () => {
    const { prisma } = fakePrisma();
    const user = await new LocalUserService(prisma as never, config() as never).get();
    expect(user).toMatchObject({ email: LOCAL_ADMIN_EMAIL, name: 'Local admin', role: 'admin' });
  });

  it('uses the first ADMIN_EMAILS entry, so a later Google sign-in is the same account', async () => {
    const { prisma } = fakePrisma();
    const user = await new LocalUserService(prisma as never, config(['owner@example.com', 'ops@example.com']) as never).get();
    expect(user.email).toBe('owner@example.com');
  });

  it('returns the same row on every call and makes it admin again if its role was changed', async () => {
    const { prisma, users } = fakePrisma();
    const svc = new LocalUserService(prisma as never, config() as never);
    const first = await svc.get();
    expect((await svc.get()).id).toBe(first.id);
    users.set(LOCAL_ADMIN_EMAIL, { ...users.get(LOCAL_ADMIN_EMAIL)!, role: 'user' });
    expect(await svc.get()).toMatchObject({ id: first.id, role: 'admin' });
  });

  it('creates nothing at boot outside local mode', async () => {
    const { prisma, users } = fakePrisma();
    await new LocalUserService(prisma as never, config([], false) as never).onApplicationBootstrap();
    expect(users.size).toBe(0);
    await new LocalUserService(prisma as never, config([], true) as never).onApplicationBootstrap();
    expect(users.size).toBe(1);
  });
});
