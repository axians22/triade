-- CreateEnum
CREATE TYPE "video_state" AS ENUM ('QUEUED', 'SCRIPTING', 'SCRIPTED', 'RENDERING', 'RENDERED', 'UPLOADING', 'UPLOADED', 'FAILED', 'CANCELLED');

-- CreateEnum
CREATE TYPE "video_step" AS ENUM ('SCRIPT', 'RENDER', 'UPLOAD');

-- CreateEnum
CREATE TYPE "job_status" AS ENUM ('PENDING', 'RUNNING', 'DONE', 'DEAD');

-- CreateTable
CREATE TABLE "videos" (
    "id" UUID NOT NULL,
    "channel_id" UUID NOT NULL,
    "niche_north_version_id" UUID NOT NULL,
    "theme" VARCHAR(200) NOT NULL,
    "how_it_should_be" VARCHAR(1000) NOT NULL,
    "state" "video_state" NOT NULL DEFAULT 'QUEUED',
    "failed_step" "video_step",
    "failure_reason" VARCHAR(100),
    "title" VARCHAR(100),
    "description" TEXT,
    "script" TEXT,
    "search_terms" TEXT[],
    "tags" TEXT[],
    "factory_task_id" VARCHAR(100),
    "video_path" VARCHAR(500),
    "youtube_video_id" VARCHAR(64),
    "uploaded_at" TIMESTAMPTZ(3),
    "created_by_id" UUID,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "videos_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "video_jobs" (
    "id" UUID NOT NULL,
    "video_id" UUID NOT NULL,
    "step" "video_step" NOT NULL,
    "status" "job_status" NOT NULL DEFAULT 'PENDING',
    "attempts" INTEGER NOT NULL DEFAULT 0,
    "run_after" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "locked_until" TIMESTAMPTZ(3),
    "locked_by" UUID,
    "last_error" VARCHAR(1000),
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "video_jobs_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "videos_created_at_idx" ON "videos"("created_at");

-- CreateIndex
CREATE INDEX "videos_channel_id_uploaded_at_idx" ON "videos"("channel_id", "uploaded_at");

-- CreateIndex
CREATE INDEX "video_jobs_status_run_after_idx" ON "video_jobs"("status", "run_after");

-- CreateIndex
CREATE UNIQUE INDEX "video_jobs_video_id_step_key" ON "video_jobs"("video_id", "step");

-- AddForeignKey
ALTER TABLE "videos" ADD CONSTRAINT "videos_channel_id_fkey" FOREIGN KEY ("channel_id") REFERENCES "youtube_channels"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "videos" ADD CONSTRAINT "videos_niche_north_version_id_fkey" FOREIGN KEY ("niche_north_version_id") REFERENCES "niche_norths"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "videos" ADD CONSTRAINT "videos_created_by_id_fkey" FOREIGN KEY ("created_by_id") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "video_jobs" ADD CONSTRAINT "video_jobs_video_id_fkey" FOREIGN KEY ("video_id") REFERENCES "videos"("id") ON DELETE CASCADE ON UPDATE CASCADE;
