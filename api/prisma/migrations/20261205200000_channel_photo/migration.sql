-- The stock photo behind the avatar and the banner of a channel identity.
CREATE TABLE "channel_photos" (
    "channel_id" UUID NOT NULL,
    "provider" VARCHAR(16) NOT NULL,
    "source_id" VARCHAR(32) NOT NULL,
    "query" VARCHAR(60) NOT NULL DEFAULT '',
    "author" VARCHAR(200) NOT NULL,
    "page_url" VARCHAR(500) NOT NULL,
    "mime" VARCHAR(16) NOT NULL,
    "bytes" BYTEA NOT NULL,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "channel_photos_pkey" PRIMARY KEY ("channel_id")
);

ALTER TABLE "channel_photos" ADD CONSTRAINT "channel_photos_channel_id_fkey" FOREIGN KEY ("channel_id") REFERENCES "youtube_channels"("id") ON DELETE CASCADE ON UPDATE CASCADE;
