import { Body, Controller, Delete, Get, HttpCode, Param, Patch, Post, Put, Query, Req, Res } from '@nestjs/common';
import type { Response } from 'express';
import { z } from 'zod';
import type { AuthenticatedRequest, AuthUser } from '../auth/auth.types.js';
import { parseCookies, sessionCookieName } from '../auth/cookies.js';
import { AdminOnly, CurrentUser, Public, StaffOnly } from '../auth/decorators.js';
import { SessionService } from '../auth/session.service.js';
import { AppConfig } from '../config/app-config.service.js';
import { ZodValidationPipe } from '../common/validation/zod-validation.pipe.js';
import { publicSlugSchema } from '../blog/blog.domain.js';
import { channelVoiceSchema, identitySchema } from './channel-identity.js';
import { offersSchema } from './channel-offers.js';
import { productSchema } from './channel-product.js';
import { channelNameSchema, languageSchema } from './channels.domain.js';
import { ChannelsService } from './channels.service.js';

const idParam = new ZodValidationPipe(z.uuid());
const connectBody = z.strictObject({ nicheId: z.uuid(), language: languageSchema });
const patchBody = z
  .strictObject({ dailyUploadCap: z.number().int().min(1).max(50).nullable().optional(), voiceName: channelVoiceSchema.nullable().optional(), publicSlug: publicSlugSchema.nullable().optional(), pageName: channelNameSchema.nullable().optional(), language: languageSchema.optional() })
  .refine((b) => Object.values(b).some((v) => v !== undefined), 'send dailyUploadCap, voiceName, publicSlug, pageName or language');
const offersBody = z.strictObject({ offers: offersSchema });
const identityBody = z.strictObject(identitySchema.shape);
// Anything Google sends back; every value is checked before use (the state by its HMAC).
const callbackQuery = z.object({ code: z.string().max(2048).optional(), state: z.string().max(2048).optional(), error: z.string().max(200).optional() });

/** Channels and their YouTube accounts: staff list them; admins start, connect, reconnect, change and disconnect (docs/08-aplicacao.md section 4). */
@StaffOnly()
@Controller('channels')
export class ChannelsController {
  constructor(
    private readonly channels: ChannelsService,
    private readonly sessions: SessionService,
    private readonly config: AppConfig,
  ) {}

  /** Never returns tokens. */
  @Get()
  list() {
    return this.channels.list();
  }

  /**
   * Google's redirect after the consent screen. Public so that a failure still lands on the panel with a reason, but
   * nothing happens without a valid signed state and the session of the admin who started the flow (the session
   * cookie is SameSite=Lax, so this top-level redirect carries it). In local mode the guard has set the local admin,
   * who is the one who started the flow.
   */
  @Public()
  @Get('oauth/callback')
  async callback(@Query() query: Record<string, unknown>, @Req() req: AuthenticatedRequest, @Res() res: Response): Promise<void> {
    const parsed = callbackQuery.safeParse(query);
    const target = await this.channels.completeConnection(parsed.success ? parsed.data : {}, await this.callerId(req));
    res.redirect(302, target);
  }

  /** Who finishes the flow: the local admin in local mode, else the signed-in session's user (or nobody). */
  private async callerId(req: AuthenticatedRequest): Promise<string | null> {
    if (this.config.localMode) return req.user?.id ?? null;
    const token = parseCookies(req.headers.cookie)[sessionCookieName(this.config.cookieSecure)];
    const session = token ? await this.sessions.validate(token) : null;
    return session?.userId ?? null;
  }

  /** A channel without a YouTube account yet, to make its page and videos first (ADR 0027). */
  @AdminOnly()
  @Post()
  create(@CurrentUser() actor: AuthUser, @Body(new ZodValidationPipe(connectBody)) body: z.output<typeof connectBody>) {
    return this.channels.createUnconnected(actor.id, body);
  }

  @AdminOnly()
  @Post('connect')
  @HttpCode(200)
  connect(@CurrentUser() actor: AuthUser, @Body(new ZodValidationPipe(connectBody)) body: z.output<typeof connectBody>) {
    return this.channels.connectUrl(actor.id, body);
  }

  @AdminOnly()
  @Post(':id/reconnect')
  @HttpCode(200)
  reconnect(@CurrentUser() actor: AuthUser, @Param('id', idParam) id: string) {
    return this.channels.reconnectUrl(actor.id, id);
  }

  @AdminOnly()
  @Patch(':id')
  update(@Param('id', idParam) id: string, @Body(new ZodValidationPipe(patchBody)) body: z.output<typeof patchBody>) {
    return this.channels.update(id, body);
  }

  /** The AI writes the identity (tagline, about, sign-off, colours) from the channel name and the niche north. */
  @AdminOnly()
  @Post(':id/identity')
  @HttpCode(200)
  createIdentity(@CurrentUser() actor: AuthUser, @Param('id', idParam) id: string) {
    return this.channels.createIdentity(actor.id, id);
  }

  @AdminOnly()
  @Put(':id/identity')
  saveIdentity(@Param('id', idParam) id: string, @Body(new ZodValidationPipe(identityBody)) body: z.output<typeof identityBody>) {
    return this.channels.saveIdentity(id, body);
  }

  /** What the public page of the channel sells (ADR 0021). */
  @AdminOnly()
  @Put(':id/product')
  saveProduct(@Param('id', idParam) id: string, @Body(new ZodValidationPipe(productSchema)) body: z.output<typeof productSchema>) {
    return this.channels.saveProduct(id, body);
  }

  /** The cards the page shows besides the product (ADR 0025); the whole list is replaced. */
  @AdminOnly()
  @Put(':id/offers')
  saveOffers(@Param('id', idParam) id: string, @Body(new ZodValidationPipe(offersBody)) body: z.output<typeof offersBody>) {
    return this.channels.saveOffers(id, body.offers);
  }

  @AdminOnly()
  @Delete(':id/product')
  removeProduct(@Param('id', idParam) id: string) {
    return this.channels.removeProduct(id);
  }

  @AdminOnly()
  @Delete(':id')
  @HttpCode(204)
  async disconnect(@Param('id', idParam) id: string): Promise<void> {
    await this.channels.disconnect(id);
  }
}
