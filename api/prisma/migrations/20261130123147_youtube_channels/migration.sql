-- CreateEnum
CREATE TYPE "channel_token_state" AS ENUM ('connected', 'expiring', 'expired', 'error');

-- CreateTable
CREATE TABLE "youtube_channels" (
    "id" UUID NOT NULL,
    "youtube_channel_id" VARCHAR(64) NOT NULL,
    "title" VARCHAR(200) NOT NULL,
    "niche_id" UUID NOT NULL,
    "language" VARCHAR(16) NOT NULL,
    "access_ciphertext" BYTEA,
    "access_iv" BYTEA,
    "access_auth_tag" BYTEA,
    "access_expires_at" TIMESTAMPTZ(3),
    "refresh_ciphertext" BYTEA,
    "refresh_iv" BYTEA,
    "refresh_auth_tag" BYTEA,
    "key_version" INTEGER NOT NULL DEFAULT 1,
    "connected_at" TIMESTAMPTZ(3) NOT NULL,
    "expires_at" TIMESTAMPTZ(3) NOT NULL,
    "token_state" "channel_token_state" NOT NULL DEFAULT 'connected',
    "last_error" VARCHAR(500),
    "daily_upload_cap" INTEGER,
    "active" BOOLEAN NOT NULL DEFAULT true,
    "connected_by_id" UUID,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "youtube_channels_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "youtube_channels_youtube_channel_id_key" ON "youtube_channels"("youtube_channel_id");

-- CreateIndex
CREATE UNIQUE INDEX "youtube_channels_niche_id_language_key" ON "youtube_channels"("niche_id", "language");

-- AddForeignKey
ALTER TABLE "youtube_channels" ADD CONSTRAINT "youtube_channels_niche_id_fkey" FOREIGN KEY ("niche_id") REFERENCES "niches"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "youtube_channels" ADD CONSTRAINT "youtube_channels_connected_by_id_fkey" FOREIGN KEY ("connected_by_id") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;
