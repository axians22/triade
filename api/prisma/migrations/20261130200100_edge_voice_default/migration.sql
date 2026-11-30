-- No Kokoro server ships with the compose files: Edge TTS is the default voice.
ALTER TABLE "settings" ALTER COLUMN "voice_provider" SET DEFAULT 'edge',
ALTER COLUMN "voice_name" SET DEFAULT 'en-US-AriaNeural';

-- Settings still on the untouched Kokoro default would fail every render.
UPDATE "settings" SET "voice_provider" = 'edge', "voice_name" = 'en-US-AriaNeural'
WHERE "voice_provider" = 'kokoro' AND "voice_name" = 'af_heart';
