-- CreateEnum
CREATE TYPE "BewerbungStatus" AS ENUM ('NEU', 'KONTAKTIERT', 'GESPRAECH', 'ZUSAGE', 'ABSAGE');

-- CreateTable
CREATE TABLE "Bewerbung" (
    "id" TEXT NOT NULL,
    "stelle" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "kontakt" TEXT NOT NULL,
    "angaben" TEXT,
    "datei" BYTEA,
    "dateiName" TEXT,
    "dateiTyp" TEXT,
    "status" "BewerbungStatus" NOT NULL DEFAULT 'NEU',
    "notiz" TEXT,
    "beantwortetAm" TIMESTAMP(3),
    "loeschenAm" TIMESTAMP(3),
    "mitarbeiterId" TEXT,
    "eingangAm" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "geaendertAm" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "Bewerbung_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "Bewerbung_status_eingangAm_idx" ON "Bewerbung"("status", "eingangAm");
