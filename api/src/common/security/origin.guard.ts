import { type CanActivate, type ExecutionContext, Injectable } from '@nestjs/common';
import type { Request } from 'express';
import { AppConfig } from '../../config/app-config.service.js';
import { isLoopbackOrigin } from '../../config/env.schema.js';
import { AppException, ErrorCode } from '../errors/error-codes.js';

const UNSAFE_METHODS = new Set(['POST', 'PUT', 'PATCH', 'DELETE']);

/**
 * Global guard. The panel has no sign-in (ADR 0029): it runs on this machine only, and two things keep the other sites
 * open in the same browser out of it:
 * - every request must name the panel in its Host (loopback, or the host of an APP_ORIGINS / PUBLIC_URL entry). A
 *   site that points its own domain at 127.0.0.1 (DNS rebinding) sends that domain, and reads nothing;
 * - every state-changing request needs an Origin in APP_ORIGINS (CSRF).
 */
@Injectable()
export class OriginGuard implements CanActivate {
  constructor(private readonly config: AppConfig) {}

  canActivate(ctx: ExecutionContext): boolean {
    if (ctx.getType() !== 'http') return true;
    const req = ctx.switchToHttp().getRequest<Request>();
    if (!this.hostAllowed(req.headers.host)) throw AppException.forbidden(ErrorCode.ORIGIN_NOT_ALLOWED, 'Host not allowed');
    if (!UNSAFE_METHODS.has(req.method)) return true;
    const origin = req.headers.origin;
    if (origin !== undefined && this.config.appOrigins.includes(origin)) return true;
    throw AppException.forbidden(ErrorCode.ORIGIN_NOT_ALLOWED, 'Origin not allowed');
  }

  private hostAllowed(host: string | undefined): boolean {
    // Only a bare host[:port]: nothing that URL parsing would read as credentials or a path.
    if (!host || /[\s/\\?#@]/.test(host) || !URL.canParse(`http://${host}`)) return false;
    if (isLoopbackOrigin(`http://${host}`)) return true;
    const name = new URL(`http://${host}`).hostname;
    return [...this.config.appOrigins, this.config.publicUrl].some((origin) => new URL(origin).hostname === name);
  }
}
