-- One thing called "channel" (ADR 0030): niche, YouTube connection and versioned content become one row with one text.
-- Nothing is dropped from a niche: one without a YouTube row becomes a channel without an account.

-- All or nothing: this one moves data.
BEGIN;

CREATE TABLE "channels" (
    "id" UUID NOT NULL,
    "name" VARCHAR(100) NOT NULL,
    "language" VARCHAR(16) NOT NULL,
    "about" TEXT NOT NULL DEFAULT '',
    "duration_min_minutes" INTEGER NOT NULL,
    "duration_max_minutes" INTEGER NOT NULL,
    "youtube_channel_id" VARCHAR(64),
    "youtube_title" VARCHAR(200),
    "access_ciphertext" BYTEA,
    "access_iv" BYTEA,
    "access_auth_tag" BYTEA,
    "access_expires_at" TIMESTAMPTZ(3),
    "refresh_ciphertext" BYTEA,
    "refresh_iv" BYTEA,
    "refresh_auth_tag" BYTEA,
    "key_version" INTEGER NOT NULL DEFAULT 1,
    "connected_at" TIMESTAMPTZ(3),
    "expires_at" TIMESTAMPTZ(3),
    "token_state" "channel_token_state" NOT NULL DEFAULT 'connected',
    "last_error" VARCHAR(500),
    "daily_upload_cap" INTEGER,
    "identity" JSONB,
    "voice_name" VARCHAR(100),
    "active" BOOLEAN NOT NULL DEFAULT true,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,
    CONSTRAINT "channels_pkey" PRIMARY KEY ("id")
);

-- The text of every content version: the prompt it was written from or, when empty, its fields.
CREATE TEMPORARY TABLE "north_text" ON COMMIT DROP AS
SELECT n."id", n."niche_id", n."version", n."duration_min_minutes", n."duration_max_minutes",
  CASE WHEN btrim(n."prompt") <> '' THEN n."prompt" ELSE concat_ws(E'\n',
    'Narrator: ' || n."narrator",
    'Central theme: ' || n."central_theme",
    'Promise: ' || n."promise",
    'Structure: ' || n."structure",
    'Tone and vocabulary: ' || n."tone_and_vocabulary",
    'Audience: ' || n."audience",
    'Forbidden topics: ' || nullif(array_to_string(n."forbidden_topics", '; '), ''),
    'Closing call: ' || nullif(n."closing_call", ''),
    'Openings that alternate between videos: ' || (
      SELECT string_agg(o, '; ') FROM jsonb_array_elements_text(
        CASE WHEN jsonb_typeof(n."variations" -> 'openings') = 'array' THEN n."variations" -> 'openings' ELSE '[]'::jsonb END) AS o)
  ) END AS "about"
FROM "niche_norths" n;

-- Where each niche goes: the id of its YouTube row (its tokens are bound to it) or, without one, its own.
CREATE TEMPORARY TABLE "merge" ON COMMIT DROP AS
SELECT coalesce(y."id", n."id") AS "id", n."id" AS "niche_id",
  coalesce(y."language", (
    SELECT CASE k."language" WHEN 'pt' THEN 'pt-BR' ELSE k."language" END
    FROM "niche_candidates" k WHERE k."created_niche_id" = n."id" ORDER BY k."created_at" DESC, k."id" LIMIT 1
  ), 'en') AS "language"
FROM "niches" n LEFT JOIN "youtube_channels" y ON y."niche_id" = n."id";

INSERT INTO "channels" ("id", "name", "language", "about", "duration_min_minutes", "duration_max_minutes",
  "youtube_channel_id", "youtube_title", "access_ciphertext", "access_iv", "access_auth_tag", "access_expires_at",
  "refresh_ciphertext", "refresh_iv", "refresh_auth_tag", "key_version", "connected_at", "expires_at", "token_state",
  "last_error", "daily_upload_cap", "identity", "voice_name", "active", "created_at", "updated_at")
SELECT m."id", n."name", m."language", coalesce(t."about", ''),
  coalesce(t."duration_min_minutes", (SELECT CASE WHEN s."video_format" = 'short' THEN 1 ELSE s."long_min_minutes" END FROM "settings" s LIMIT 1), 1),
  coalesce(t."duration_max_minutes", (SELECT CASE WHEN s."video_format" = 'short' THEN 1 ELSE s."long_max_minutes" END FROM "settings" s LIMIT 1), 1),
  y."youtube_channel_id", CASE WHEN y."youtube_channel_id" IS NOT NULL THEN y."title" END,
  y."access_ciphertext", y."access_iv", y."access_auth_tag", y."access_expires_at",
  y."refresh_ciphertext", y."refresh_iv", y."refresh_auth_tag", coalesce(y."key_version", 1), y."connected_at", y."expires_at",
  coalesce(y."token_state", 'connected'), y."last_error", y."daily_upload_cap", y."identity", y."voice_name",
  coalesce(y."active", true), least(n."created_at", y."created_at"), coalesce(y."updated_at", CURRENT_TIMESTAMP)
FROM "merge" m
JOIN "niches" n ON n."id" = m."niche_id"
LEFT JOIN "youtube_channels" y ON y."id" = m."id"
LEFT JOIN LATERAL (SELECT * FROM "north_text" x WHERE x."niche_id" = n."id" ORDER BY x."version" DESC LIMIT 1) t ON true;

CREATE UNIQUE INDEX "channels_youtube_channel_id_key" ON "channels"("youtube_channel_id");
ALTER TABLE "channels" ADD CONSTRAINT "channels_account_all_or_none"
  CHECK (num_nulls("youtube_channel_id", "connected_at", "expires_at") IN (0, 3));

-- Videos keep a copy of the text and the length they were asked for with.
ALTER TABLE "videos" RENAME COLUMN "theme" TO "topic";
ALTER TABLE "videos" ADD COLUMN "channel_about" TEXT, ADD COLUMN "duration_min_minutes" INTEGER, ADD COLUMN "duration_max_minutes" INTEGER;
UPDATE "videos" v SET "channel_about" = t."about", "duration_min_minutes" = t."duration_min_minutes", "duration_max_minutes" = t."duration_max_minutes"
FROM "north_text" t WHERE t."id" = v."niche_north_version_id";
ALTER TABLE "videos" ALTER COLUMN "channel_about" SET NOT NULL, ALTER COLUMN "duration_min_minutes" SET NOT NULL, ALTER COLUMN "duration_max_minutes" SET NOT NULL;
ALTER TABLE "videos" DROP COLUMN "niche_north_version_id";
ALTER TABLE "videos" DROP CONSTRAINT "videos_channel_id_fkey";
ALTER TABLE "videos" ADD CONSTRAINT "videos_channel_id_fkey" FOREIGN KEY ("channel_id") REFERENCES "channels"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

ALTER TABLE "video_ideas" RENAME COLUMN "theme" TO "topic";
ALTER TABLE "video_ideas" DROP CONSTRAINT "video_ideas_channel_id_fkey";
ALTER TABLE "video_ideas" ADD CONSTRAINT "video_ideas_channel_id_fkey" FOREIGN KEY ("channel_id") REFERENCES "channels"("id") ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE "channel_photos" DROP CONSTRAINT "channel_photos_channel_id_fkey";
ALTER TABLE "channel_photos" ADD CONSTRAINT "channel_photos_channel_id_fkey" FOREIGN KEY ("channel_id") REFERENCES "channels"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- A niche's candidates follow it to its channel: the one in their language, when it had more than one.
ALTER TABLE "niche_candidates" DROP CONSTRAINT "niche_candidates_created_niche_id_fkey";
ALTER TABLE "niche_candidates" RENAME COLUMN "created_niche_id" TO "created_channel_id";
UPDATE "niche_candidates" k SET "created_channel_id" = (
  SELECT m."id" FROM "merge" m WHERE m."niche_id" = k."created_channel_id"
  ORDER BY (split_part(m."language", '-', 1) = k."language") DESC, m."id" LIMIT 1
) WHERE k."created_channel_id" IS NOT NULL;
ALTER TABLE "niche_candidates" ADD CONSTRAINT "niche_candidates_created_channel_id_fkey" FOREIGN KEY ("created_channel_id") REFERENCES "channels"("id") ON DELETE SET NULL ON UPDATE CASCADE;

UPDATE "discovery_runs" SET "trigger" = 'channel' WHERE "trigger" = 'niche';

DROP TABLE "youtube_channels";
DROP TABLE "niche_norths";
DROP TABLE "niches";

COMMIT;
