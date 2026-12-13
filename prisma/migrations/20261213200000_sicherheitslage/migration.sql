-- Produktionsfreigabe (13.12.2026), nur Ergänzungen, nichts wird gelöscht oder umbenannt:
--  * Einkaufspreise nur für ausdrücklich berechtigte Konten (Chef immer)
--  * erneute Bestätigung pro Sitzung (Zeitpunkt)
--  * Notfall-Codes gegen Aussperren (nur Hash gespeichert)

-- AlterTable
ALTER TABLE "Benutzer" ADD COLUMN "darfEinkaufspreise" BOOLEAN NOT NULL DEFAULT false;

-- AlterTable
ALTER TABLE "Sitzung" ADD COLUMN "bestaetigtAm" TIMESTAMP(3);

-- CreateTable
CREATE TABLE "NotfallCode" (
    "id" TEXT NOT NULL,
    "benutzerId" TEXT NOT NULL,
    "codeHash" TEXT NOT NULL,
    "erstelltAm" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "benutztAm" TIMESTAMP(3),

    CONSTRAINT "NotfallCode_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "NotfallCode_codeHash_key" ON "NotfallCode"("codeHash");

-- CreateIndex
CREATE INDEX "NotfallCode_benutzerId_idx" ON "NotfallCode"("benutzerId");

-- AddForeignKey
ALTER TABLE "NotfallCode" ADD CONSTRAINT "NotfallCode_benutzerId_fkey" FOREIGN KEY ("benutzerId") REFERENCES "Benutzer"("id") ON DELETE CASCADE ON UPDATE CASCADE;
