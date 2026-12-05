-- A channel may hold its page and videos before a YouTube account is connected (ADR 0027).
ALTER TABLE "youtube_channels"
  ALTER COLUMN "youtube_channel_id" DROP NOT NULL,
  ALTER COLUMN "connected_at" DROP NOT NULL,
  ALTER COLUMN "expires_at" DROP NOT NULL;

ALTER TABLE "youtube_channels" ADD CONSTRAINT "youtube_channels_account_all_or_none"
  CHECK (num_nulls("youtube_channel_id", "connected_at", "expires_at") IN (0, 3));

CREATE UNIQUE INDEX "youtube_channels_one_unconnected"
  ON "youtube_channels" ("niche_id") WHERE "youtube_channel_id" IS NULL;
