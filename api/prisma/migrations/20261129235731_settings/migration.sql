-- CreateEnum
CREATE TYPE "automation_mode" AS ENUM ('auto', 'suggest', 'direct');

-- CreateEnum
CREATE TYPE "video_format" AS ENUM ('long', 'short', 'long_with_shorts');

-- CreateEnum
CREATE TYPE "voice_provider" AS ENUM ('kokoro', 'edge');

-- AlterTable
ALTER TABLE "settings" ADD COLUMN     "ai_provider_order" TEXT[] DEFAULT ARRAY['gemini', 'groq', 'cerebras', 'openrouter']::TEXT[],
ADD COLUMN     "ai_timeout_seconds" INTEGER NOT NULL DEFAULT 90,
ADD COLUMN     "automation_mode" "automation_mode" NOT NULL DEFAULT 'suggest',
ADD COLUMN     "cerebras_model" TEXT NOT NULL DEFAULT 'gpt-oss-120b',
ADD COLUMN     "cloudflare_model" TEXT NOT NULL DEFAULT '@cf/qwen/qwen3.8-27b',
ADD COLUMN     "daily_upload_cap" INTEGER NOT NULL DEFAULT 3,
ADD COLUMN     "gemini_model" TEXT NOT NULL DEFAULT 'gemini-2.5-flash',
ADD COLUMN     "groq_model" TEXT NOT NULL DEFAULT 'openai/gpt-oss-120b',
ADD COLUMN     "long_max_minutes" INTEGER NOT NULL DEFAULT 25,
ADD COLUMN     "long_min_minutes" INTEGER NOT NULL DEFAULT 8,
ADD COLUMN     "nvidia_model" TEXT NOT NULL DEFAULT 'openai/gpt-oss-20b',
ADD COLUMN     "openrouter_model" TEXT NOT NULL DEFAULT 'google/gemma-4-31b-it:free',
ADD COLUMN     "radar_candidate_ttl_days" INTEGER NOT NULL DEFAULT 14,
ADD COLUMN     "radar_max_reference_subscribers" INTEGER NOT NULL DEFAULT 100000,
ADD COLUMN     "radar_ratio" DOUBLE PRECISION NOT NULL DEFAULT 3,
ADD COLUMN     "video_format" "video_format" NOT NULL DEFAULT 'long_with_shorts',
ADD COLUMN     "voice_name" TEXT NOT NULL DEFAULT 'af_heart',
ADD COLUMN     "voice_provider" "voice_provider" NOT NULL DEFAULT 'kokoro',
ADD COLUMN     "weekly_videos_max" INTEGER NOT NULL DEFAULT 3,
ADD COLUMN     "weekly_videos_min" INTEGER NOT NULL DEFAULT 2,
ADD COLUMN     "zai_model" TEXT NOT NULL DEFAULT 'glm-4.7-flash';
