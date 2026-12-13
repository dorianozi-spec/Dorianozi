-- AlterTable
ALTER TABLE "Sitzung" ADD COLUMN     "verfahren" TEXT NOT NULL DEFAULT 'passwort';

-- CreateTable
CREATE TABLE "Passkey" (
    "id" TEXT NOT NULL,
    "benutzerId" TEXT NOT NULL,
    "credentialId" TEXT NOT NULL,
    "publicKey" BYTEA NOT NULL,
    "zaehler" BIGINT NOT NULL DEFAULT 0,
    "transports" TEXT[] DEFAULT ARRAY[]::TEXT[],
    "geraeteTyp" TEXT NOT NULL,
    "gesichert" BOOLEAN NOT NULL DEFAULT false,
    "name" TEXT NOT NULL,
    "erstelltAm" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "zuletztBenutztAm" TIMESTAMP(3),

    CONSTRAINT "Passkey_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "PasskeyChallenge" (
    "id" TEXT NOT NULL,
    "challenge" TEXT NOT NULL,
    "zweck" TEXT NOT NULL,
    "benutzerId" TEXT,
    "sitzungId" TEXT,
    "ablaufAm" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "PasskeyChallenge_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "Passkey_credentialId_key" ON "Passkey"("credentialId");

-- CreateIndex
CREATE INDEX "Passkey_benutzerId_idx" ON "Passkey"("benutzerId");

-- CreateIndex
CREATE INDEX "PasskeyChallenge_ablaufAm_idx" ON "PasskeyChallenge"("ablaufAm");

-- AddForeignKey
ALTER TABLE "Passkey" ADD CONSTRAINT "Passkey_benutzerId_fkey" FOREIGN KEY ("benutzerId") REFERENCES "Benutzer"("id") ON DELETE CASCADE ON UPDATE CASCADE;

