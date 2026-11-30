import { DEFAULT_CHUNK_BYTES, type ResumableUploadOptions, uploadResumable } from './resumable-upload.js';

export type PublishRequest = Omit<ResumableUploadOptions, 'chunkBytes'>;

/** Publishing to YouTube behind one interface (ADR 0004), so the upload protocol stays in one adapter. */
export interface YoutubePublisher {
  /** Uploads the MP4 as a private video; returns the YouTube video id. */
  upload(req: PublishRequest): Promise<{ id: string }>;
}

export const YOUTUBE_PUBLISHER = Symbol('YoutubePublisher');

/** The real publisher: YouTube Data API v3 resumable upload. */
export class ResumableYoutubePublisher implements YoutubePublisher {
  chunkBytes = DEFAULT_CHUNK_BYTES;

  upload(req: PublishRequest): Promise<{ id: string }> {
    return uploadResumable({ ...req, chunkBytes: this.chunkBytes });
  }
}
