-- Theme > channel (niche) > page (ADR 0025).
CREATE TABLE "themes" (
    "id" UUID NOT NULL,
    "name" VARCHAR(60) NOT NULL,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "themes_pkey" PRIMARY KEY ("id")
);
-- One theme per name, whatever the case.
CREATE UNIQUE INDEX "themes_name_lower_key" ON "themes" (lower("name"));

ALTER TABLE "niches" ADD COLUMN "theme_id" UUID;
ALTER TABLE "niches" ADD CONSTRAINT "niches_theme_id_fkey" FOREIGN KEY ("theme_id") REFERENCES "themes"("id") ON DELETE SET NULL ON UPDATE CASCADE;
CREATE INDEX "niches_theme_id_idx" ON "niches"("theme_id");

-- The channel's name is the niche's name now; the page keeps its own, and may sell more than one thing.
ALTER TABLE "youtube_channels" DROP COLUMN "display_name",
    ADD COLUMN "offers" JSONB NOT NULL DEFAULT '[]';
