import { Body, Controller, Delete, Get, HttpCode, Param, Post, Put } from '@nestjs/common';
import { z } from 'zod';
import { ModelCatalogService } from '../ai/model-catalog.service.js';
import { AI_PROVIDERS, type AiProviderId } from '../ai/provider-ids.js';
import { AdminOnly } from '../auth/decorators.js';
import { AppException } from '../common/errors/error-codes.js';
import { ZodValidationPipe } from '../common/validation/zod-validation.pipe.js';
import { ApiKeysService } from './api-keys.service.js';
import { KEY_SLOTS, type KeySlot, parseCloudflareKey } from './key-slots.js';
import { KeyTestService } from './key-test.service.js';

const slotParam = new ZodValidationPipe(z.enum(KEY_SLOTS));
const providerParam = new ZodValidationPipe(z.enum(AI_PROVIDERS));
const keyBody = z.strictObject({ key: z.string().trim().min(8).max(500).regex(/^\S+$/, 'must not contain spaces') });

/** Third-party API keys (AI providers, Pexels, Pixabay) and the AI model lists. Admins only. */
@AdminOnly()
@Controller('admin')
export class AdminKeysController {
  constructor(
    private readonly keys: ApiKeysService,
    private readonly tester: KeyTestService,
    private readonly catalog: ModelCatalogService,
  ) {}

  /** Every slot: configured or not, and "••••1234" when it is. Keys are never returned. */
  @Get('keys')
  status() {
    return this.keys.status();
  }

  @Put('keys/:slot')
  set(@Param('slot', slotParam) slot: KeySlot, @Body(new ZodValidationPipe(keyBody)) body: z.output<typeof keyBody>) {
    // The account id goes into the request URL: a key in another form is refused here instead of failing every call.
    if (slot === 'cloudflare' && !parseCloudflareKey(body.key)) {
      throw AppException.validation([{ path: 'key', message: 'Must be "<account id>:<API token>" (the account id has 32 characters)' }]);
    }
    return this.keys.set(slot, body.key);
  }

  @Delete('keys/:slot')
  @HttpCode(204)
  async remove(@Param('slot', slotParam) slot: KeySlot): Promise<void> {
    await this.keys.remove(slot);
  }

  /** One tiny real call with the saved key: always 200, the result says ok or the failure code. */
  @Post('keys/:slot/test')
  @HttpCode(200)
  test(@Param('slot', slotParam) slot: KeySlot) {
    return this.tester.test(slot);
  }

  /** Model ids the AI provider offers (for the model pickers), read with the saved key; empty when unknown. */
  @Get('ai-models/:provider')
  models(@Param('provider', providerParam) provider: AiProviderId) {
    return this.catalog.catalog(provider);
  }
}
