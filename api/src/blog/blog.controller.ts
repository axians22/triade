import { Controller, Get, Header, HttpCode, Param, Post } from '@nestjs/common';
import { AdminOnly, Public } from '../auth/decorators.js';
import { ZodValidationPipe } from '../common/validation/zod-validation.pipe.js';
import { publicSlugSchema, youtubeIdSchema } from './blog.domain.js';
import { BlogService } from './blog.service.js';
import { PublicationService } from './publication.service.js';

const slugParam = new ZodValidationPipe(publicSlugSchema);
const videoParam = new ZodValidationPipe(youtubeIdSchema);
const CACHE = 'public, max-age=120';

/** The public channel pages (ADR 0019): readable by anyone, read-only. */
@Public()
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

  @Get(':slug')
  @Header('Cache-Control', CACHE)
  channel(@Param('slug', slugParam) slug: string) {
    return this.blog.channel(slug);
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
  constructor(private readonly publication: PublicationService) {}

  @Post('sync')
  @HttpCode(200)
  sync() {
    return this.publication.sync();
  }
}
