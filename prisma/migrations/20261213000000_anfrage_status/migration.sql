-- CRM 2.0: Bearbeitungsstatus für Anfragen. Rein ergänzend: nichts wird gelöscht oder umbenannt.
-- Alter Code läuft mit diesen Spalten weiter (er liest sie einfach nicht).

-- CreateEnum
CREATE TYPE "AnfrageStatus" AS ENUM ('NEU', 'IN_BEARBEITUNG', 'RUECKFRAGE', 'ANGEBOT', 'AUFTRAG', 'ABGESCHLOSSEN', 'ABGELEHNT');

-- AlterTable
ALTER TABLE "Posteingang" ADD COLUMN "bearbeitung" "AnfrageStatus" NOT NULL DEFAULT 'NEU',
ADD COLUMN "bearbeiterId" TEXT,
ADD COLUMN "projektId" TEXT;

-- Bestehende Nachrichten übernehmen: erledigt = abgeschlossen
UPDATE "Posteingang" SET "bearbeitung" = 'ABGESCHLOSSEN' WHERE "status" = 'ERLEDIGT';

-- CreateIndex
CREATE INDEX "Posteingang_bearbeitung_empfangenAm_idx" ON "Posteingang"("bearbeitung", "empfangenAm");
