-- CreateEnum
CREATE TYPE "EintragArt" AS ENUM ('NOTIZ', 'EMAIL', 'DATEI');

-- CreateTable
CREATE TABLE "ProjektEintrag" (
    "id" TEXT NOT NULL,
    "projektId" TEXT NOT NULL,
    "art" "EintragArt" NOT NULL,
    "benutzerId" TEXT,
    "text" TEXT,
    "name" TEXT,
    "pfad" TEXT,
    "typ" TEXT,
    "groesse" INTEGER,
    "betreff" TEXT,
    "von" TEXT,
    "an" TEXT,
    "mailDatum" TIMESTAMP(3),
    "erstelltAm" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "ProjektEintrag_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "ProjektEintrag_projektId_erstelltAm_idx" ON "ProjektEintrag"("projektId", "erstelltAm");

-- CreateIndex
CREATE INDEX "Protokoll_objekt_objektId_idx" ON "Protokoll"("objekt", "objektId");

-- AddForeignKey
ALTER TABLE "ProjektEintrag" ADD CONSTRAINT "ProjektEintrag_projektId_fkey" FOREIGN KEY ("projektId") REFERENCES "Projekt"("id") ON DELETE CASCADE ON UPDATE CASCADE;
