import { Body, Controller, Delete, Get, HttpCode, Put } from '@nestjs/common';
import { AdminOnly } from '../auth/decorators.js';
import { ZodValidationPipe } from '../common/validation/zod-validation.pipe.js';
import { GoogleClientService, type GoogleClientInput, googleClientSchema } from './google-client.service.js';

/** The Google OAuth client used for sign-in and the YouTube connection (ADR 0014). Admins only; the secret is never returned. */
@AdminOnly()
@Controller('admin/google-client')
export class AdminGoogleClientController {
  constructor(private readonly google: GoogleClientService) {}

  @Get()
  status() {
    return this.google.status();
  }

  @Put()
  set(@Body(new ZodValidationPipe(googleClientSchema)) body: GoogleClientInput) {
    return this.google.set(body);
  }

  @Delete()
  @HttpCode(204)
  async remove(): Promise<void> {
    await this.google.remove();
  }
}
