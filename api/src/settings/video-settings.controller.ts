import { Body, Controller, Get, Put } from '@nestjs/common';
import { StaffOnly } from '../auth/decorators.js';
import { ZodValidationPipe } from '../common/validation/zod-validation.pipe.js';
import { toVideoSettingsView, videoSettingsUpdateSchema, type VideoSettingsUpdate } from './settings.schema.js';
import { SettingsService } from './settings.service.js';

/** Format, durations and voice: moderators may change these (and only these) too. */
@StaffOnly()
@Controller('settings/video')
export class VideoSettingsController {
  constructor(private readonly settings: SettingsService) {}

  @Get()
  async get() {
    return toVideoSettingsView(await this.settings.get());
  }

  @Put()
  async update(@Body(new ZodValidationPipe(videoSettingsUpdateSchema)) patch: VideoSettingsUpdate) {
    return toVideoSettingsView(await this.settings.update(patch));
  }
}
