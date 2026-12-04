-- CreateEnum
CREATE TYPE "ProjektStatus" AS ENUM ('ANFRAGE', 'ANGEBOT', 'AUFTRAG', 'IN_ARBEIT', 'ERLEDIGT', 'ABGERECHNET', 'VERLOREN');

-- CreateEnum
CREATE TYPE "BelegArt" AS ENUM ('ANGEBOT', 'RECHNUNG', 'ABSCHLAG', 'SCHLUSS');

-- CreateEnum
CREATE TYPE "BelegStatus" AS ENUM ('ENTWURF', 'OFFEN', 'ANGENOMMEN', 'ABGELEHNT', 'BEZAHLT', 'STORNIERT');

-- CreateEnum
CREATE TYPE "PositionArt" AS ENUM ('MATERIAL', 'LOHN', 'PAUSCHAL', 'TEXT');

-- CreateEnum
CREATE TYPE "ZeitArt" AS ENUM ('ARBEIT', 'FAHRT', 'BUERO');

-- AlterTable
ALTER TABLE "Einsatz" ADD COLUMN     "projektId" TEXT;

-- AlterTable
ALTER TABLE "Material" ADD COLUMN     "artikelNr" TEXT,
ADD COLUMN     "ekPreis" DOUBLE PRECISION,
ADD COLUMN     "vkPreis" DOUBLE PRECISION;

-- CreateTable
CREATE TABLE "Einstellung" (
    "schluessel" TEXT NOT NULL,
    "wert" JSONB NOT NULL,
    "geaendertAm" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "Einstellung_pkey" PRIMARY KEY ("schluessel")
);

-- CreateTable
CREATE TABLE "Projekt" (
    "id" TEXT NOT NULL,
    "nummer" SERIAL NOT NULL,
    "titel" TEXT NOT NULL,
    "kundeId" TEXT NOT NULL,
    "standortId" TEXT,
    "status" "ProjektStatus" NOT NULL DEFAULT 'ANFRAGE',
    "beschreibung" TEXT,
    "erstelltAm" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "geaendertAm" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "Projekt_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Beleg" (
    "id" TEXT NOT NULL,
    "art" "BelegArt" NOT NULL,
    "nummer" TEXT,
    "kundeId" TEXT NOT NULL,
    "projektId" TEXT,
    "vorlageId" TEXT,
    "status" "BelegStatus" NOT NULL DEFAULT 'ENTWURF',
    "datum" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "leistungVon" TIMESTAMP(3),
    "leistungBis" TIMESTAMP(3),
    "gueltigBis" TIMESTAMP(3),
    "faelligAm" TIMESTAMP(3),
    "betreff" TEXT NOT NULL,
    "einleitung" TEXT,
    "schluss" TEXT,
    "mwstSatz" DOUBLE PRECISION NOT NULL DEFAULT 19,
    "rabattProzent" DOUBLE PRECISION NOT NULL DEFAULT 0,
    "abschlagProzent" DOUBLE PRECISION,
    "netto" DOUBLE PRECISION NOT NULL DEFAULT 0,
    "mwst" DOUBLE PRECISION NOT NULL DEFAULT 0,
    "brutto" DOUBLE PRECISION NOT NULL DEFAULT 0,
    "lohnBrutto" DOUBLE PRECISION NOT NULL DEFAULT 0,
    "bezahltAm" TIMESTAMP(3),
    "bezahltBetrag" DOUBLE PRECISION,
    "mahnstufe" INTEGER NOT NULL DEFAULT 0,
    "erstelltAm" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "geaendertAm" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "Beleg_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "BelegPosition" (
    "id" TEXT NOT NULL,
    "belegId" TEXT NOT NULL,
    "reihenfolge" INTEGER NOT NULL,
    "art" "PositionArt" NOT NULL DEFAULT 'MATERIAL',
    "bezeichnung" TEXT NOT NULL,
    "beschreibung" TEXT,
    "menge" DOUBLE PRECISION NOT NULL DEFAULT 1,
    "einheit" TEXT NOT NULL DEFAULT 'Stk.',
    "ekPreis" DOUBLE PRECISION,
    "einzelpreis" DOUBLE PRECISION NOT NULL DEFAULT 0,
    "alternativ" BOOLEAN NOT NULL DEFAULT false,
    "materialId" TEXT,

    CONSTRAINT "BelegPosition_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Zeiteintrag" (
    "id" TEXT NOT NULL,
    "mitarbeiterId" TEXT NOT NULL,
    "beginn" TIMESTAMP(3) NOT NULL,
    "ende" TIMESTAMP(3),
    "pauseMin" INTEGER NOT NULL DEFAULT 0,
    "art" "ZeitArt" NOT NULL DEFAULT 'ARBEIT',
    "projektId" TEXT,
    "einsatzId" TEXT,
    "notiz" TEXT,
    "erstelltAm" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "Zeiteintrag_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Ausgabe" (
    "id" TEXT NOT NULL,
    "datum" TIMESTAMP(3) NOT NULL,
    "lieferant" TEXT NOT NULL,
    "rechnungsNr" TEXT,
    "kategorie" TEXT NOT NULL DEFAULT 'Material',
    "netto" DOUBLE PRECISION NOT NULL,
    "mwstSatz" DOUBLE PRECISION NOT NULL DEFAULT 19,
    "brutto" DOUBLE PRECISION NOT NULL,
    "bezahlt" BOOLEAN NOT NULL DEFAULT false,
    "bezahltAm" TIMESTAMP(3),
    "projektId" TEXT,
    "datei" TEXT,
    "notiz" TEXT,
    "exportiertAm" TIMESTAMP(3),
    "erstelltAm" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "Ausgabe_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "Projekt_nummer_key" ON "Projekt"("nummer");

-- CreateIndex
CREATE UNIQUE INDEX "Beleg_nummer_key" ON "Beleg"("nummer");

-- CreateIndex
CREATE INDEX "Beleg_kundeId_idx" ON "Beleg"("kundeId");

-- CreateIndex
CREATE INDEX "Beleg_art_status_idx" ON "Beleg"("art", "status");

-- CreateIndex
CREATE INDEX "BelegPosition_belegId_idx" ON "BelegPosition"("belegId");

-- CreateIndex
CREATE INDEX "Zeiteintrag_mitarbeiterId_beginn_idx" ON "Zeiteintrag"("mitarbeiterId", "beginn");

-- AddForeignKey
ALTER TABLE "Einsatz" ADD CONSTRAINT "Einsatz_projektId_fkey" FOREIGN KEY ("projektId") REFERENCES "Projekt"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Projekt" ADD CONSTRAINT "Projekt_kundeId_fkey" FOREIGN KEY ("kundeId") REFERENCES "Kunde"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Projekt" ADD CONSTRAINT "Projekt_standortId_fkey" FOREIGN KEY ("standortId") REFERENCES "Standort"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Beleg" ADD CONSTRAINT "Beleg_kundeId_fkey" FOREIGN KEY ("kundeId") REFERENCES "Kunde"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Beleg" ADD CONSTRAINT "Beleg_projektId_fkey" FOREIGN KEY ("projektId") REFERENCES "Projekt"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Beleg" ADD CONSTRAINT "Beleg_vorlageId_fkey" FOREIGN KEY ("vorlageId") REFERENCES "Beleg"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "BelegPosition" ADD CONSTRAINT "BelegPosition_belegId_fkey" FOREIGN KEY ("belegId") REFERENCES "Beleg"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Zeiteintrag" ADD CONSTRAINT "Zeiteintrag_mitarbeiterId_fkey" FOREIGN KEY ("mitarbeiterId") REFERENCES "Mitarbeiter"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Zeiteintrag" ADD CONSTRAINT "Zeiteintrag_projektId_fkey" FOREIGN KEY ("projektId") REFERENCES "Projekt"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Ausgabe" ADD CONSTRAINT "Ausgabe_projektId_fkey" FOREIGN KEY ("projektId") REFERENCES "Projekt"("id") ON DELETE SET NULL ON UPDATE CASCADE;
