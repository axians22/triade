-- The public pages, the sales page and the e-book are gone from the application.
DROP TABLE "channel_ebooks";

ALTER TABLE "youtube_channels" DROP COLUMN "offers", DROP COLUMN "page_name", DROP COLUMN "public_slug", DROP COLUMN "product";

ALTER TABLE "videos" DROP COLUMN "youtube_privacy", DROP COLUMN "youtube_checked_at";
