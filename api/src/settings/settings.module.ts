import { Global, Module } from '@nestjs/common';
import { AdminSettingsController } from './admin-settings.controller.js';
import { SettingsService } from './settings.service.js';
import { VideoSettingsController } from './video-settings.controller.js';

@Global()
@Module({ controllers: [AdminSettingsController, VideoSettingsController], providers: [SettingsService], exports: [SettingsService] })
export class SettingsModule {}
