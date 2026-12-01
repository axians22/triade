import { Logger } from '@nestjs/common';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { PrismaService } from '../prisma/prisma.service.js';
import { SetupService } from './setup.service.js';

describe('SetupService at boot', () => {
  afterEach(() => {
    vi.restoreAllMocks();
    Logger.overrideLogger(['log', 'error', 'warn', 'debug', 'verbose', 'fatal']);
  });

  it('prints the setup code even when LOG_LEVEL hides info lines', async () => {
    Logger.overrideLogger(['fatal', 'error', 'warn']);
    const written: string[] = [];
    vi.spyOn(process.stdout, 'write').mockImplementation((chunk: string | Uint8Array) => {
      written.push(String(chunk));
      return true;
    });
    const service = new SetupService({} as PrismaService, { localMode: false } as never);
    vi.spyOn(service, 'issueIfNoAdmin').mockResolvedValue('ABCD-EFGH-JKLM');
    await service.onApplicationBootstrap();
    expect(written.join('')).toContain('First-admin setup code: ABCD-EFGH-JKLM');
  });

  it('local mode: no setup code is generated nor printed', async () => {
    const written: string[] = [];
    vi.spyOn(process.stdout, 'write').mockImplementation((chunk: string | Uint8Array) => {
      written.push(String(chunk));
      return true;
    });
    const service = new SetupService({} as PrismaService, { localMode: true } as never);
    const issue = vi.spyOn(service, 'issueIfNoAdmin').mockResolvedValue('ABCD-EFGH-JKLM');
    await service.onApplicationBootstrap();
    expect(issue).not.toHaveBeenCalled();
    expect(written.join('')).not.toContain('setup code');
  });
});
