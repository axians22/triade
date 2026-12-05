import { Controller, Get, HttpCode, Param, Post, Query } from '@nestjs/common';
import { z } from 'zod';
import { ZodValidationPipe } from '../common/validation/zod-validation.pipe.js';
import { DISCOVERY_LANGUAGE_IDS } from './discovery-languages.js';
import { DiscoveryService } from './discovery.service.js';

const idParam = new ZodValidationPipe(z.uuid());
const candidatesQuery = z.strictObject({
  language: z.enum(DISCOVERY_LANGUAGE_IDS).optional(),
  status: z.enum(['NEW', 'CREATED', 'DISMISSED']).optional(),
  /** The seed (the niche searched for) the candidates came from. */
  seed: z.string().trim().min(1).max(100).optional(),
});

/** Niche Discovery (ADR 0015): the runs and candidates; run, create and dismiss. */
@Controller('discovery')
export class DiscoveryController {
  constructor(private readonly discovery: DiscoveryService) {}

  /** Starts a run in the background; 409 discovery_running while one is active. */
  @Post('runs')
  @HttpCode(202)
  start() {
    return this.discovery.start('manual');
  }

  @Get('runs')
  runs() {
    return this.discovery.runs();
  }

  /** The seeds that have candidates, for the niche filter of the list. */
  @Get('seeds')
  seeds() {
    return this.discovery.seeds();
  }

  @Get('candidates')
  candidates(@Query(new ZodValidationPipe(candidatesQuery)) q: z.output<typeof candidatesQuery>) {
    return this.discovery.candidates(q);
  }

  /** Creates the niche and its first north version from the AI draft (editable afterwards). */
  @Post('candidates/:id/create-niche')
  createNiche(@Param('id', idParam) id: string) {
    return this.discovery.createNiche(id);
  }

  @Post('candidates/:id/dismiss')
  @HttpCode(200)
  dismiss(@Param('id', idParam) id: string) {
    return this.discovery.dismiss(id);
  }
}
