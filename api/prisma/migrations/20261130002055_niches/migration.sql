-- CreateTable
CREATE TABLE "niches" (
    "id" UUID NOT NULL,
    "name" VARCHAR(100) NOT NULL,
    "slug" VARCHAR(60) NOT NULL,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "niches_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "niche_norths" (
    "id" UUID NOT NULL,
    "niche_id" UUID NOT NULL,
    "version" INTEGER NOT NULL,
    "narrator" TEXT NOT NULL,
    "central_theme" TEXT NOT NULL,
    "promise" TEXT NOT NULL,
    "structure" TEXT NOT NULL,
    "duration_min_minutes" INTEGER NOT NULL,
    "duration_max_minutes" INTEGER NOT NULL,
    "tone_and_vocabulary" TEXT NOT NULL,
    "audience" TEXT NOT NULL,
    "forbidden_topics" TEXT[],
    "closing_call" TEXT NOT NULL,
    "variations" JSONB NOT NULL,
    "created_by_id" UUID,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "niche_norths_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "niches_slug_key" ON "niches"("slug");

-- CreateIndex
CREATE UNIQUE INDEX "niche_norths_niche_id_version_key" ON "niche_norths"("niche_id", "version");

-- AddForeignKey
ALTER TABLE "niche_norths" ADD CONSTRAINT "niche_norths_niche_id_fkey" FOREIGN KEY ("niche_id") REFERENCES "niches"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "niche_norths" ADD CONSTRAINT "niche_norths_created_by_id_fkey" FOREIGN KEY ("created_by_id") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;
