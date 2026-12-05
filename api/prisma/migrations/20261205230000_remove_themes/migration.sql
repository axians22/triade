-- Channels are no longer grouped under themes; every channel stays.
ALTER TABLE "niches" DROP COLUMN "theme_id";
DROP TABLE "themes";
