-- The name of the channel in the panel and the name of its public page; null falls back to the YouTube title.
ALTER TABLE "youtube_channels" ADD COLUMN "display_name" VARCHAR(100), ADD COLUMN "page_name" VARCHAR(100);
