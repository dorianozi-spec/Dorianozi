-- CreateEnum
CREATE TYPE "FahrtPruefung" AS ENUM ('OFFEN', 'DIENSTLICH', 'PRIVAT', 'OK');

-- CreateEnum
CREATE TYPE "TankPruefung" AS ENUM ('OK', 'AUFFAELLIG', 'GEKLAERT');

-- AlterTable
ALTER TABLE "Anruf" ADD COLUMN     "erledigtAm" TIMESTAMP(3);

-- AlterTable
ALTER TABLE "Einsatz" ADD COLUMN     "abgeschlossenAm" TIMESTAMP(3),
ADD COLUMN     "bewertung" INTEGER,
ADD COLUMN     "bewertungText" TEXT,
ADD COLUMN     "protokolle" "ProtokollTyp"[] DEFAULT ARRAY[]::"ProtokollTyp"[],
ADD COLUMN     "unterschriftKunde" TEXT,
ADD COLUMN     "unterzeichner" TEXT;

-- AlterTable
ALTER TABLE "Fahrzeug" ADD COLUMN     "gpsGeraet" TEXT,
ADD COLUMN     "kraftstoff" TEXT,
ADD COLUMN     "tankLiter" INTEGER,
ADD COLUMN     "tankkarte" TEXT;

-- AlterTable
ALTER TABLE "Posteingang" ADD COLUMN     "beantwortetAm" TIMESTAMP(3);

-- AlterTable
ALTER TABLE "Protokolleintrag" ADD COLUMN     "einsatzId" TEXT;

-- CreateTable
CREATE TABLE "FahrzeugPosition" (
    "id" TEXT NOT NULL,
    "fahrzeugId" TEXT NOT NULL,
    "zeit" TIMESTAMP(3) NOT NULL,
    "lat" DOUBLE PRECISION NOT NULL,
    "lon" DOUBLE PRECISION NOT NULL,
    "zuendung" BOOLEAN,
    "kmh" DOUBLE PRECISION,
    "kmGesamt" DOUBLE PRECISION,

    CONSTRAINT "FahrzeugPosition_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Fahrt" (
    "id" TEXT NOT NULL,
    "fahrzeugId" TEXT NOT NULL,
    "beginn" TIMESTAMP(3) NOT NULL,
    "ende" TIMESTAMP(3),
    "startLat" DOUBLE PRECISION,
    "startLon" DOUBLE PRECISION,
    "zielLat" DOUBLE PRECISION,
    "zielLon" DOUBLE PRECISION,
    "km" DOUBLE PRECISION,
    "ausserhalb" BOOLEAN NOT NULL DEFAULT false,
    "pruefung" "FahrtPruefung" NOT NULL DEFAULT 'OK',
    "grund" TEXT,
    "geprueftVon" TEXT,
    "externeId" TEXT,

    CONSTRAINT "Fahrt_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Tankvorgang" (
    "id" TEXT NOT NULL,
    "fahrzeugId" TEXT,
    "karte" TEXT,
    "zeit" TIMESTAMP(3) NOT NULL,
    "station" TEXT,
    "ort" TEXT,
    "produkt" TEXT,
    "liter" DOUBLE PRECISION,
    "betrag" DOUBLE PRECISION,
    "kmStand" INTEGER,
    "hinweise" TEXT[] DEFAULT ARRAY[]::TEXT[],
    "pruefung" "TankPruefung" NOT NULL DEFAULT 'OK',
    "notiz" TEXT,
    "schluessel" TEXT NOT NULL,
    "importiertAm" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "Tankvorgang_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "FahrzeugPosition_fahrzeugId_zeit_idx" ON "FahrzeugPosition"("fahrzeugId", "zeit");

-- CreateIndex
CREATE INDEX "FahrzeugPosition_zeit_idx" ON "FahrzeugPosition"("zeit");

-- CreateIndex
CREATE UNIQUE INDEX "Fahrt_externeId_key" ON "Fahrt"("externeId");

-- CreateIndex
CREATE INDEX "Fahrt_fahrzeugId_beginn_idx" ON "Fahrt"("fahrzeugId", "beginn");

-- CreateIndex
CREATE INDEX "Fahrt_pruefung_idx" ON "Fahrt"("pruefung");

-- CreateIndex
CREATE UNIQUE INDEX "Tankvorgang_schluessel_key" ON "Tankvorgang"("schluessel");

-- CreateIndex
CREATE INDEX "Tankvorgang_zeit_idx" ON "Tankvorgang"("zeit");

-- CreateIndex
CREATE INDEX "Tankvorgang_pruefung_idx" ON "Tankvorgang"("pruefung");

-- CreateIndex
CREATE INDEX "Einsatz_abgeschlossenAm_idx" ON "Einsatz"("abgeschlossenAm");

-- CreateIndex
CREATE UNIQUE INDEX "Fahrzeug_gpsGeraet_key" ON "Fahrzeug"("gpsGeraet");

-- CreateIndex
CREATE INDEX "Protokolleintrag_einsatzId_idx" ON "Protokolleintrag"("einsatzId");

-- AddForeignKey
ALTER TABLE "FahrzeugPosition" ADD CONSTRAINT "FahrzeugPosition_fahrzeugId_fkey" FOREIGN KEY ("fahrzeugId") REFERENCES "Fahrzeug"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Fahrt" ADD CONSTRAINT "Fahrt_fahrzeugId_fkey" FOREIGN KEY ("fahrzeugId") REFERENCES "Fahrzeug"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Tankvorgang" ADD CONSTRAINT "Tankvorgang_fahrzeugId_fkey" FOREIGN KEY ("fahrzeugId") REFERENCES "Fahrzeug"("id") ON DELETE SET NULL ON UPDATE CASCADE;


-- Bestehende erledigte Vorgänge: Antwortzeit unbekannt → Empfangszeit übernehmen, damit die Statistik nicht verfälscht wird
UPDATE "Posteingang" SET "beantwortetAm" = "empfangenAm" WHERE "status" = 'ERLEDIGT' AND "beantwortetAm" IS NULL;
UPDATE "Anruf" SET "erledigtAm" = "zeit" WHERE "status" = 'ERLEDIGT' AND "erledigtAm" IS NULL;
