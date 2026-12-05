-- Videos are only made when someone asks: no schedule, no suggestions to approve, no channel name ideas.
-- A suggestion still waiting never became a video: its reference video is free to be used again.
DELETE FROM "video_ideas" WHERE "status" = 'SUGGESTED';
ALTER TABLE "video_ideas" DROP COLUMN "status", DROP COLUMN "decided_at";
DROP TYPE "video_idea_status";

ALTER TABLE "niches" DROP COLUMN "channel_name_ideas";

ALTER TABLE "settings"
  DROP COLUMN "automation_mode",
  DROP COLUMN "weekly_videos_min",
  DROP COLUMN "weekly_videos_max",
  DROP COLUMN "radar_ratio",
  DROP COLUMN "radar_max_reference_subscribers",
  DROP COLUMN "radar_candidate_ttl_days";
DROP TYPE "automation_mode";
