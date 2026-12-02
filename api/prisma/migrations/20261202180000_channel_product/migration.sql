-- The product a channel sells on its public page (ADR 0021): one JSON document, read through parseProduct.
ALTER TABLE "youtube_channels" ADD COLUMN "product" JSONB;
