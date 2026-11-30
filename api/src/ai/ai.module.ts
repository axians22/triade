import { Global, Module } from '@nestjs/common';
import { AdminKeysController } from '../keys/admin-keys.controller.js';
import { ApiKeysService } from '../keys/api-keys.service.js';
import { KeyTestService } from '../keys/key-test.service.js';
import { AiService } from './ai.service.js';
import { ModelCatalogService } from './model-catalog.service.js';
import { ModelFallback } from './model-fallback.js';

/** Free AI providers and the third-party keys store. AiService.generateJson is what the script step uses. */
@Global()
@Module({
  controllers: [AdminKeysController],
  providers: [
    ApiKeysService,
    { provide: ModelCatalogService, useFactory: (keys: ApiKeysService) => new ModelCatalogService(keys), inject: [ApiKeysService] },
    { provide: ModelFallback, useFactory: (catalog: ModelCatalogService) => new ModelFallback(catalog), inject: [ModelCatalogService] },
    AiService,
    KeyTestService,
  ],
  exports: [ApiKeysService, AiService],
})
export class AiModule {}
