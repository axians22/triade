import { Global, Module } from '@nestjs/common';
import { AdminGoogleClientController } from './admin-google-client.controller.js';
import { GoogleClientService } from './google-client.service.js';

@Global()
@Module({ controllers: [AdminGoogleClientController], providers: [GoogleClientService], exports: [GoogleClientService] })
export class GoogleModule {}
