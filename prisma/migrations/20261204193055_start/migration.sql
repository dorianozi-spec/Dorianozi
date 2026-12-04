-- CreateEnum
CREATE TYPE "Rolle" AS ENUM ('ADMIN', 'BUERO', 'MONTEUR');

-- CreateEnum
CREATE TYPE "KundenTyp" AS ENUM ('PRIVAT', 'GEWERBE');

-- CreateEnum
CREATE TYPE "AnlagenArt" AS ENUM ('KLIMA', 'KAELTE', 'WAERMEPUMPE');

-- CreateTable
CREATE TABLE "Benutzer" (
    "id" TEXT NOT NULL,
    "email" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "rolle" "Rolle" NOT NULL DEFAULT 'MONTEUR',
    "passwortHash" TEXT NOT NULL,
    "totpSecret" TEXT,
    "totpAktiv" BOOLEAN NOT NULL DEFAULT false,
    "aktiv" BOOLEAN NOT NULL DEFAULT true,
    "fehlversuche" INTEGER NOT NULL DEFAULT 0,
    "gesperrtBis" TIMESTAMP(3),
    "erstelltAm" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "Benutzer_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Sitzung" (
    "id" TEXT NOT NULL,
    "tokenHash" TEXT NOT NULL,
    "benutzerId" TEXT NOT NULL,
    "zweiFaktorOk" BOOLEAN NOT NULL DEFAULT false,
    "laeuftAbAm" TIMESTAMP(3) NOT NULL,
    "erstelltAm" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "Sitzung_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Kunde" (
    "id" TEXT NOT NULL,
    "kundennummer" SERIAL NOT NULL,
    "typ" "KundenTyp" NOT NULL DEFAULT 'GEWERBE',
    "firma" TEXT,
    "anrede" TEXT,
    "vorname" TEXT,
    "nachname" TEXT,
    "strasse" TEXT,
    "plz" TEXT,
    "ort" TEXT,
    "email" TEXT,
    "telefon" TEXT,
    "mobil" TEXT,
    "notizen" TEXT,
    "erstelltAm" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "geaendertAm" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "Kunde_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Ansprechpartner" (
    "id" TEXT NOT NULL,
    "kundeId" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "funktion" TEXT,
    "telefon" TEXT,
    "email" TEXT,

    CONSTRAINT "Ansprechpartner_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Standort" (
    "id" TEXT NOT NULL,
    "kundeId" TEXT NOT NULL,
    "bezeichnung" TEXT NOT NULL,
    "strasse" TEXT,
    "plz" TEXT,
    "ort" TEXT,
    "kontaktVorOrt" TEXT,
    "telefonVorOrt" TEXT,
    "zugangsinfo" TEXT,
    "notizen" TEXT,
    "erstelltAm" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "geaendertAm" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "Standort_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Anlage" (
    "id" TEXT NOT NULL,
    "standortId" TEXT NOT NULL,
    "bezeichnung" TEXT NOT NULL,
    "art" "AnlagenArt" NOT NULL DEFAULT 'KLIMA',
    "hersteller" TEXT,
    "modell" TEXT,
    "seriennummer" TEXT,
    "baujahr" INTEGER,
    "inbetriebnahme" TIMESTAMP(3),
    "kaeltemittel" TEXT,
    "fuellmengeKg" DOUBLE PRECISION,
    "hermetisch" BOOLEAN NOT NULL DEFAULT false,
    "leckageerkennung" BOOLEAN NOT NULL DEFAULT false,
    "letzteDichtheitspruefung" TIMESTAMP(3),
    "letzteWartung" TIMESTAMP(3),
    "wartungsintervallMonate" INTEGER NOT NULL DEFAULT 12,
    "notizen" TEXT,
    "erstelltAm" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "geaendertAm" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "Anlage_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Protokoll" (
    "id" TEXT NOT NULL,
    "benutzerId" TEXT,
    "aktion" TEXT NOT NULL,
    "objekt" TEXT NOT NULL,
    "objektId" TEXT,
    "details" TEXT,
    "zeitpunkt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "Protokoll_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "Benutzer_email_key" ON "Benutzer"("email");

-- CreateIndex
CREATE UNIQUE INDEX "Sitzung_tokenHash_key" ON "Sitzung"("tokenHash");

-- CreateIndex
CREATE INDEX "Sitzung_benutzerId_idx" ON "Sitzung"("benutzerId");

-- CreateIndex
CREATE UNIQUE INDEX "Kunde_kundennummer_key" ON "Kunde"("kundennummer");

-- CreateIndex
CREATE INDEX "Kunde_nachname_idx" ON "Kunde"("nachname");

-- CreateIndex
CREATE INDEX "Kunde_firma_idx" ON "Kunde"("firma");

-- CreateIndex
CREATE INDEX "Ansprechpartner_kundeId_idx" ON "Ansprechpartner"("kundeId");

-- CreateIndex
CREATE INDEX "Standort_kundeId_idx" ON "Standort"("kundeId");

-- CreateIndex
CREATE INDEX "Anlage_standortId_idx" ON "Anlage"("standortId");

-- CreateIndex
CREATE INDEX "Protokoll_zeitpunkt_idx" ON "Protokoll"("zeitpunkt");

-- AddForeignKey
ALTER TABLE "Sitzung" ADD CONSTRAINT "Sitzung_benutzerId_fkey" FOREIGN KEY ("benutzerId") REFERENCES "Benutzer"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Ansprechpartner" ADD CONSTRAINT "Ansprechpartner_kundeId_fkey" FOREIGN KEY ("kundeId") REFERENCES "Kunde"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Standort" ADD CONSTRAINT "Standort_kundeId_fkey" FOREIGN KEY ("kundeId") REFERENCES "Kunde"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Anlage" ADD CONSTRAINT "Anlage_standortId_fkey" FOREIGN KEY ("standortId") REFERENCES "Standort"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Protokoll" ADD CONSTRAINT "Protokoll_benutzerId_fkey" FOREIGN KEY ("benutzerId") REFERENCES "Benutzer"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- Kundennummern beginnen bei 10001
ALTER SEQUENCE "Kunde_kundennummer_seq" RESTART WITH 10001;
