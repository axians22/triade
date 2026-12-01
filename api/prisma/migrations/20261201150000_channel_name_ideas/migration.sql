-- AlterTable: channel name ideas of a niche, one entry per language (ADR 0016).
ALTER TABLE "niches" ADD COLUMN "channel_name_ideas" JSONB NOT NULL DEFAULT '[]';
