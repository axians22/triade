import { HttpStatus, Injectable, Logger } from '@nestjs/common';
import { AppException, ErrorCode } from '../common/errors/error-codes.js';
import { ApiKeysService } from '../keys/api-keys.service.js';
import { downloadPhoto, getPhoto, PHOTO_PROVIDERS, type PhotoProvider, searchPhotos, type StockPhoto, StockPhotoError } from '../photos/stock-photos.js';
import { PrismaService } from '../prisma/prisma.service.js';
import { parseIdentity } from './channel-identity.js';

export const PHOTO_PAGE_SIZE = 9;
/** The last page a search may ask for; the total answered never promises more. */
export const PHOTO_MAX_PAGE = 100;

export interface PhotoPage {
  provider: PhotoProvider;
  items: Omit<StockPhoto, 'download'>[];
  total: number;
  page: number;
  pageSize: number;
}

/** The stock photo behind the avatar and the banner (ADR 0028): searched, chosen and kept in the database. */
@Injectable()
export class IdentityPhotoService {
  private readonly logger = new Logger(IdentityPhotoService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly keys: ApiKeysService,
  ) {}

  async search(channelId: string, query: string, page: number): Promise<PhotoPage> {
    await this.requireIdentity(channelId);
    const { provider, key } = await this.source();
    const found = await this.ask(() => searchPhotos(provider, key, query, page, PHOTO_PAGE_SIZE));
    return { provider, items: found.items.map(({ id, thumbnail, author, pageUrl }) => ({ id, thumbnail, author, pageUrl })), total: Math.min(found.total, PHOTO_MAX_PAGE * PHOTO_PAGE_SIZE), page, pageSize: PHOTO_PAGE_SIZE };
  }

  /** Keeps the photo with this id, read again from the site. */
  async choose(channelId: string, provider: PhotoProvider, photoId: string, query: string): Promise<void> {
    await this.requireIdentity(channelId);
    const key = await this.keys.resolve(provider);
    if (!key) throw keyMissing();
    await this.ask(async () => this.keep(channelId, provider, await getPhoto(provider, key, photoId), query));
  }

  /** The first photo for the term, for a new identity. Never fails: without a photo the identity keeps its colours. */
  async pickFirst(channelId: string, query: string): Promise<void> {
    if (!query) return;
    try {
      const { provider, key } = await this.source();
      const [first] = (await searchPhotos(provider, key, query, 1, PHOTO_PAGE_SIZE)).items;
      if (first) await this.keep(channelId, provider, first, query);
    } catch (err) {
      this.logger.warn(`No photo for the identity of channel ${channelId}: ${err instanceof Error ? err.message : 'unknown error'}`);
    }
  }

  async file(channelId: string): Promise<{ bytes: Uint8Array; mime: string }> {
    const photo = await this.prisma.channelPhoto.findUnique({ where: { channelId }, select: { bytes: true, mime: true } });
    if (!photo) throw AppException.notFound('The channel has no photo');
    return photo;
  }

  async remove(channelId: string): Promise<void> {
    await this.prisma.channelPhoto.deleteMany({ where: { channelId } });
  }

  private async keep(channelId: string, provider: PhotoProvider, photo: StockPhoto, query: string): Promise<void> {
    const file = await downloadPhoto(provider, photo.download);
    const data = { provider, sourceId: photo.id, query, author: photo.author, pageUrl: photo.pageUrl, mime: file.mime, bytes: file.bytes };
    await this.prisma.channelPhoto.upsert({ where: { channelId }, create: { channelId, ...data }, update: data });
  }

  /** Pexels when it has a key, else Pixabay: the same rule as RENDER. */
  private async source(): Promise<{ provider: PhotoProvider; key: string }> {
    for (const provider of PHOTO_PROVIDERS) {
      const key = await this.keys.resolve(provider);
      if (key) return { provider, key };
    }
    throw keyMissing();
  }

  private async requireIdentity(channelId: string): Promise<void> {
    const channel = await this.prisma.youtubeChannel.findUnique({ where: { id: channelId }, select: { identity: true } });
    if (!channel) throw AppException.notFound('Channel not found');
    if (!parseIdentity(channel.identity)) throw new AppException(ErrorCode.INVALID_STATE, 'The channel has no identity yet', HttpStatus.CONFLICT);
  }

  private async ask<T>(work: () => Promise<T>): Promise<T> {
    try {
      return await work();
    } catch (err) {
      if (!(err instanceof StockPhotoError)) throw err;
      this.logger.warn(`Stock photos: ${err.message}`);
      throw new AppException(ErrorCode.STOCK_UNAVAILABLE, 'The photo site did not give a usable answer', HttpStatus.BAD_GATEWAY);
    }
  }
}

function keyMissing(): AppException {
  return new AppException(ErrorCode.STOCK_KEY_MISSING, 'Add a Pexels or Pixabay key in Settings', HttpStatus.CONFLICT);
}
