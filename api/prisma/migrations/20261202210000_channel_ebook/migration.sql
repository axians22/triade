-- The e-book the AI writes for the product of a channel (ADR 0023): the text is kept, the PDF files are built from it.
CREATE TABLE "channel_ebooks" (
    "channel_id" UUID NOT NULL,
    "status" VARCHAR(16) NOT NULL,
    "error" VARCHAR(60),
    "brief" JSONB NOT NULL,
    "manuscript" JSONB NOT NULL,
    "done" INTEGER NOT NULL DEFAULT 0,
    "total" INTEGER NOT NULL,
    "pages" INTEGER,
    "approved_at" TIMESTAMPTZ(3),
    "started_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "finished_at" TIMESTAMPTZ(3),
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "channel_ebooks_pkey" PRIMARY KEY ("channel_id")
);

ALTER TABLE "channel_ebooks" ADD CONSTRAINT "channel_ebooks_channel_id_fkey" FOREIGN KEY ("channel_id") REFERENCES "youtube_channels"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- One e-book is written at a time (the free AI limits are shared with the video scripts): a second start fails here (409).
CREATE UNIQUE INDEX "channel_ebooks_one_writing" ON "channel_ebooks" ((true)) WHERE "status" = 'WRITING';
