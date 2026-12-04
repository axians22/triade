import { HttpStatus, Injectable, Logger, type OnModuleInit } from '@nestjs/common';
import { setTimeout as sleep } from 'node:timers/promises';
import type { z } from 'zod';
import { AiService } from '../ai/ai.service.js';
import { AppException, ErrorCode } from '../common/errors/error-codes.js';
import { type ChannelEbook, Prisma } from '../generated/prisma/client.js';
import { PrismaService } from '../prisma/prisma.service.js';
import { parseProduct } from '../channels/channel-product.js';
import { pageName } from '../channels/channels.domain.js';
import { type BuiltPdf, buildBookPdf, buildGiftPdf } from './ebook-pdf.js';
import {
  chapterInput,
  chapterInstructions,
  canWrite,
  chapterAnswerSchema,
  chapterSchema,
  cleanAnswer,
  type EbookBrief,
  type EbookStatus,
  EMPTY_MANUSCRIPT,
  fileName,
  giftInput,
  giftInstructions,
  giftAnswerSchema,
  giftSchema,
  isComplete,
  type Manuscript,
  outlineInput,
  outlineInstructions,
  outlineSchemaFor,
  parseBrief,
  parseManuscript,
  productDraft,
  type ProductDraft,
  toChapter,
  toGift,
  totalSteps,
} from './ebook.domain.js';

export interface EbookFile {
  /** 0 is the book; the gifts follow in the order of the outline. */
  index: number;
  title: string;
  name: string;
}

export interface EbookView {
  status: EbookStatus;
  /** Why the writing stopped; null while it runs and when it finished. */
  error: string | null;
  done: number;
  total: number;
  pages: number | null;
  approved: boolean;
  brief: EbookBrief | null;
  files: EbookFile[];
  /** What the sales page can say about the book, taken from the book: only once it is ready. */
  productDraft: ProductDraft | null;
  startedAt: string;
  finishedAt: string | null;
}

const notFound = () => AppException.notFound('This channel has no e-book');
const writing = () => new AppException(ErrorCode.INVALID_STATE, 'This e-book is being written; wait for it to finish', HttpStatus.CONFLICT);
const notDrawable = () => new AppException(ErrorCode.INVALID_STATE, 'The PDF files can only be written in languages with the Latin alphabet of Western Europe (such as English, Portuguese or Spanish)', HttpStatus.CONFLICT);

/**
 * The answer once its markup is gone, checked again before it is saved: a text that became too short would leave a
 * stored book that no longer reads back.
 */
function checked<S extends z.ZodType>(schema: S, value: unknown): z.output<S> {
  const res = schema.safeParse(value);
  if (!res.success) throw new AppException(ErrorCode.AI_BAD_OUTPUT, 'The AI answer could not be used', HttpStatus.BAD_GATEWAY);
  return res.data;
}
const stored = (m: Manuscript) => m as unknown as Prisma.InputJsonValue;

/**
 * Writes the e-book of a channel with the free AI (ADR 0023): the outline, then one chapter per call, then the gifts,
 * saving after each answer so that a failure keeps what was written and "continue" picks up from there. It runs in
 * the background, one book at a time; the PDF files are built from the stored text on every download.
 */
@Injectable()
export class EbookService implements OnModuleInit {
  private readonly logger = new Logger(EbookService.name);
  private current: Promise<void> | null = null;

  constructor(
    private readonly prisma: PrismaService,
    private readonly ai: AiService,
  ) {}

  /** A book left WRITING by a stopped API never finishes: mark it failed so it can be continued. */
  async onModuleInit(): Promise<void> {
    const n = await this.prisma.channelEbook.updateMany({ where: { status: 'WRITING' }, data: { status: 'FAILED', error: 'interrupted', finishedAt: new Date() } });
    if (n.count > 0) this.logger.warn(`${n.count} e-book(s) were interrupted by a restart`);
  }

  /** Resolves when the background writing (if any) has finished. For tests and shutdown. */
  async whenIdle(): Promise<void> {
    while (this.current) await this.current;
  }

  async view(channelId: string): Promise<EbookView> {
    const row = await this.prisma.channelEbook.findUnique({ where: { channelId }, include: { channel: { select: { language: true } } } });
    if (!row) throw notFound();
    return toView(row, row.channel.language);
  }

  /** Starts a new book from a brief, replacing the one the channel had. 409 while any book is being written. */
  async start(actorId: string, channelId: string, brief: EbookBrief): Promise<EbookView> {
    const channel = await this.prisma.youtubeChannel.findUnique({ where: { id: channelId } });
    if (!channel) throw AppException.notFound('Channel not found');
    if (!channel.active) throw new AppException(ErrorCode.CHANNEL_INACTIVE, 'This channel is disconnected', HttpStatus.CONFLICT);
    if (!canWrite(channel.language)) throw notDrawable();
    const data = { status: 'WRITING', error: null, brief, manuscript: stored(EMPTY_MANUSCRIPT), done: 0, total: totalSteps(brief, null), pages: null, approvedAt: null, startedAt: new Date(), finishedAt: null };
    // Replaces a finished or stopped book, never the one being written: that would start a second writer on the same row.
    const row = await this.claim(async () => {
      const n = await this.prisma.channelEbook.updateMany({ where: { channelId, status: { not: 'WRITING' } }, data });
      if (n.count > 0) return this.prisma.channelEbook.findUniqueOrThrow({ where: { channelId } });
      if ((await this.prisma.channelEbook.count({ where: { channelId } })) > 0) throw writing();
      return this.prisma.channelEbook.create({ data: { channelId, ...data } });
    });
    this.logger.log(`E-book of channel ${channelId} started by ${actorId}`);
    this.run(channelId, row.startedAt);
    return toView(row, channel.language);
  }

  /** Carries on a book that stopped, from the first answer that is missing. */
  async resume(actorId: string, channelId: string): Promise<EbookView> {
    const before = await this.prisma.channelEbook.findUnique({ where: { channelId }, include: { channel: { select: { language: true, active: true } } } });
    if (!before) throw notFound();
    if (before.status !== 'FAILED') throw new AppException(ErrorCode.INVALID_STATE, 'Only an e-book that stopped can be continued', HttpStatus.CONFLICT);
    if (!before.channel.active) throw new AppException(ErrorCode.CHANNEL_INACTIVE, 'This channel is disconnected', HttpStatus.CONFLICT);
    if (!canWrite(before.channel.language)) throw notDrawable();
    const row = await this.claim(async () => {
      const n = await this.prisma.channelEbook.updateMany({ where: { channelId, status: 'FAILED' }, data: { status: 'WRITING', error: null, finishedAt: null } });
      if (n.count === 0) throw new AppException(ErrorCode.INVALID_STATE, 'Only an e-book that stopped can be continued', HttpStatus.CONFLICT);
      return this.prisma.channelEbook.findUniqueOrThrow({ where: { channelId } });
    });
    this.logger.log(`E-book of channel ${channelId} continued by ${actorId}`);
    this.run(channelId, row.startedAt);
    return toView(row, before.channel.language);
  }

  /** "I read it": from now on the product may show on the public page. `startedAt` names the book that was read. */
  async approve(actorId: string, channelId: string, startedAt: Date): Promise<EbookView> {
    const n = await this.prisma.channelEbook.updateMany({ where: { channelId, status: 'READY', startedAt }, data: { approvedAt: new Date() } });
    if (n.count === 0) {
      const exists = await this.prisma.channelEbook.count({ where: { channelId } });
      if (exists === 0) throw notFound();
      throw new AppException(ErrorCode.INVALID_STATE, 'Only the finished e-book you read can be approved; reload the page', HttpStatus.CONFLICT);
    }
    this.logger.log(`E-book of channel ${channelId} approved for sale by ${actorId}`);
    return this.view(channelId);
  }

  /**
   * Deletes the book. Deleting one nobody approved must not put on the public page a product that waited for it: the
   * payment link leaves the product, which stays off the page until an admin saves it again.
   */
  async remove(actorId: string, channelId: string, startedAt: Date): Promise<void> {
    await this.prisma.$transaction(async (tx) => {
      // Holds the channel row, so a product saved at the same moment is not overwritten with what was read before it.
      await tx.$queryRaw`SELECT id FROM youtube_channels WHERE id = ${channelId}::uuid FOR UPDATE`;
      const row = await tx.channelEbook.findUnique({ where: { channelId }, include: { channel: { select: { product: true } } } });
      if (!row) throw notFound();
      if (row.status === 'WRITING') throw writing();
      const n = await tx.channelEbook.deleteMany({ where: { channelId, startedAt, status: { not: 'WRITING' } } });
      if (n.count === 0) throw new AppException(ErrorCode.INVALID_STATE, 'The channel has another e-book now; reload the page', HttpStatus.CONFLICT);
      const product = parseProduct(row.channel.product);
      if (row.approvedAt === null && product?.paymentUrl) {
        await tx.youtubeChannel.update({ where: { id: channelId }, data: { product: { ...product, paymentUrl: null } as unknown as Prisma.InputJsonValue } });
      }
    });
    this.logger.log(`E-book of channel ${channelId} deleted by ${actorId}`);
  }

  /** One of the files of a finished book, built now from the stored text. */
  async file(channelId: string, index: number): Promise<{ name: string; bytes: Buffer }> {
    const row = await this.prisma.channelEbook.findUnique({ where: { channelId }, include: { channel: { select: { title: true, pageName: true, language: true } } } });
    if (!row) throw notFound();
    const m = parseManuscript(row.manuscript);
    if (row.status !== 'READY' || !isComplete(m)) throw new AppException(ErrorCode.INVALID_STATE, 'This e-book is not finished yet', HttpStatus.CONFLICT);
    const meta = { channelTitle: pageName(row.channel), language: row.channel.language };
    if (index === 0) return { name: fileName(m.outline.title), bytes: buildBookPdf(m, meta).bytes };
    const about = m.outline.gifts[index - 1];
    const gift = m.gifts[index - 1];
    if (!about || !gift) throw AppException.notFound('File not found');
    return { name: fileName(about.title), bytes: buildGiftPdf(gift, { ...about, bookTitle: m.outline.title }, meta).bytes };
  }

  /** Runs a write that makes a row WRITING; the index of the migration lets only one exist. */
  private async claim<T>(write: () => Promise<T>): Promise<T> {
    try {
      return await write();
    } catch (err) {
      if (err instanceof Prisma.PrismaClientKnownRequestError && err.code === 'P2002') {
        throw new AppException(ErrorCode.INVALID_STATE, 'Another e-book is being written; wait for it to finish', HttpStatus.CONFLICT);
      }
      throw err;
    }
  }

  private run(channelId: string, startedAt: Date): void {
    const job: Promise<void> = this.execute(channelId)
      .catch(async (err: unknown) => {
        const code = err instanceof AppException ? err.code : 'internal';
        // An unexpected error can quote what it was handling (the text of the book): only its kind goes to the log.
        this.logger.warn(`E-book of channel ${channelId} stopped: ${code}${err instanceof AppException ? '' : ` (${err instanceof Error ? err.name : 'unknown error'})`}`);
        // Only the book this run was writing.
        await this.markStopped(channelId, startedAt, code);
      })
      .finally(() => {
        if (this.current === job) this.current = null;
      });
    this.current = job;
  }

  /**
   * Marks the book of a run as stopped. Tried again when the database does not answer: a row left WRITING would block
   * every e-book until the API restarts.
   */
  private async markStopped(channelId: string, startedAt: Date, code: string): Promise<void> {
    for (const wait of [1000, 5000, 15_000, 60_000, null]) {
      try {
        await this.prisma.channelEbook.updateMany({ where: { channelId, status: 'WRITING', startedAt }, data: { status: 'FAILED', error: code, finishedAt: new Date() } });
        return;
      } catch (err) {
        if (wait === null) {
          this.logger.error(`E-book of channel ${channelId} could not be marked as stopped (${err instanceof Error ? err.name : 'error'}); restarting the API frees it`);
          return;
        }
        await sleep(wait);
      }
    }
  }

  private async execute(channelId: string): Promise<void> {
    const row = await this.prisma.channelEbook.findUniqueOrThrow({ where: { channelId }, include: { channel: true } });
    const brief = parseBrief(row.brief);
    if (!brief) throw new Error('stored brief is not valid');
    // The book carries the brand the buyer sees: the name of the channel's page.
    const channel = { ...row.channel, title: pageName(row.channel) };
    const north = await this.prisma.nicheNorth.findFirst({ where: { nicheId: channel.nicheId }, orderBy: { version: 'desc' } });
    const lang = channel.language;
    let m = parseManuscript(row.manuscript);
    // Saved after every answer. A book deleted or restarted meanwhile ends this run (nothing is WRITING for it).
    const save = async (next: Manuscript): Promise<void> => {
      m = next;
      const done = (next.outline ? 1 : 0) + next.chapters.filter(Boolean).length + next.gifts.filter(Boolean).length;
      const n = await this.prisma.channelEbook.updateMany({ where: { channelId, status: 'WRITING', startedAt: row.startedAt }, data: { manuscript: stored(next), done, total: totalSteps(brief, next.outline) } });
      if (n.count === 0) throw new AppException(ErrorCode.INVALID_STATE, 'The e-book was replaced while it was being written', HttpStatus.CONFLICT);
    };

    if (!m.outline) {
      const res = await this.ai.generateJson(outlineSchemaFor(brief.chapters), { instructions: outlineInstructions(lang, brief.chapters), input: outlineInput(channel, north, brief), name: 'ebook_outline', maxOutputTokens: 5000 });
      const outline = checked(outlineSchemaFor(brief.chapters), cleanAnswer(res.output));
      await save({ outline, chapters: outline.chapters.map(() => null), gifts: outline.gifts.map(() => null) });
    }
    const outline = m.outline!;
    for (let i = 0; i < outline.chapters.length; i += 1) {
      if (m.chapters[i]) continue;
      const res = await this.ai.generateJson(chapterAnswerSchema, { instructions: chapterInstructions(lang), input: chapterInput(north, brief, outline, i), name: 'ebook_chapter', maxOutputTokens: 6000 });
      const chapter = checked(chapterSchema, toChapter(cleanAnswer(res.output)));
      await save({ ...m, chapters: m.chapters.map((c, k) => (k === i ? chapter : c)) });
    }
    for (let i = 0; i < outline.gifts.length; i += 1) {
      if (m.gifts[i]) continue;
      const res = await this.ai.generateJson(giftAnswerSchema(outline.gifts[i]!.kind), { instructions: giftInstructions(lang, outline.gifts[i]!.kind), input: giftInput(north, outline, i), name: 'ebook_gift', maxOutputTokens: 4000 });
      const gift = checked(giftSchema, toGift(cleanAnswer(res.output)));
      await save({ ...m, gifts: m.gifts.map((g, k) => (k === i ? gift : g)) });
    }
    if (!isComplete(m)) throw new Error('manuscript is not complete');
    const { pages } = buildBookPdf(m, { channelTitle: channel.title, language: lang });
    await this.prisma.channelEbook.updateMany({ where: { channelId, status: 'WRITING', startedAt: row.startedAt }, data: { status: 'READY', pages, finishedAt: new Date() } });
    this.logger.log(`E-book of channel ${channelId} is ready: ${pages} pages`);
  }
}

/** The book as the panel sees it: never the full text, which only leaves as the PDF files. */
export function toView(row: ChannelEbook, language: string): EbookView {
  const m = parseManuscript(row.manuscript);
  const ready = row.status === 'READY' && isComplete(m);
  const files: EbookFile[] = ready ? [{ index: 0, title: m.outline!.title, name: fileName(m.outline!.title) }, ...m.outline!.gifts.map((g, i) => ({ index: i + 1, title: g.title, name: fileName(g.title) }))] : [];
  return {
    status: row.status as EbookStatus,
    error: row.error,
    done: row.done,
    total: row.total,
    pages: row.pages,
    approved: row.approvedAt !== null,
    brief: parseBrief(row.brief),
    files,
    productDraft: ready && isComplete(m) && row.pages !== null ? productDraft(m, row.pages, language) : null,
    startedAt: row.startedAt.toISOString(),
    finishedAt: row.finishedAt?.toISOString() ?? null,
  };
}

export type { BuiltPdf };
