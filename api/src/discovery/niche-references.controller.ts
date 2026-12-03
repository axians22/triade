import { Body, Controller, HttpCode, Param, Post } from '@nestjs/common';
import { z } from 'zod';
import { AdminOnly } from '../auth/decorators.js';
import { ZodValidationPipe } from '../common/validation/zod-validation.pipe.js';
import { DISCOVERY_LANGUAGE_IDS } from './discovery-languages.js';
import { discoverySeedSchema } from './discovery.domain.js';
import { DiscoveryService } from './discovery.service.js';

const idParam = new ZodValidationPipe(z.uuid());
const searchBody = z.strictObject({ seed: discoverySeedSchema, language: z.enum(DISCOVERY_LANGUAGE_IDS) });

/**
 * Reference videos for one niche. The route is under /niches, but it lives here: it starts a Discovery run, and the
 * Discovery module already depends on the niches one (the other way round would be a circle).
 */
@AdminOnly()
@Controller('niches')
export class NicheReferencesController {
  constructor(private readonly discovery: DiscoveryService) {}

  /** Searches one term in one language and attaches the outliers found to the niche; 409 discovery_running while a run is active. */
  @Post(':id/reference-search')
  @HttpCode(202)
  search(@Param('id', idParam) id: string, @Body(new ZodValidationPipe(searchBody)) body: z.output<typeof searchBody>) {
    return this.discovery.startForNiche(id, body.seed, body.language);
  }
}
