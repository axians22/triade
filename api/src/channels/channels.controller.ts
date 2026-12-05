import { Body, Controller, Delete, Get, HttpCode, HttpStatus, Param, Patch, Post, Put, Query, Req, Res } from '@nestjs/common';
import type { Request, Response } from 'express';
import { z } from 'zod';
import { AppException, ErrorCode } from '../common/errors/error-codes.js';
import { parseCookies } from '../common/http/cookies.js';
import { AppConfig } from '../config/app-config.service.js';
import { ZodValidationPipe } from '../common/validation/zod-validation.pipe.js';
import { channelVoiceSchema, identitySchema } from './channel-identity.js';
import { languageSchema } from './channels.domain.js';
import { ChannelsService } from './channels.service.js';
import { newBrowserToken, OAUTH_COOKIE, OAUTH_STATE_TTL_MS } from './oauth-state.js';

/** Where the browser cookie of a connection under way is sent: the OAuth callback only. */
const OAUTH_COOKIE_PATH = '/api/channels/oauth';

const idParam = new ZodValidationPipe(z.uuid());
const connectBody = z.strictObject({ nicheId: z.uuid(), language: languageSchema });
const patchBody = z
  .strictObject({ dailyUploadCap: z.number().int().min(1).max(50).nullable().optional(), voiceName: channelVoiceSchema.nullable().optional(), language: languageSchema.optional() })
  .refine((b) => Object.values(b).some((v) => v !== undefined), 'send dailyUploadCap, voiceName or language');
const identityBody = z.strictObject(identitySchema.shape);
// Anything Google sends back; every value is checked before use (the state by its HMAC).
const callbackQuery = z.object({ code: z.string().max(2048).optional(), state: z.string().max(2048).optional(), error: z.string().max(200).optional() });

/** Channels and their YouTube accounts: list, start, connect, reconnect, change and disconnect (docs/08-aplicacao.md section 4). */
@Controller('channels')
export class ChannelsController {
  constructor(
    private readonly channels: ChannelsService,
    private readonly config: AppConfig,
  ) {}

  /** Never returns tokens. */
  @Get()
  list() {
    return this.channels.list();
  }

  /**
   * Google's redirect after the consent screen. Nothing happens without a valid signed state and the cookie of the
   * browser that started the flow (SameSite=Lax, so this top-level redirect carries it).
   */
  @Get('oauth/callback')
  async callback(@Query() query: Record<string, unknown>, @Req() req: Request, @Res() res: Response): Promise<void> {
    const parsed = callbackQuery.safeParse(query);
    const target = await this.channels.completeConnection(parsed.success ? parsed.data : {}, parseCookies(req.headers.cookie)[OAUTH_COOKIE] ?? null);
    res.clearCookie(OAUTH_COOKIE, this.cookieOptions());
    res.redirect(302, target);
  }

  /** A channel without a YouTube account yet, to make its page and videos first (ADR 0027). */
  @Post()
  create(@Body(new ZodValidationPipe(connectBody)) body: z.output<typeof connectBody>) {
    return this.channels.createUnconnected(body);
  }

  @Post('connect')
  @HttpCode(200)
  connect(@Req() req: Request, @Res({ passthrough: true }) res: Response, @Body(new ZodValidationPipe(connectBody)) body: z.output<typeof connectBody>) {
    return this.startConsent(req, res, (binding) => this.channels.connectUrl(binding, body));
  }

  @Post(':id/reconnect')
  @HttpCode(200)
  reconnect(@Req() req: Request, @Res({ passthrough: true }) res: Response, @Param('id', idParam) id: string) {
    return this.startConsent(req, res, (binding) => this.channels.reconnectUrl(binding, id));
  }

  /**
   * Starts a consent and leaves its cookie in the browser. Google sends the browser back to PUBLIC_URL, and a cookie
   * set on another address would not be there: the connection must be started from that address.
   */
  private async startConsent(req: Request, res: Response, consent: (binding: string) => Promise<{ url: string }>) {
    if (req.headers.origin !== this.config.publicUrl) {
      throw new AppException(ErrorCode.WRONG_ADDRESS, `Open the panel at ${this.config.publicUrl} to connect YouTube`, HttpStatus.CONFLICT);
    }
    const { token, binding } = newBrowserToken();
    const answer = await consent(binding);
    res.cookie(OAUTH_COOKIE, token, { ...this.cookieOptions(), maxAge: OAUTH_STATE_TTL_MS });
    return answer;
  }

  private cookieOptions() {
    return { httpOnly: true, sameSite: 'lax' as const, secure: this.config.publicUrl.startsWith('https:'), path: OAUTH_COOKIE_PATH };
  }

  @Patch(':id')
  update(@Param('id', idParam) id: string, @Body(new ZodValidationPipe(patchBody)) body: z.output<typeof patchBody>) {
    return this.channels.update(id, body);
  }

  /** The AI writes the identity (tagline, about, sign-off, colours) from the channel name and the niche north. */
  @Post(':id/identity')
  @HttpCode(200)
  createIdentity(@Param('id', idParam) id: string) {
    return this.channels.createIdentity(id);
  }

  @Put(':id/identity')
  saveIdentity(@Param('id', idParam) id: string, @Body(new ZodValidationPipe(identityBody)) body: z.output<typeof identityBody>) {
    return this.channels.saveIdentity(id, body);
  }

  @Delete(':id')
  @HttpCode(204)
  async disconnect(@Param('id', idParam) id: string): Promise<void> {
    await this.channels.disconnect(id);
  }
}
