-- Channel identity (ADR 0018): tagline, about, sign-off and colours, plus the channel's own narration voice.
ALTER TABLE "youtube_channels" ADD COLUMN "identity" JSONB;
ALTER TABLE "youtube_channels" ADD COLUMN "voice_name" VARCHAR(100);
