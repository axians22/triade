import { Global, Module } from '@nestjs/common';
import { NichesController } from './niches.controller.js';
import { NichesService } from './niches.service.js';

@Global()
@Module({ controllers: [NichesController], providers: [NichesService], exports: [NichesService] })
export class NichesModule {}
