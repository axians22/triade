-- "long_with_shorts" never made Shorts: it rendered a long video. It goes, and what used it becomes "long".
BEGIN;
ALTER TYPE "video_format" RENAME TO "video_format_old";
CREATE TYPE "video_format" AS ENUM ('long', 'short');
ALTER TABLE "settings" ALTER COLUMN "video_format" DROP DEFAULT;
ALTER TABLE "settings" ALTER COLUMN "video_format" TYPE "video_format"
  USING (CASE "video_format"::text WHEN 'short' THEN 'short' ELSE 'long' END)::"video_format";
ALTER TABLE "settings" ALTER COLUMN "video_format" SET DEFAULT 'long';
DROP TYPE "video_format_old";
COMMIT;
