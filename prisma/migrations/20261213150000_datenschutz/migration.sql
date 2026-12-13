-- Datenschutz-Modul (DSGVO): nur Ergänzungen, keine bestehenden Daten werden verändert oder gelöscht.

-- CreateEnum
CREATE TYPE "ProtokollKategorie" AS ENUM ('DATEN', 'ZUGRIFF', 'EXPORT', 'SICHERHEIT', 'DATENSCHUTZ', 'SYSTEM');

-- CreateEnum
CREATE TYPE "DsArt" AS ENUM ('AUSKUNFT', 'BERICHTIGUNG', 'LOESCHUNG', 'EINSCHRAENKUNG', 'UEBERTRAGBARKEIT', 'WIDERSPRUCH', 'WIDERRUF');

-- CreateEnum
CREATE TYPE "DsStatus" AS ENUM ('OFFEN', 'IN_BEARBEITUNG', 'ERLEDIGT', 'ABGELEHNT');

-- CreateEnum
CREATE TYPE "IdentStatus" AS ENUM ('OFFEN', 'BESTAETIGT', 'ABGELEHNT');

-- CreateEnum
CREATE TYPE "VorfallRisiko" AS ENUM ('UNKLAR', 'KEIN_RISIKO', 'RISIKO', 'HOHES_RISIKO');

-- CreateEnum
CREATE TYPE "VorfallStatus" AS ENUM ('OFFEN', 'ABGESCHLOSSEN');

-- CreateEnum
CREATE TYPE "MeldeStatus" AS ENUM ('OFFEN', 'NICHT_ERFORDERLICH', 'ERLEDIGT');

-- CreateEnum
CREATE TYPE "LoeschArt" AS ENUM ('GELOESCHT', 'ANONYMISIERT', 'FELDER_GELEERT', 'DATEI_GELOESCHT');

-- CreateEnum
CREATE TYPE "EinwilligungZweck" AS ENUM ('TALENTPOOL', 'WARTUNGSERINNERUNG', 'WHATSAPP', 'FOTO_WEBSEITE', 'SONSTIGES');

-- AlterTable
ALTER TABLE "Kunde" ADD COLUMN     "anonymisiertAm" TIMESTAMP(3),
ADD COLUMN     "einschraenkungAm" TIMESTAMP(3),
ADD COLUMN     "einschraenkungGrund" TEXT,
ADD COLUMN     "werbewiderspruchAm" TIMESTAMP(3);

-- AlterTable
ALTER TABLE "Protokoll" ADD COLUMN     "akteurId" TEXT,
ADD COLUMN     "hash" TEXT,
ADD COLUMN     "ipHash" TEXT,
ADD COLUMN     "kategorie" "ProtokollKategorie" NOT NULL DEFAULT 'DATEN',
ADD COLUMN     "seq" INTEGER,
ADD COLUMN     "vorherHash" TEXT;

-- CreateTable
CREATE TABLE "DatenschutzAnfrage" (
    "id" TEXT NOT NULL,
    "nummer" SERIAL NOT NULL,
    "art" "DsArt" NOT NULL,
    "status" "DsStatus" NOT NULL DEFAULT 'OFFEN',
    "eingangAm" TIMESTAMP(3) NOT NULL,
    "fristBis" TIMESTAMP(3) NOT NULL,
    "verlaengertBis" TIMESTAMP(3),
    "verlaengerungGrund" TEXT,
    "kanal" TEXT NOT NULL,
    "betroffener" TEXT NOT NULL,
    "kundeId" TEXT,
    "mitarbeiterId" TEXT,
    "bewerbungId" TEXT,
    "identitaet" "IdentStatus" NOT NULL DEFAULT 'OFFEN',
    "identMethode" TEXT,
    "identAm" TIMESTAMP(3),
    "identVonId" TEXT,
    "notiz" TEXT,
    "ergebnis" TEXT,
    "erledigtAm" TIMESTAMP(3),
    "exportAm" TIMESTAMP(3),
    "angelegtVonId" TEXT,
    "erstelltAm" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "geaendertAm" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "DatenschutzAnfrage_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Vorfall" (
    "id" TEXT NOT NULL,
    "nummer" SERIAL NOT NULL,
    "titel" TEXT NOT NULL,
    "bekanntAm" TIMESTAMP(3) NOT NULL,
    "geschehenAm" TIMESTAMP(3),
    "beschreibung" TEXT,
    "datenarten" TEXT[] DEFAULT ARRAY[]::TEXT[],
    "betroffeneGruppen" TEXT[] DEFAULT ARRAY[]::TEXT[],
    "betroffeneAnzahl" INTEGER,
    "risiko" "VorfallRisiko" NOT NULL DEFAULT 'UNKLAR',
    "risikoBegruendung" TEXT,
    "folgen" TEXT,
    "massnahmen" TEXT,
    "meldungBehoerde" "MeldeStatus" NOT NULL DEFAULT 'OFFEN',
    "gemeldetAm" TIMESTAMP(3),
    "aktenzeichen" TEXT,
    "verspaetungGrund" TEXT,
    "benachrichtigung" "MeldeStatus" NOT NULL DEFAULT 'OFFEN',
    "benachrichtigtAm" TIMESTAMP(3),
    "status" "VorfallStatus" NOT NULL DEFAULT 'OFFEN',
    "abgeschlossenAm" TIMESTAMP(3),
    "angelegtVonId" TEXT,
    "erstelltAm" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "geaendertAm" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "Vorfall_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Sperre" (
    "id" TEXT NOT NULL,
    "objekt" TEXT NOT NULL,
    "objektId" TEXT,
    "grund" TEXT NOT NULL,
    "bis" TIMESTAMP(3),
    "angelegtVonId" TEXT,
    "erstelltAm" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "aufgehobenAm" TIMESTAMP(3),
    "aufgehobenVonId" TEXT,

    CONSTRAINT "Sperre_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Loeschung" (
    "id" TEXT NOT NULL,
    "zeitpunkt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "objekt" TEXT NOT NULL,
    "objektId" TEXT NOT NULL,
    "art" "LoeschArt" NOT NULL,
    "felder" TEXT[] DEFAULT ARRAY[]::TEXT[],
    "grund" TEXT NOT NULL,
    "regel" TEXT,
    "anfrageId" TEXT,

    CONSTRAINT "Loeschung_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Einwilligung" (
    "id" TEXT NOT NULL,
    "zweck" "EinwilligungZweck" NOT NULL,
    "zweckText" TEXT,
    "kundeId" TEXT,
    "mitarbeiterId" TEXT,
    "bewerbungId" TEXT,
    "textVersion" TEXT NOT NULL,
    "kanal" TEXT NOT NULL,
    "erteiltAm" TIMESTAMP(3) NOT NULL,
    "nachweis" TEXT,
    "widerrufenAm" TIMESTAMP(3),
    "erfasstVonId" TEXT,
    "erstelltAm" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "Einwilligung_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "DatenschutzAnfrage_nummer_key" ON "DatenschutzAnfrage"("nummer");

-- CreateIndex
CREATE INDEX "DatenschutzAnfrage_status_fristBis_idx" ON "DatenschutzAnfrage"("status", "fristBis");

-- CreateIndex
CREATE INDEX "DatenschutzAnfrage_kundeId_idx" ON "DatenschutzAnfrage"("kundeId");

-- CreateIndex
CREATE UNIQUE INDEX "Vorfall_nummer_key" ON "Vorfall"("nummer");

-- CreateIndex
CREATE INDEX "Vorfall_status_idx" ON "Vorfall"("status");

-- CreateIndex
CREATE INDEX "Sperre_objekt_objektId_idx" ON "Sperre"("objekt", "objektId");

-- CreateIndex
CREATE INDEX "Loeschung_zeitpunkt_idx" ON "Loeschung"("zeitpunkt");

-- CreateIndex
CREATE INDEX "Loeschung_objekt_objektId_idx" ON "Loeschung"("objekt", "objektId");

-- CreateIndex
CREATE INDEX "Einwilligung_kundeId_idx" ON "Einwilligung"("kundeId");

-- CreateIndex
CREATE INDEX "Einwilligung_mitarbeiterId_idx" ON "Einwilligung"("mitarbeiterId");

-- CreateIndex
CREATE INDEX "Einwilligung_bewerbungId_idx" ON "Einwilligung"("bewerbungId");

-- CreateIndex
CREATE UNIQUE INDEX "Protokoll_seq_key" ON "Protokoll"("seq");

-- CreateIndex
CREATE INDEX "Protokoll_kategorie_zeitpunkt_idx" ON "Protokoll"("kategorie", "zeitpunkt");


-- Bestehende Protokoll-Einträge: Akteur festhalten (für die Hash-Kette; benutzerId kann später durch Löschen eines Logins leer werden)
UPDATE "Protokoll" SET "akteurId" = "benutzerId" WHERE "akteurId" IS NULL;

-- Änderungsprotokoll unveränderbar machen:
--  * Inhalte eines Eintrags können nie geändert werden.
--  * Einzige erlaubte Änderungen: einmaliges Versiegeln (seq/hash/vorherHash von leer auf Wert)
--    und das automatische Leeren von benutzerId, wenn ein Login gelöscht wird (akteurId bleibt).
--  * Löschen nur für Einträge älter als 24 Monate (Lösch-Automatik), TRUNCATE nie.
CREATE OR REPLACE FUNCTION protokoll_schutz() RETURNS trigger AS $$
BEGIN
  IF TG_OP = 'DELETE' THEN
    IF OLD."zeitpunkt" < now() - interval '24 months' THEN
      RETURN OLD;
    END IF;
    RAISE EXCEPTION 'Protokoll-Einträge sind unveränderbar (Löschen erst nach 24 Monaten)';
  END IF;
  IF NEW."id" IS DISTINCT FROM OLD."id"
     OR NEW."aktion" IS DISTINCT FROM OLD."aktion"
     OR NEW."objekt" IS DISTINCT FROM OLD."objekt"
     OR NEW."objektId" IS DISTINCT FROM OLD."objektId"
     OR NEW."details" IS DISTINCT FROM OLD."details"
     OR NEW."zeitpunkt" IS DISTINCT FROM OLD."zeitpunkt"
     OR NEW."kategorie" IS DISTINCT FROM OLD."kategorie"
     OR NEW."akteurId" IS DISTINCT FROM OLD."akteurId"
     OR NEW."ipHash" IS DISTINCT FROM OLD."ipHash"
     OR (NEW."benutzerId" IS DISTINCT FROM OLD."benutzerId" AND NEW."benutzerId" IS NOT NULL) THEN
    RAISE EXCEPTION 'Protokoll-Einträge sind unveränderbar';
  END IF;
  IF OLD."hash" IS NOT NULL AND (
       NEW."hash" IS DISTINCT FROM OLD."hash"
       OR NEW."seq" IS DISTINCT FROM OLD."seq"
       OR NEW."vorherHash" IS DISTINCT FROM OLD."vorherHash") THEN
    RAISE EXCEPTION 'Versiegelte Protokoll-Einträge sind unveränderbar';
  END IF;
  RETURN NEW;
END
$$ LANGUAGE plpgsql;

CREATE TRIGGER protokoll_schutz
  BEFORE UPDATE OR DELETE ON "Protokoll"
  FOR EACH ROW EXECUTE FUNCTION protokoll_schutz();

CREATE OR REPLACE FUNCTION protokoll_kein_leeren() RETURNS trigger AS $$
BEGIN
  RAISE EXCEPTION 'Das Änderungsprotokoll kann nicht geleert werden';
END
$$ LANGUAGE plpgsql;

CREATE TRIGGER protokoll_kein_leeren
  BEFORE TRUNCATE ON "Protokoll"
  FOR EACH STATEMENT EXECUTE FUNCTION protokoll_kein_leeren();

-- Interne Schlüssel (verschlüsselt), z. B. für die Hash-Kette des Änderungsprotokolls
CREATE TABLE "Systemschluessel" (
    "id" TEXT NOT NULL,
    "zweck" TEXT NOT NULL,
    "wert" TEXT NOT NULL,
    "erstelltAm" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "Systemschluessel_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "Systemschluessel_zweck_key" ON "Systemschluessel"("zweck");
