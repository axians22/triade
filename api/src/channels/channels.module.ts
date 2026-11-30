import { Global, Module } from '@nestjs/common';
import { ChannelsController } from './channels.controller.js';
import { ChannelsService } from './channels.service.js';
import { GoogleOAuth } from './google-oauth.js';
import { TokenStateJob } from './token-state.job.js';

@Global()
@Module({ controllers: [ChannelsController], providers: [ChannelsService, GoogleOAuth, TokenStateJob], exports: [ChannelsService, GoogleOAuth] })
export class ChannelsModule {}
