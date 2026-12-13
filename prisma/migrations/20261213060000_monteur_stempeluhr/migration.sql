-- Monteur-Handy: Pause in der Stempeluhr und Rückmeldung des Monteurs am Einsatz.
-- Rein ergänzend: nichts wird gelöscht oder umbenannt. Alter Code läuft mit diesen Spalten weiter.

-- AlterTable
ALTER TABLE "Einsatz" ADD COLUMN "rueckmeldung" TEXT;

-- AlterTable
ALTER TABLE "Zeiteintrag" ADD COLUMN "pauseSeit" TIMESTAMP(3);

-- CreateIndex
CREATE INDEX "Zeiteintrag_einsatzId_idx" ON "Zeiteintrag"("einsatzId");
