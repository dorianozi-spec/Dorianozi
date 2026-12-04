-- CreateEnum
CREATE TYPE "Quelle" AS ENUM ('EMAIL', 'WHATSAPP', 'TELEFON', 'MANUELL');

-- CreateEnum
CREATE TYPE "EingangStatus" AS ENUM ('NEU', 'ERLEDIGT');

-- CreateEnum
CREATE TYPE "Richtung" AS ENUM ('EIN', 'AUS');

-- CreateTable
CREATE TABLE "Posteingang" (
    "id" TEXT NOT NULL,
    "quelle" "Quelle" NOT NULL,
    "externeId" TEXT,
    "von" TEXT NOT NULL,
    "betreff" TEXT,
    "text" TEXT,
    "kategorie" TEXT,
    "zusammenfassung" TEXT,
    "vorschlag" TEXT,
    "dringend" BOOLEAN NOT NULL DEFAULT false,
    "kundeId" TEXT,
    "anhaenge" JSONB,
    "status" "EingangStatus" NOT NULL DEFAULT 'NEU',
    "empfangenAm" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "erstelltAm" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "Posteingang_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Anruf" (
    "id" TEXT NOT NULL,
    "zeit" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "richtung" "Richtung" NOT NULL DEFAULT 'EIN',
    "nummer" TEXT,
    "name" TEXT,
    "kundeId" TEXT,
    "dauerSek" INTEGER,
    "notiz" TEXT,
    "zusammenfassung" TEXT,
    "transkript" TEXT,
    "rueckruf" BOOLEAN NOT NULL DEFAULT false,
    "erledigt" BOOLEAN NOT NULL DEFAULT false,
    "quelle" TEXT NOT NULL DEFAULT 'manuell',
    "externeId" TEXT,
    "benutzerId" TEXT,
    "erstelltAm" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "Anruf_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "Posteingang_externeId_key" ON "Posteingang"("externeId");

-- CreateIndex
CREATE INDEX "Posteingang_status_empfangenAm_idx" ON "Posteingang"("status", "empfangenAm");

-- CreateIndex
CREATE UNIQUE INDEX "Anruf_externeId_key" ON "Anruf"("externeId");

-- CreateIndex
CREATE INDEX "Anruf_zeit_idx" ON "Anruf"("zeit");
