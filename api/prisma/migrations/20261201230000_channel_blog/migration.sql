-- Public channel pages (ADR 0019): a channel is public once it has a slug; only videos that are public on YouTube show.
ALTER TABLE "youtube_channels" ADD COLUMN "public_slug" VARCHAR(60);
CREATE UNIQUE INDEX "youtube_channels_public_slug_key" ON "youtube_channels"("public_slug");
ALTER TABLE "videos" ADD COLUMN "youtube_privacy" VARCHAR(16);
ALTER TABLE "videos" ADD COLUMN "youtube_checked_at" TIMESTAMPTZ(3);
ALTER TABLE "videos" ADD COLUMN "aspect" VARCHAR(8);
