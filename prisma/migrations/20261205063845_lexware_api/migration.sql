-- AlterTable
ALTER TABLE "Ausgabe" ADD COLUMN     "lexwareFileId" TEXT;

-- AlterTable
ALTER TABLE "Beleg" ADD COLUMN     "lexwareFileId" TEXT;

-- AlterTable
ALTER TABLE "Kunde" ADD COLUMN     "lexwareId" TEXT;
