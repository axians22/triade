import { HttpStatus, Injectable, Logger, type OnModuleInit } from '@nestjs/common';
import { AiService } from '../ai/ai.service.js';
import { AppException, ErrorCode } from '../common/errors/error-codes.js';
import { Prisma, type DiscoveryRun, type NicheCandidate, type NicheCandidateStatus } from '../generated/prisma/client.js';
import { ApiKeysService } from '../keys/api-keys.service.js';
import { referenceSources, slugify, storedSeedSpelling } from '../niches/niches.domain.js';
import { NichesService } from '../niches/niches.service.js';
import { PrismaService } from '../prisma/prisma.service.js';
import { SettingsService } from '../settings/settings.service.js';
import { DISCOVERY_LANGUAGES, type DiscoveryLanguage, videoInLanguage } from './discovery-languages.js';
import { draftInput, draftInstructions, draftToNorth, type NicheDraft, nicheDraftSchema, parseDraft } from './discovery-draft.js';
import {
  BudgetExhausted,
  CHANNEL_CACHE_DAYS,
  channelMedian,
  type DiscoveryPair,
  lastScannedMap,
  MIN_PAIR_UNITS,
  MIN_VIEWS_TO_MEASURE,
  type OutlierVideo,
  outlierRatio,
  pairKey,
  planPairs,
  publishedAfter,
  QuotaBudget,
  RECENT_UPLOADS,
  type RecentUpload,
  scoreOutliers,
  topSamples,
} from './discovery.domain.js';
import { YoutubeDataClient, YoutubeKeyError, YoutubeQuotaError } from './youtube-data.client.js';

/** 'niche': a search for the reference videos of one niche, started from the niche page (one seed x language). */
export type RunTrigger = 'manual' | 'weekly' | 'niche';

/** What a 'niche' run searches, and the niche its candidate is attached to. Kept in memory: a run does not outlive the process. */
export interface RunTarget {
  nicheId: string;
  seed: string;
  language: DiscoveryLanguage;
}

export interface RunView {
  id: string;
  status: DiscoveryRun['status'];
  trigger: string;
  startedAt: string;
  finishedAt: string | null;
  unitsUsed: number;
  unitsBudget: number;
  pairsPlanned: number;
  pairsDone: number;
  error: string | null;
  note: string | null;
  candidates: number;
}

export interface CandidateView {
  id: string;
  runId: string;
  runStartedAt: string;
  seed: string;
  language: string;
  score: number;
  outlierCount: number;
  outlierChannels: number;
  medianRatio: number;
  medianOutlierViews: number;
  samples: OutlierVideo[];
  draftStatus: string;
  draftError: string | null;
  draft: NicheDraft | null;
  status: NicheCandidateStatus;
  createdNicheId: string | null;
  createdAt: string;
}

interface CachedChannel {
  title: string;
  recent: RecentUpload[];
}

/** Runs searched in the last 60 days decide which pairs go first (least recently searched). */
const PLANNING_LOOKBACK_DAYS = 60;
const CANDIDATE_LIMIT = 100;
const SLUG_ATTEMPTS = 20;

/**
 * "The same term, whatever the case". Prisma writes this as ILIKE without escaping, so %, _ and \ typed in a term
 * would otherwise match other terms.
 */
const sameIgnoringCase = (term: string) => ({ equals: term.replaceAll(/[\\%_]/g, '\\$&'), mode: 'insensitive' as const });

/**
 * Niche Discovery (ADR 0015): searches every seed x language on YouTube for recent videos far above their own
 * channel median (outliers), scores each pair, and asks the free AI for a niche and north draft. One run at a time
 * (a partial unique index), in the background of the API process.
 */
@Injectable()
export class DiscoveryService implements OnModuleInit {
  private readonly logger = new Logger(DiscoveryService.name);
  private current: Promise<void> | null = null;
  /** Overridable in tests. */
  fetchFn: typeof fetch = (input, init) => fetch(input, init);
  now: () => Date = () => new Date();

  constructor(
    private readonly prisma: PrismaService,
    private readonly settings: SettingsService,
    private readonly keys: ApiKeysService,
    private readonly ai: AiService,
    private readonly niches: NichesService,
  ) {}

  /** A run left QUEUED or RUNNING by a stopped API never finishes: mark it failed so a new one can start. */
  async onModuleInit(): Promise<void> {
    const n = await this.prisma.discoveryRun.updateMany({
      where: { status: { in: ['QUEUED', 'RUNNING'] } },
      data: { status: 'FAILED', error: 'interrupted', finishedAt: new Date() },
    });
    if (n.count > 0) this.logger.warn(`${n.count} Discovery run(s) were interrupted by a restart`);
  }

  /**
   * Creates a run and starts it in the background. 409 discovery_running while another one is active. With a target
   * the run searches only that seed x language and attaches what it finds to the niche.
   */
  async start(trigger: RunTrigger, target?: RunTarget): Promise<RunView> {
    let run: DiscoveryRun;
    try {
      run = await this.prisma.discoveryRun.create({ data: { trigger, scanned: [] } });
    } catch (err) {
      if (err instanceof Prisma.PrismaClientKnownRequestError && err.code === 'P2002') {
        throw new AppException(ErrorCode.DISCOVERY_RUNNING, 'A Discovery run is already in progress', HttpStatus.CONFLICT);
      }
      throw err;
    }
    this.logger.log(`Discovery run ${run.id} started (${trigger})`);
    const job: Promise<void> = this.execute(run.id, target)
      .catch(async (err: unknown) => {
        this.logger.error(`Discovery run ${run.id} crashed: ${err instanceof Error ? err.message : 'unknown error'}`);
        await this.finish(run.id, { status: 'FAILED', error: 'internal' }).catch(() => undefined);
      })
      .finally(() => {
        if (this.current === job) this.current = null;
      });
    this.current = job;
    return toRunView(run, 0);
  }

  /**
   * Searches reference (outlier) videos for one niche: a run of a single term and language whose candidate is saved
   * already attached to the niche, so a niche made by hand can generate videos too. 404 when the niche is unknown.
   */
  async startForNiche(nicheId: string, seed: string, language: DiscoveryLanguage): Promise<RunView> {
    if ((await this.prisma.niche.count({ where: { id: nicheId } })) === 0) throw AppException.notFound('Niche not found');
    // A handful of rows: one per distinct term and language the niche was searched with.
    const attached = await this.prisma.nicheCandidate.findMany({ where: { createdNicheId: nicheId }, distinct: ['seed', 'language'], select: { seed: true, language: true } });
    const sources = referenceSources(attached);
    const own = sources.some((s) => s.language === language && s.seed.toLowerCase() === seed.toLowerCase());
    return this.start('niche', { nicheId, seed: own ? storedSeedSpelling(sources, seed, language) : await this.knownSpelling(seed, language), language });
  }

  /**
   * The spelling Discovery already uses for a term (Settings first, then any candidate of that language), so that a
   * niche's search and the weekly runs fill the same pool: “Generate new video” matches terms letter for letter.
   */
  private async knownSpelling(seed: string, language: DiscoveryLanguage): Promise<string> {
    const wanted = seed.toLowerCase();
    const inSettings = (await this.settings.get()).discoverySeeds.find((s) => s.toLowerCase() === wanted);
    if (inSettings) return inSettings;
    const exact = await this.prisma.nicheCandidate.findFirst({ where: { language, seed }, select: { seed: true } });
    if (exact) return seed;
    const other = await this.prisma.nicheCandidate.findFirst({ where: { language, seed: sameIgnoringCase(seed) }, orderBy: { seed: 'asc' }, select: { seed: true } });
    return other?.seed ?? seed;
  }

  /** Resolves when the background run (if any) has finished. For tests and shutdown. */
  async whenIdle(): Promise<void> {
    while (this.current) await this.current;
  }

  async runs(): Promise<{ latest: RunView | null; recent: RunView[] }> {
    const rows = await this.prisma.discoveryRun.findMany({ orderBy: { startedAt: 'desc' }, take: 10, include: { _count: { select: { candidates: true } } } });
    const recent = rows.map((r) => toRunView(r, r._count.candidates));
    return { latest: recent[0] ?? null, recent };
  }

  /**
   * Every seed with at least one candidate, lower-cased and in alphabetical order. A run treats seeds without regard
   * to case, so "Space" and "space" are one niche here too.
   */
  async seeds(): Promise<string[]> {
    const rows = await this.prisma.nicheCandidate.findMany({ distinct: ['seed'], select: { seed: true } });
    return [...new Set(rows.map((r) => r.seed.toLowerCase()))].toSorted();
  }

  /** Candidates of the latest runs first, best score first within a run. */
  async candidates(filter: { language?: string; status?: NicheCandidateStatus; seed?: string }): Promise<CandidateView[]> {
    const rows = await this.prisma.nicheCandidate.findMany({
      where: { ...(filter.language ? { language: filter.language } : {}), ...(filter.status ? { status: filter.status } : {}), ...(filter.seed ? { seed: sameIgnoringCase(filter.seed) } : {}) },
      orderBy: [{ run: { startedAt: 'desc' } }, { score: 'desc' }, { id: 'asc' }],
      take: CANDIDATE_LIMIT,
      include: { run: { select: { startedAt: true } } },
    });
    return rows.map((r) => toCandidateView(r, r.run.startedAt));
  }

  /**
   * Creates the niche (and its first north version, from the AI draft when there is one) and marks the candidate
   * CREATED. A taken slug gets a numeric suffix. 409 invalid_state when the candidate is not NEW.
   */
  async createNiche(actorId: string, id: string): Promise<{ candidate: CandidateView; nicheId: string }> {
    const candidate = await this.prisma.nicheCandidate.findUnique({ where: { id } });
    if (!candidate) throw AppException.notFound('Candidate not found');
    // Claim it first: two clicks at once create one niche.
    const claimed = await this.prisma.nicheCandidate.updateMany({ where: { id, status: 'NEW' }, data: { status: 'CREATED' } });
    if (claimed.count === 0) throw invalidState();
    try {
      const draft = parseDraft(candidate.draft);
      const s = await this.settings.get();
      const name = draft?.nicheName ?? `${capitalize(candidate.seed)} (${candidate.language})`;
      const north = draft ? draftToNorth(draft, { min: s.longMinMinutes, max: s.longMaxMinutes }) : undefined;
      const base = slugify(name) || slugify(candidate.seed) || 'niche';
      const niche = await this.createWithFreeSlug(actorId, name, base, north);
      const row = await this.prisma.nicheCandidate.update({ where: { id }, data: { createdNicheId: niche.id }, include: { run: { select: { startedAt: true } } } });
      return { candidate: toCandidateView(row, row.run.startedAt), nicheId: niche.id };
    } catch (err) {
      await this.prisma.nicheCandidate.updateMany({ where: { id, status: 'CREATED', createdNicheId: null }, data: { status: 'NEW' } });
      throw err;
    }
  }

  async dismiss(id: string): Promise<CandidateView> {
    if ((await this.prisma.nicheCandidate.count({ where: { id } })) === 0) throw AppException.notFound('Candidate not found');
    const n = await this.prisma.nicheCandidate.updateMany({ where: { id, status: 'NEW' }, data: { status: 'DISMISSED' } });
    if (n.count === 0) throw invalidState();
    const row = await this.prisma.nicheCandidate.findUniqueOrThrow({ where: { id }, include: { run: { select: { startedAt: true } } } });
    return toCandidateView(row, row.run.startedAt);
  }

  private async createWithFreeSlug(actorId: string, name: string, base: string, north: ReturnType<typeof draftToNorth> | undefined) {
    for (let i = 1; i <= SLUG_ATTEMPTS; i++) {
      const suffix = i === 1 ? '' : `-${i}`;
      const slug = `${base.slice(0, 60 - suffix.length).replace(/-+$/, '')}${suffix}`;
      try {
        return await this.niches.create(actorId, { name, slug, ...(north ? { north } : {}) });
      } catch (err) {
        if (err instanceof AppException && err.code === ErrorCode.SLUG_TAKEN) continue;
        throw err;
      }
    }
    throw new AppException(ErrorCode.SLUG_TAKEN, 'Another niche already uses this slug', HttpStatus.CONFLICT);
  }

  // ---- The run --------------------------------------------------------------------------------------------------

  private async execute(runId: string, target?: RunTarget): Promise<void> {
    await this.prisma.discoveryRun.update({ where: { id: runId }, data: { status: 'RUNNING' } });
    const key = await this.keys.resolve('youtube');
    if (!key) {
      await this.finish(runId, { status: 'FAILED', error: 'youtube_key_missing' });
      this.logger.warn(`Discovery run ${runId} failed: no YouTube Data API key (Settings › API keys)`);
      return;
    }
    const s = await this.settings.get();
    const now = this.now();
    const pairs = target ? [{ seed: target.seed, language: target.language }] : await this.plannedPairs(runId, now, s);
    const budget = new QuotaBudget(s.discoveryQuotaUnits);
    const yt = new YoutubeDataClient(key, budget, this.fetchFn);
    const ctx: RunContext = { yt, budget, ratio: s.discoveryOutlierRatio, after: publishedAfter(now, s.discoveryWindowDays), channels: new Map() };
    await this.prisma.discoveryRun.update({ where: { id: runId }, data: { pairsPlanned: pairs.length, unitsBudget: budget.limit } });

    const scanned: string[] = [];
    const saved: string[] = [];
    let note: string | null = null;
    let error: string | null = null;
    for (const pair of pairs) {
      if (budget.remaining < MIN_PAIR_UNITS) {
        note = 'budget_reached';
        break;
      }
      try {
        const { outliers, budgetHit } = await this.scanPair(ctx, pair);
        scanned.push(pairKey(pair));
        if (outliers.length > 0) saved.push(await this.saveCandidate(runId, pair, outliers, target?.nicheId));
        await this.prisma.discoveryRun.update({ where: { id: runId }, data: { unitsUsed: budget.used, pairsDone: scanned.length, scanned } });
        if (budgetHit) {
          note = 'budget_reached';
          break;
        }
      } catch (err) {
        if (err instanceof YoutubeQuotaError) note = 'youtube_quota_exceeded';
        else if (err instanceof BudgetExhausted) note = 'budget_reached';
        else if (err instanceof YoutubeKeyError) error = 'youtube_key_invalid';
        else {
          error = 'youtube_unavailable';
          this.logger.warn(`Discovery run ${runId}: ${err instanceof Error ? err.message : 'unknown error'}`);
        }
        break;
      }
    }
    await this.prisma.discoveryRun.update({ where: { id: runId }, data: { unitsUsed: budget.used, pairsDone: scanned.length, scanned } });
    // A niche search drafts nothing: the niche exists already, and the term typed by the admin never reaches an AI.
    if (!target) for (const candidateId of saved) await this.draft(candidateId);
    await this.finish(runId, error ? { status: 'FAILED', error, note } : { status: 'DONE', note });
    this.logger.log(`Discovery run ${runId} ${error ?? 'done'}: ${scanned.length}/${pairs.length} pairs, ${saved.length} candidates, ${budget.used} units${note ? ` (${note})` : ''}`);
  }

  /** Every seed x language of Settings, the pairs searched least recently first. */
  private async plannedPairs(runId: string, now: Date, s: { discoverySeeds: string[]; discoveryLanguages: string[] }): Promise<DiscoveryPair[]> {
    const recentRuns = await this.prisma.discoveryRun.findMany({
      where: { startedAt: { gte: new Date(now.getTime() - PLANNING_LOOKBACK_DAYS * 86_400_000) }, id: { not: runId } },
      select: { startedAt: true, scanned: true },
    });
    return planPairs(s.discoverySeeds, s.discoveryLanguages, lastScannedMap(recentRuns));
  }

  /** One seed x language: search, read the videos, measure each channel and keep the outliers. */
  private async scanPair(ctx: RunContext, pair: DiscoveryPair): Promise<{ outliers: OutlierVideo[]; budgetHit: boolean }> {
    const lang = DISCOVERY_LANGUAGES[pair.language as DiscoveryLanguage];
    const ids = await ctx.yt.searchVideos(pair.seed, { relevanceLanguage: lang.relevanceLanguage, regionCode: lang.regionCode, publishedAfter: ctx.after });
    if (ids.length === 0) return { outliers: [], budgetHit: false };
    // Only videos in the pair's language: the search language is a preference, not a filter.
    const videos = (await ctx.yt.videos(ids)).filter((v) => v.views >= MIN_VIEWS_TO_MEASURE && videoInLanguage(v, pair.language as DiscoveryLanguage));
    let budgetHit = false;
    try {
      await this.measureChannels(ctx, [...new Set(videos.map((v) => v.channelId))]);
    } catch (err) {
      // Out of budget halfway: judge the videos whose channels were measured, then stop the run.
      if (!(err instanceof BudgetExhausted)) throw err;
      budgetHit = true;
    }
    const outliers: OutlierVideo[] = [];
    for (const v of videos) {
      const channel = ctx.channels.get(v.channelId);
      if (!channel) continue;
      const ratio = outlierRatio(v.views, channelMedian(channel.recent, v.id));
      if (ratio === null || ratio < ctx.ratio) continue;
      outliers.push({
        videoId: v.id,
        title: v.title,
        url: `https://www.youtube.com/watch?v=${v.id}`,
        views: v.views,
        ratio: Math.round(ratio * 10) / 10,
        channelId: v.channelId,
        channelTitle: channel.title || v.channelTitle,
        channelUrl: `https://www.youtube.com/channel/${v.channelId}`,
        publishedAt: v.publishedAt,
        durationSeconds: v.durationSeconds,
        thumbnail: v.thumbnail,
      });
    }
    return { outliers, budgetHit };
  }

  /** Fills ctx.channels with each channel's last uploads: this run's memory, then the 7-day DB cache, then the API. */
  private async measureChannels(ctx: RunContext, channelIds: string[]): Promise<void> {
    const missing = channelIds.filter((id) => !ctx.channels.has(id));
    if (missing.length === 0) return;
    const fresh = new Date(this.now().getTime() - CHANNEL_CACHE_DAYS * 86_400_000);
    const cached = await this.prisma.channelStatsCache.findMany({ where: { channelId: { in: missing }, fetchedAt: { gte: fresh } } });
    for (const c of cached) ctx.channels.set(c.channelId, { title: c.title, recent: parseRecent(c.recent) });
    const toFetch = missing.filter((id) => !ctx.channels.has(id));
    if (toFetch.length === 0) return;
    for (const info of await ctx.yt.channels(toFetch)) {
      const recent = info.uploadsPlaylistId ? await ctx.yt.viewCounts(await ctx.yt.playlistVideoIds(info.uploadsPlaylistId, RECENT_UPLOADS)) : [];
      ctx.channels.set(info.id, { title: info.title, recent });
      const data = { title: info.title.slice(0, 200), subscribers: info.subscribers, recent: recent as unknown as Prisma.InputJsonValue, fetchedAt: this.now() };
      await this.prisma.channelStatsCache.upsert({ where: { channelId: info.id }, create: { channelId: info.id, ...data }, update: data });
    }
  }

  /** With a niche the candidate is born attached to it (CREATED) and gets no AI draft ('skipped'). */
  private async saveCandidate(runId: string, pair: DiscoveryPair, outliers: OutlierVideo[], nicheId?: string): Promise<string> {
    const score = scoreOutliers(outliers);
    const origin = nicheId ? { draftStatus: 'skipped', status: 'CREATED' as const, createdNicheId: nicheId } : { draftStatus: 'pending' };
    const row = await this.prisma.nicheCandidate.create({
      data: { runId, seed: pair.seed.slice(0, 100), language: pair.language, ...score, samples: topSamples(outliers) as unknown as Prisma.InputJsonValue, ...origin },
    });
    return row.id;
  }

  /** Asks the free AI for the niche and north draft. Without an AI (or when it fails) the candidate stays, draftless. */
  private async draft(candidateId: string): Promise<void> {
    const c = await this.prisma.nicheCandidate.findUniqueOrThrow({ where: { id: candidateId } });
    try {
      const res = await this.ai.generateJson(nicheDraftSchema, {
        instructions: draftInstructions(),
        input: draftInput({ seed: c.seed, language: c.language, samples: c.samples as unknown as OutlierVideo[] }),
        name: 'discovery_draft',
        maxOutputTokens: 4000,
      });
      await this.prisma.nicheCandidate.update({ where: { id: candidateId }, data: { draft: res.output as unknown as Prisma.InputJsonValue, draftStatus: 'ok', draftError: null } });
    } catch (err) {
      const code = err instanceof AppException ? err.code : 'ai_unavailable';
      await this.prisma.nicheCandidate.update({ where: { id: candidateId }, data: { draftStatus: code === ErrorCode.AI_KEY_MISSING ? 'missing' : 'failed', draftError: String(code).slice(0, 100) } });
    }
  }

  private async finish(runId: string, data: { status: 'DONE' | 'FAILED'; error?: string | null; note?: string | null }): Promise<void> {
    await this.prisma.discoveryRun.update({ where: { id: runId }, data: { status: data.status, error: data.error ?? null, note: data.note ?? null, finishedAt: new Date() } });
  }
}

interface RunContext {
  yt: YoutubeDataClient;
  budget: QuotaBudget;
  ratio: number;
  after: string;
  channels: Map<string, CachedChannel>;
}

function parseRecent(value: unknown): RecentUpload[] {
  if (!Array.isArray(value)) return [];
  return value.filter((u): u is RecentUpload => !!u && typeof u === 'object' && typeof (u as RecentUpload).id === 'string' && typeof (u as RecentUpload).views === 'number');
}

function invalidState(): AppException {
  return new AppException(ErrorCode.INVALID_STATE, 'This candidate was already created or dismissed', HttpStatus.CONFLICT);
}

function capitalize(s: string): string {
  return s.charAt(0).toUpperCase() + s.slice(1);
}

function toRunView(r: DiscoveryRun, candidates: number): RunView {
  return {
    id: r.id,
    status: r.status,
    trigger: r.trigger,
    startedAt: r.startedAt.toISOString(),
    finishedAt: r.finishedAt?.toISOString() ?? null,
    unitsUsed: r.unitsUsed,
    unitsBudget: r.unitsBudget,
    pairsPlanned: r.pairsPlanned,
    pairsDone: r.pairsDone,
    error: r.error,
    note: r.note,
    candidates,
  };
}

function toCandidateView(r: NicheCandidate, runStartedAt: Date): CandidateView {
  return {
    id: r.id,
    runId: r.runId,
    runStartedAt: runStartedAt.toISOString(),
    seed: r.seed,
    language: r.language,
    score: r.score,
    outlierCount: r.outlierCount,
    outlierChannels: r.outlierChannels,
    medianRatio: r.medianRatio,
    medianOutlierViews: r.medianOutlierViews,
    samples: Array.isArray(r.samples) ? (r.samples as unknown as OutlierVideo[]) : [],
    draftStatus: r.draftStatus,
    draftError: r.draftError,
    draft: parseDraft(r.draft),
    status: r.status,
    createdNicheId: r.createdNicheId,
    createdAt: r.createdAt.toISOString(),
  };
}
