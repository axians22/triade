import { Global, Module } from '@nestjs/common';
import { JobQueue } from '../queue/job-queue.service.js';
import { VideoWorker } from '../queue/video-worker.js';
import { VideosController } from './videos.controller.js';
import { VideosService } from './videos.service.js';

/** Videos, their job queue and the worker; each step module registers its handler on the worker. */
@Global()
@Module({ controllers: [VideosController], providers: [VideosService, JobQueue, VideoWorker], exports: [VideosService, JobQueue, VideoWorker] })
export class VideosModule {}
