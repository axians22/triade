-- CreateEnum
CREATE TYPE "discovery_run_status" AS ENUM ('QUEUED', 'RUNNING', 'DONE', 'FAILED');

-- CreateEnum
CREATE TYPE "niche_candidate_status" AS ENUM ('NEW', 'CREATED', 'DISMISSED');

-- AlterTable
ALTER TABLE "settings" ADD COLUMN     "discovery_languages" TEXT[] DEFAULT ARRAY['en', 'pt', 'es']::TEXT[],
ADD COLUMN     "discovery_outlier_ratio" DOUBLE PRECISION NOT NULL DEFAULT 3,
ADD COLUMN     "discovery_quota_units" INTEGER NOT NULL DEFAULT 3000,
ADD COLUMN     "discovery_seeds" TEXT[] DEFAULT ARRAY['history', 'unsolved mysteries', 'personal finance', 'stoicism', 'spirituality', 'true crime', 'space', 'ancient civilizations', 'psychology facts', 'horror stories', 'motivation', 'geography facts', 'science explained', 'biographies', 'strange facts']::TEXT[],
ADD COLUMN     "discovery_weekly" BOOLEAN NOT NULL DEFAULT true,
ADD COLUMN     "discovery_window_days" INTEGER NOT NULL DEFAULT 30;

-- CreateTable
CREATE TABLE "discovery_runs" (
    "id" UUID NOT NULL,
    "status" "discovery_run_status" NOT NULL DEFAULT 'QUEUED',
    "trigger" VARCHAR(16) NOT NULL,
    "started_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "finished_at" TIMESTAMPTZ(3),
    "units_used" INTEGER NOT NULL DEFAULT 0,
    "units_budget" INTEGER NOT NULL DEFAULT 0,
    "pairs_planned" INTEGER NOT NULL DEFAULT 0,
    "pairs_done" INTEGER NOT NULL DEFAULT 0,
    "scanned" TEXT[],
    "error" VARCHAR(100),
    "note" VARCHAR(100),

    CONSTRAINT "discovery_runs_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "niche_candidates" (
    "id" UUID NOT NULL,
    "run_id" UUID NOT NULL,
    "seed" VARCHAR(100) NOT NULL,
    "language" VARCHAR(8) NOT NULL,
    "score" DOUBLE PRECISION NOT NULL,
    "outlier_count" INTEGER NOT NULL,
    "outlier_channels" INTEGER NOT NULL,
    "median_ratio" DOUBLE PRECISION NOT NULL,
    "median_outlier_views" DOUBLE PRECISION NOT NULL,
    "samples" JSONB NOT NULL,
    "draft_status" VARCHAR(16) NOT NULL,
    "draft_error" VARCHAR(100),
    "draft" JSONB,
    "status" "niche_candidate_status" NOT NULL DEFAULT 'NEW',
    "created_niche_id" UUID,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "niche_candidates_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "channel_stats_cache" (
    "channel_id" VARCHAR(64) NOT NULL,
    "title" VARCHAR(200) NOT NULL,
    "subscribers" INTEGER,
    "recent" JSONB NOT NULL,
    "fetched_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "channel_stats_cache_pkey" PRIMARY KEY ("channel_id")
);

-- CreateIndex
CREATE INDEX "discovery_runs_started_at_idx" ON "discovery_runs"("started_at");

-- CreateIndex
CREATE INDEX "niche_candidates_run_id_score_idx" ON "niche_candidates"("run_id", "score");

-- AddForeignKey
ALTER TABLE "niche_candidates" ADD CONSTRAINT "niche_candidates_run_id_fkey" FOREIGN KEY ("run_id") REFERENCES "discovery_runs"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "niche_candidates" ADD CONSTRAINT "niche_candidates_created_niche_id_fkey" FOREIGN KEY ("created_niche_id") REFERENCES "niches"("id") ON DELETE SET NULL ON UPDATE CASCADE;


-- At most one run is QUEUED or RUNNING: a second "Run now" fails on this index (409).
CREATE UNIQUE INDEX "discovery_runs_one_active" ON "discovery_runs" ((true)) WHERE "status" IN ('QUEUED', 'RUNNING');
