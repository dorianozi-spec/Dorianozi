-- CreateEnum
CREATE TYPE "ProtokollTyp" AS ENUM ('ARBEITSBERICHT', 'WARTUNG_KLIMA', 'WARTUNG_KAELTE', 'DICHTHEIT');

-- CreateEnum
CREATE TYPE "LogbuchArt" AS ENUM ('PRUEFUNG', 'WARTUNG', 'NACHFUELLUNG', 'RUECKGEWINNUNG', 'REPARATUR', 'SONSTIGES');

-- AlterTable
ALTER TABLE "Benutzer" ADD COLUMN     "sachkundeNr" TEXT;

-- CreateTable
CREATE TABLE "Protokolleintrag" (
    "id" TEXT NOT NULL,
    "nummer" SERIAL NOT NULL,
    "typ" "ProtokollTyp" NOT NULL,
    "standortId" TEXT NOT NULL,
    "anlageId" TEXT,
    "monteurId" TEXT,
    "monteurName" TEXT NOT NULL,
    "sachkundeNr" TEXT,
    "datum" TIMESTAMP(3) NOT NULL,
    "daten" TEXT NOT NULL,
    "ergebnis" TEXT,
    "unterschriftKunde" TEXT,
    "unterschriftMonteur" TEXT,
    "unterzeichner" TEXT,
    "erstelltAm" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "Protokolleintrag_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "LogbuchEintrag" (
    "id" TEXT NOT NULL,
    "anlageId" TEXT NOT NULL,
    "datum" TIMESTAMP(3) NOT NULL,
    "art" "LogbuchArt" NOT NULL,
    "mengeKg" DOUBLE PRECISION,
    "kaeltemittel" TEXT,
    "text" TEXT NOT NULL,
    "protokollNr" INTEGER,
    "benutzerId" TEXT,
    "personName" TEXT NOT NULL,
    "sachkundeNr" TEXT,
    "erstelltAm" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "LogbuchEintrag_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "Protokolleintrag_nummer_key" ON "Protokolleintrag"("nummer");

-- CreateIndex
CREATE INDEX "Protokolleintrag_anlageId_idx" ON "Protokolleintrag"("anlageId");

-- CreateIndex
CREATE INDEX "Protokolleintrag_standortId_idx" ON "Protokolleintrag"("standortId");

-- CreateIndex
CREATE INDEX "Protokolleintrag_datum_idx" ON "Protokolleintrag"("datum");

-- CreateIndex
CREATE INDEX "LogbuchEintrag_anlageId_datum_idx" ON "LogbuchEintrag"("anlageId", "datum");

-- AddForeignKey
ALTER TABLE "Protokolleintrag" ADD CONSTRAINT "Protokolleintrag_standortId_fkey" FOREIGN KEY ("standortId") REFERENCES "Standort"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Protokolleintrag" ADD CONSTRAINT "Protokolleintrag_anlageId_fkey" FOREIGN KEY ("anlageId") REFERENCES "Anlage"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Protokolleintrag" ADD CONSTRAINT "Protokolleintrag_monteurId_fkey" FOREIGN KEY ("monteurId") REFERENCES "Benutzer"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "LogbuchEintrag" ADD CONSTRAINT "LogbuchEintrag_anlageId_fkey" FOREIGN KEY ("anlageId") REFERENCES "Anlage"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "LogbuchEintrag" ADD CONSTRAINT "LogbuchEintrag_benutzerId_fkey" FOREIGN KEY ("benutzerId") REFERENCES "Benutzer"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- Protokollnummern beginnen bei 1001
ALTER SEQUENCE "Protokolleintrag_nummer_seq" RESTART WITH 1001;
