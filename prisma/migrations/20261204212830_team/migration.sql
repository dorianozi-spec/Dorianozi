-- CreateEnum
CREATE TYPE "EreignisArt" AS ENUM ('VERTRAG', 'LOHN', 'SCHULUNG', 'GESPRAECH', 'ABMAHNUNG', 'SONSTIGES');

-- CreateEnum
CREATE TYPE "AbwesenheitArt" AS ENUM ('URLAUB', 'KRANK', 'SCHULUNG', 'BERUFSSCHULE', 'SONSTIGES');

-- CreateEnum
CREATE TYPE "EinsatzArt" AS ENUM ('WARTUNG', 'DICHTHEIT', 'REPARATUR', 'MONTAGE', 'NOTDIENST', 'BESICHTIGUNG', 'SONSTIGES');

-- CreateEnum
CREATE TYPE "Besitzart" AS ENUM ('KAUF', 'LEASING', 'FINANZIERUNG', 'MIETE');

-- CreateTable
CREATE TABLE "Mitarbeiter" (
    "id" TEXT NOT NULL,
    "benutzerId" TEXT,
    "vorname" TEXT NOT NULL,
    "nachname" TEXT NOT NULL,
    "position" TEXT,
    "farbe" TEXT NOT NULL DEFAULT '#0077d6',
    "aktiv" BOOLEAN NOT NULL DEFAULT true,
    "eintritt" TIMESTAMP(3),
    "austritt" TIMESTAMP(3),
    "probezeitBis" TIMESTAMP(3),
    "geburtstag" TIMESTAMP(3),
    "wochenstunden" DOUBLE PRECISION,
    "urlaubstage" INTEGER NOT NULL DEFAULT 30,
    "fuehrerschein" TEXT,
    "kleidergroesse" TEXT,
    "schuhgroesse" TEXT,
    "sachkunde" TEXT,
    "adresse" TEXT,
    "telefon" TEXT,
    "email" TEXT,
    "notfallkontakt" TEXT,
    "familie" TEXT,
    "steuerSv" TEXT,
    "bank" TEXT,
    "lohn" TEXT,
    "notizen" TEXT,
    "erstelltAm" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "geaendertAm" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "Mitarbeiter_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "PersonalEreignis" (
    "id" TEXT NOT NULL,
    "mitarbeiterId" TEXT NOT NULL,
    "datum" TIMESTAMP(3) NOT NULL,
    "art" "EreignisArt" NOT NULL,
    "text" TEXT NOT NULL,
    "erstelltAm" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "PersonalEreignis_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Abwesenheit" (
    "id" TEXT NOT NULL,
    "mitarbeiterId" TEXT NOT NULL,
    "art" "AbwesenheitArt" NOT NULL,
    "von" TIMESTAMP(3) NOT NULL,
    "bis" TIMESTAMP(3) NOT NULL,
    "tage" DOUBLE PRECISION NOT NULL,
    "notiz" TEXT,
    "erstelltAm" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "Abwesenheit_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Ausruestung" (
    "id" TEXT NOT NULL,
    "mitarbeiterId" TEXT NOT NULL,
    "gegenstand" TEXT NOT NULL,
    "seriennummer" TEXT,
    "ausgegebenAm" TIMESTAMP(3) NOT NULL,
    "zurueckAm" TIMESTAMP(3),
    "notiz" TEXT,

    CONSTRAINT "Ausruestung_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Einsatz" (
    "id" TEXT NOT NULL,
    "titel" TEXT NOT NULL,
    "art" "EinsatzArt" NOT NULL DEFAULT 'WARTUNG',
    "beginn" TIMESTAMP(3) NOT NULL,
    "ende" TIMESTAMP(3) NOT NULL,
    "standortId" TEXT,
    "anlageId" TEXT,
    "fahrzeugId" TEXT,
    "notiz" TEXT,
    "erledigt" BOOLEAN NOT NULL DEFAULT false,
    "erstelltAm" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "Einsatz_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Fahrzeug" (
    "id" TEXT NOT NULL,
    "kennzeichen" TEXT NOT NULL,
    "marke" TEXT,
    "modell" TEXT,
    "typ" TEXT,
    "fin" TEXT,
    "erstzulassung" TIMESTAMP(3),
    "besitzart" "Besitzart" NOT NULL DEFAULT 'KAUF',
    "rateMonat" DOUBLE PRECISION,
    "vertragEnde" TIMESTAMP(3),
    "geber" TEXT,
    "kmStand" INTEGER,
    "kmStandAm" TIMESTAMP(3),
    "tuevBis" TIMESTAMP(3),
    "uvvBis" TIMESTAMP(3),
    "serviceFaellig" TIMESTAMP(3),
    "serviceKm" INTEGER,
    "reifen" TEXT,
    "mitarbeiterId" TEXT,
    "aktiv" BOOLEAN NOT NULL DEFAULT true,
    "notizen" TEXT,
    "erstelltAm" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "geaendertAm" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "Fahrzeug_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Versicherung" (
    "id" TEXT NOT NULL,
    "bezeichnung" TEXT NOT NULL,
    "art" TEXT,
    "gesellschaft" TEXT,
    "policeNr" TEXT,
    "beitrag" DOUBLE PRECISION,
    "zahlweise" TEXT NOT NULL DEFAULT 'jährlich',
    "beginn" TIMESTAMP(3),
    "ablauf" TIMESTAMP(3),
    "kuendigungsfristMonate" INTEGER NOT NULL DEFAULT 3,
    "deckung" TEXT,
    "ansprechpartner" TEXT,
    "telefon" TEXT,
    "email" TEXT,
    "fahrzeugId" TEXT,
    "aktiv" BOOLEAN NOT NULL DEFAULT true,
    "notizen" TEXT,
    "erstelltAm" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "geaendertAm" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "Versicherung_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "_EinsatzToMitarbeiter" (
    "A" TEXT NOT NULL,
    "B" TEXT NOT NULL,

    CONSTRAINT "_EinsatzToMitarbeiter_AB_pkey" PRIMARY KEY ("A","B")
);

-- CreateIndex
CREATE UNIQUE INDEX "Mitarbeiter_benutzerId_key" ON "Mitarbeiter"("benutzerId");

-- CreateIndex
CREATE INDEX "PersonalEreignis_mitarbeiterId_idx" ON "PersonalEreignis"("mitarbeiterId");

-- CreateIndex
CREATE INDEX "Abwesenheit_mitarbeiterId_idx" ON "Abwesenheit"("mitarbeiterId");

-- CreateIndex
CREATE INDEX "Abwesenheit_von_bis_idx" ON "Abwesenheit"("von", "bis");

-- CreateIndex
CREATE INDEX "Ausruestung_mitarbeiterId_idx" ON "Ausruestung"("mitarbeiterId");

-- CreateIndex
CREATE INDEX "Einsatz_beginn_idx" ON "Einsatz"("beginn");

-- CreateIndex
CREATE UNIQUE INDEX "Fahrzeug_kennzeichen_key" ON "Fahrzeug"("kennzeichen");

-- CreateIndex
CREATE INDEX "_EinsatzToMitarbeiter_B_index" ON "_EinsatzToMitarbeiter"("B");

-- AddForeignKey
ALTER TABLE "Mitarbeiter" ADD CONSTRAINT "Mitarbeiter_benutzerId_fkey" FOREIGN KEY ("benutzerId") REFERENCES "Benutzer"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "PersonalEreignis" ADD CONSTRAINT "PersonalEreignis_mitarbeiterId_fkey" FOREIGN KEY ("mitarbeiterId") REFERENCES "Mitarbeiter"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Abwesenheit" ADD CONSTRAINT "Abwesenheit_mitarbeiterId_fkey" FOREIGN KEY ("mitarbeiterId") REFERENCES "Mitarbeiter"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Ausruestung" ADD CONSTRAINT "Ausruestung_mitarbeiterId_fkey" FOREIGN KEY ("mitarbeiterId") REFERENCES "Mitarbeiter"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Einsatz" ADD CONSTRAINT "Einsatz_standortId_fkey" FOREIGN KEY ("standortId") REFERENCES "Standort"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Einsatz" ADD CONSTRAINT "Einsatz_anlageId_fkey" FOREIGN KEY ("anlageId") REFERENCES "Anlage"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Einsatz" ADD CONSTRAINT "Einsatz_fahrzeugId_fkey" FOREIGN KEY ("fahrzeugId") REFERENCES "Fahrzeug"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Fahrzeug" ADD CONSTRAINT "Fahrzeug_mitarbeiterId_fkey" FOREIGN KEY ("mitarbeiterId") REFERENCES "Mitarbeiter"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Versicherung" ADD CONSTRAINT "Versicherung_fahrzeugId_fkey" FOREIGN KEY ("fahrzeugId") REFERENCES "Fahrzeug"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "_EinsatzToMitarbeiter" ADD CONSTRAINT "_EinsatzToMitarbeiter_A_fkey" FOREIGN KEY ("A") REFERENCES "Einsatz"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "_EinsatzToMitarbeiter" ADD CONSTRAINT "_EinsatzToMitarbeiter_B_fkey" FOREIGN KEY ("B") REFERENCES "Mitarbeiter"("id") ON DELETE CASCADE ON UPDATE CASCADE;
