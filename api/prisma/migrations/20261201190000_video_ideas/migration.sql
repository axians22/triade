-- Automatic themes from outlier videos (ADR 0017).
CREATE TYPE "video_idea_status" AS ENUM ('SUGGESTED', 'ACCEPTED', 'DISMISSED');

CREATE TABLE "video_ideas" (
    "id" UUID NOT NULL,
    "channel_id" UUID NOT NULL,
    "source_video_id" VARCHAR(32) NOT NULL,
    "source" JSONB NOT NULL,
    "theme" VARCHAR(200) NOT NULL,
    "how_it_should_be" VARCHAR(1000) NOT NULL,
    "status" "video_idea_status" NOT NULL DEFAULT 'SUGGESTED',
    "video_id" UUID,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "decided_at" TIMESTAMPTZ(3),

    CONSTRAINT "video_ideas_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "video_ideas_video_id_key" ON "video_ideas"("video_id");
CREATE UNIQUE INDEX "video_ideas_channel_id_source_video_id_key" ON "video_ideas"("channel_id", "source_video_id");
CREATE INDEX "video_ideas_channel_id_created_at_idx" ON "video_ideas"("channel_id", "created_at");

ALTER TABLE "video_ideas" ADD CONSTRAINT "video_ideas_channel_id_fkey" FOREIGN KEY ("channel_id") REFERENCES "youtube_channels"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "video_ideas" ADD CONSTRAINT "video_ideas_video_id_fkey" FOREIGN KEY ("video_id") REFERENCES "videos"("id") ON DELETE SET NULL ON UPDATE CASCADE;
