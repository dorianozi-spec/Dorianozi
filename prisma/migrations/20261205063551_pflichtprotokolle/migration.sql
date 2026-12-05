-- AlterEnum
ALTER TYPE "ProtokollTyp" ADD VALUE 'INBETRIEBNAHME';

-- AlterTable
ALTER TABLE "Protokolleintrag" ADD COLUMN     "projektId" TEXT;

-- CreateIndex
CREATE INDEX "Protokolleintrag_projektId_idx" ON "Protokolleintrag"("projektId");
