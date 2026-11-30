import { Module } from '@nestjs/common';
import { AppConfig } from '../config/app-config.service.js';
import { MoneyPrinterClient } from '../factory/money-printer.client.js';
import { VIDEO_FACTORY } from '../factory/video-factory.js';
import { RenderStep } from './render.step.js';
import { ScriptStep } from './script.step.js';
import { UploadStep } from './upload.step.js';
import { ResumableYoutubePublisher, YOUTUBE_PUBLISHER } from '../youtube/youtube-publisher.js';

/** The worker's step handlers; each registers itself on the VideoWorker at startup. */
@Module({
  providers: [
    ScriptStep,
    RenderStep,
    UploadStep,
    { provide: YOUTUBE_PUBLISHER, useClass: ResumableYoutubePublisher },
    {
      provide: VIDEO_FACTORY,
      useFactory: (config: AppConfig) => {
        const f = config.factory;
        return f ? new MoneyPrinterClient(f.url, f.apiKey) : null;
      },
      inject: [AppConfig],
    },
  ],
})
export class StepsModule {}
