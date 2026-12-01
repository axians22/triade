import { HttpStatus, Injectable, Logger, type OnApplicationBootstrap } from '@nestjs/common';
import { AppException, ErrorCode } from '../common/errors/error-codes.js';
import { AppConfig } from '../config/app-config.service.js';
import type { User } from '../generated/prisma/client.js';
import { PrismaService } from '../prisma/prisma.service.js';
import { generateSetupCode, hashSetupCode, setupCodeMatches } from './setup-code.domain.js';

/**
 * First admin (ADR 0006): while no admin exists, a one-time code is generated on boot. Only its hash is stored;
 * the plain code is printed once to stdout, whatever LOG_LEVEL says. A signed-in user who types it becomes admin and the code stops working.
 */
@Injectable()
export class SetupService implements OnApplicationBootstrap {
  private readonly logger = new Logger(SetupService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly config: AppConfig,
  ) {}

  async onApplicationBootstrap(): Promise<void> {
    // Local mode has a built-in admin and no sign-in: no setup code at all (ADR 0014).
    if (this.config.localMode) return;
    try {
      const code = await this.issueIfNoAdmin();
      if (code) {
        // One clear line, once: the only place the plain code ever appears. Written to stdout directly so that no
        // LOG_LEVEL (warn, error) can hide it; otherwise nobody could ever become admin.
        process.stdout.write(`First-admin setup code: ${code} (sign in with Google, then enter it on the setup page; it works once)\n`);
      }
    } catch (err) {
      this.logger.warn(`Could not check for an admin at boot (${err instanceof Error ? err.name : 'error'}); restart the API to get a setup code`);
    }
  }

  async adminExists(): Promise<boolean> {
    return (await this.prisma.user.count({ where: { role: 'admin' } })) > 0;
  }

  /**
   * With no admin: retires any earlier unused code and stores the hash of a new one, returning the plain code
   * (for the log). Null when an admin exists.
   */
  async issueIfNoAdmin(): Promise<string | null> {
    if (await this.adminExists()) return null;
    const code = generateSetupCode();
    await this.prisma.$transaction([
      this.prisma.setupCode.updateMany({ where: { usedAt: null }, data: { usedAt: new Date() } }),
      this.prisma.setupCode.create({ data: { codeHash: hashSetupCode(code) } }),
    ]);
    return code;
  }

  /**
   * Checks `code` against the current setup code WITHOUT using it up (the setup screen saves the Google client with
   * it, then the claim after Google sign-in uses it). 409 once an admin exists, 403 for a wrong code.
   */
  async checkCode(code: string): Promise<{ id: string }> {
    if (await this.adminExists()) throw closed();
    const current = await this.prisma.setupCode.findFirst({ where: { usedAt: null }, orderBy: { createdAt: 'desc' } });
    if (!current || !setupCodeMatches(code, current.codeHash)) {
      this.logger.warn('Wrong first-admin setup code');
      throw new AppException(ErrorCode.SETUP_CODE_INVALID, 'The setup code is not valid', HttpStatus.FORBIDDEN);
    }
    return { id: current.id };
  }

  /** Makes `userId` admin when `code` is the current one; 409 once an admin exists, 403 for a wrong code. */
  async claim(userId: string, code: string): Promise<User> {
    const current = await this.checkCode(code);
    return this.prisma.$transaction(async (tx) => {
      // Two correct claims at once: only the one that marks the code used goes on.
      const { count } = await tx.setupCode.updateMany({ where: { id: current.id, usedAt: null }, data: { usedAt: new Date() } });
      if (count === 0) throw closed();
      const user = await tx.user.update({ where: { id: userId }, data: { role: 'admin' } });
      this.logger.log('First admin set up; the setup code no longer works');
      return user;
    });
  }
}

function closed(): AppException {
  return new AppException(ErrorCode.SETUP_CLOSED, 'An admin already exists', HttpStatus.CONFLICT);
}
