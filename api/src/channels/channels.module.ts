import { Global, Module } from '@nestjs/common';
import { AuthModule } from '../auth/auth.module.js';
import { EbookController } from '../ebook/ebook.controller.js';
import { EbookService } from '../ebook/ebook.service.js';
import { ChannelsController } from './channels.controller.js';
import { ChannelsService } from './channels.service.js';
import { GoogleOAuth } from './google-oauth.js';
import { TokenStateJob } from './token-state.job.js';

@Global()
@Module({ imports: [AuthModule], controllers: [ChannelsController, EbookController], providers: [ChannelsService, GoogleOAuth, TokenStateJob, EbookService], exports: [ChannelsService, GoogleOAuth, EbookService] })
export class ChannelsModule {}
