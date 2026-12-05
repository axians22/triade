-- The panel has no sign-in any more (ADR 0029): accounts, sessions, the setup code and who did what go away.
ALTER TABLE "niche_norths" DROP COLUMN "created_by_id";
ALTER TABLE "youtube_channels" DROP COLUMN "connected_by_id";
ALTER TABLE "videos" DROP COLUMN "created_by_id";
ALTER TABLE "settings" DROP COLUMN "login_session_days";
DROP TABLE "sessions";
DROP TABLE "setup_codes";
DROP TABLE "users";
DROP TYPE "user_role";
