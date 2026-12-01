-- CreateTable
CREATE TABLE "google_client" (
    "id" INTEGER NOT NULL DEFAULT 1,
    "client_id" VARCHAR(300) NOT NULL,
    "secret_ciphertext" BYTEA NOT NULL,
    "secret_iv" BYTEA NOT NULL,
    "secret_auth_tag" BYTEA NOT NULL,
    "key_version" INTEGER NOT NULL,
    "secret_last4" VARCHAR(4) NOT NULL,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "google_client_pkey" PRIMARY KEY ("id")
);
