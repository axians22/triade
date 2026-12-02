import { type CanActivate, Controller, type ExecutionContext, Get, Header, HttpCode, HttpStatus, Injectable, Param, Post, Query, UseGuards } from '@nestjs/common';
import type { Request } from 'express';
import { z } from 'zod';
import { AppException, ErrorCode } from '../common/errors/error-codes.js';
import { AdminOnly, Public } from '../auth/decorators.js';
import { ZodValidationPipe } from '../common/validation/zod-validation.pipe.js';
import { publicSlugSchema, RateWindow, youtubeIdSchema } from './blog.domain.js';
import { BlogService } from './blog.service.js';
import { PublicationService } from './publication.service.js';

const slugParam = new ZodValidationPipe(publicSlugSchema);
const videoParam = new ZodValidationPipe(youtubeIdSchema);
const pageQuery = z.strictObject({ page: z.coerce.number().int().min(1).max(100_000).default(1) });
const CACHE = 'public, max-age=120';

/** Requests a minute one address may make to the public routes (a page load makes one or two). */
export const PUBLIC_REQUESTS_PER_MINUTE = 120;

/** Anyone can call the public routes, so each IP gets a budget (req.ip honours the trusted proxies). */
@Injectable()
export class PublicRateLimit implements CanActivate {
  private readonly window = new RateWindow(PUBLIC_REQUESTS_PER_MINUTE, 60_000);

  canActivate(ctx: ExecutionContext): boolean {
    const ip = ctx.switchToHttp().getRequest<Request>().ip ?? 'unknown';
    if (!this.window.allow(ip)) throw new AppException(ErrorCode.RATE_LIMITED, 'Too many requests; try again in a minute', HttpStatus.TOO_MANY_REQUESTS);
    return true;
  }
}

/** The public channel pages (ADR 0019): readable by anyone, read-only. */
@Public()
@UseGuards(PublicRateLimit)
@Controller('public/blog')
export class BlogController {
  constructor(private readonly blog: BlogService) {}

  @Get()
  @Header('Cache-Control', CACHE)
  index() {
    return this.blog.index();
  }

  @Get('sitemap')
  @Header('Cache-Control', CACHE)
  paths() {
    return this.blog.paths();
  }

  /** Not kept by browsers: a product saved or removed in the panel must show on the next visit. */
  @Get(':slug')
  @Header('Cache-Control', 'no-cache')
  channel(@Param('slug', slugParam) slug: string, @Query(new ZodValidationPipe(pageQuery)) q: z.output<typeof pageQuery>) {
    return this.blog.channel(slug, q.page);
  }

  @Get(':slug/:videoId')
  @Header('Cache-Control', CACHE)
  post(@Param('slug', slugParam) slug: string, @Param('videoId', videoParam) videoId: string) {
    return this.blog.post(slug, videoId);
  }
}

/** Admins ask YouTube now which videos are public, instead of waiting for the next half hour. */
@AdminOnly()
@Controller('blog')
export class BlogAdminController {
  constructor(
    private readonly publication: PublicationService,
    private readonly blog: BlogService,
  ) {}

  @Post('sync')
  @HttpCode(200)
  async sync() {
    const result = await this.publication.sync();
    this.blog.invalidate();
    return result;
  }
}
