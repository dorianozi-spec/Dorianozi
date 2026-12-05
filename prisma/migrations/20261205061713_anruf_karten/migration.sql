-- CreateEnum
CREATE TYPE "AnrufStatus" AS ENUM ('NEU', 'IN_ARBEIT', 'ERLEDIGT');

-- AlterTable
ALTER TABLE "Anruf" ADD COLUMN     "anliegen" TEXT,
ADD COLUMN     "bearbeiterId" TEXT,
ADD COLUMN     "dringend" BOOLEAN NOT NULL DEFAULT false,
ADD COLUMN     "kategorie" TEXT,
ADD COLUMN     "kontakt" TEXT,
ADD COLUMN     "projektId" TEXT,
ADD COLUMN     "status" "AnrufStatus" NOT NULL DEFAULT 'NEU';
UPDATE "Anruf" SET "status" = 'ERLEDIGT' WHERE "erledigt" = true OR "rueckruf" = false;
