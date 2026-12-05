import { Global, Module } from '@nestjs/common';
import { NichesController } from './niches.controller.js';
import { ChannelLinesService } from './channel-lines.service.js';
import { NichesService } from './niches.service.js';

@Global()
@Module({ controllers: [NichesController], providers: [ChannelLinesService, NichesService], exports: [NichesService] })
export class NichesModule {}
