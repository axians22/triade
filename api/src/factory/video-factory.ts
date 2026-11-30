/** What the RENDER step asks the factory for (ADR 0009: Tríade writes the script and the terms). */
export interface RenderRequest {
  /** The video title (MoneyPrinterTurbo's video_subject). */
  subject: string;
  script: string;
  /** English stock-footage queries. */
  terms: string[];
  aspect: '16:9' | '9:16';
  /** BCP-47 tag of the narration. */
  language: string;
  /** Voice id as the factory names it: "kokoro:af_heart" or an Edge-TTS voice such as "en-US-AriaNeural". */
  voiceName: string;
  stockSource: 'pexels' | 'pixabay';
  /** Our id for the factory's logs (x-task-id). */
  requestId: string;
}

export type FactoryTask =
  | { state: 'processing'; progress: number }
  | { state: 'complete'; videos: string[] }
  | { state: 'failed'; error: string };

export type FactoryErrorKind = 'unavailable' | 'unauthorized' | 'rejected' | 'busy' | 'not_found' | 'bad_response';

export class FactoryError extends Error {
  constructor(
    readonly kind: FactoryErrorKind,
    message: string,
  ) {
    super(message);
    this.name = 'FactoryError';
  }
}

/** The video factory behind one interface, so MoneyPrinterTurbo's API format stays in one adapter (ADR 0009). */
export interface VideoFactory {
  /** Starts a render; returns the factory task id. */
  createTask(req: RenderRequest): Promise<string>;
  getTask(taskId: string): Promise<FactoryTask>;
}

export const VIDEO_FACTORY = Symbol('VideoFactory');
