import { Module } from '@nestjs/common';
import { BlogAdminController, BlogController, PublicRateLimit } from './blog.controller.js';
import { BlogService } from './blog.service.js';
import { PublicationService } from './publication.service.js';

@Module({ controllers: [BlogController, BlogAdminController], providers: [BlogService, PublicationService, PublicRateLimit] })
export class BlogModule {}
