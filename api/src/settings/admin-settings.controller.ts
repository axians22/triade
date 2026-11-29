import { Body, Controller, Get, Put } from '@nestjs/common';
import { AdminOnly } from '../auth/decorators.js';
import { ZodValidationPipe } from '../common/validation/zod-validation.pipe.js';
import { settingsUpdateSchema, type SettingsUpdate, toSettingsView } from './settings.schema.js';
import { SettingsService } from './settings.service.js';

/** Every setting, admins only. */
@AdminOnly()
@Controller('admin/settings')
export class AdminSettingsController {
  constructor(private readonly settings: SettingsService) {}

  @Get()
  async get() {
    return toSettingsView(await this.settings.get());
  }

  @Put()
  async update(@Body(new ZodValidationPipe(settingsUpdateSchema)) patch: SettingsUpdate) {
    return toSettingsView(await this.settings.update(patch));
  }
}
