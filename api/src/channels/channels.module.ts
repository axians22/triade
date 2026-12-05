import { Global, Module } from '@nestjs/common';
import { ChannelsController } from './channels.controller.js';
import { ChannelsService } from './channels.service.js';
import { GoogleOAuth } from './google-oauth.js';
import { IdentityPhotoController } from './identity-photo.controller.js';
import { IdentityPhotoService } from './identity-photo.service.js';
import { TokenStateJob } from './token-state.job.js';

@Global()
@Module({ controllers: [ChannelsController, IdentityPhotoController], providers: [ChannelsService, GoogleOAuth, TokenStateJob, IdentityPhotoService], exports: [ChannelsService, GoogleOAuth] })
export class ChannelsModule {}
