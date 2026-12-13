-- CreateTable
CREATE TABLE "Geraet" (
    "id" TEXT NOT NULL,
    "benutzerId" TEXT NOT NULL,
    "kennungHash" TEXT NOT NULL,
    "bezeichnung" TEXT NOT NULL,
    "erstelltAm" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "zuletztAm" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "Geraet_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "Geraet_benutzerId_kennungHash_key" ON "Geraet"("benutzerId", "kennungHash");

-- AddForeignKey
ALTER TABLE "Geraet" ADD CONSTRAINT "Geraet_benutzerId_fkey" FOREIGN KEY ("benutzerId") REFERENCES "Benutzer"("id") ON DELETE CASCADE ON UPDATE CASCADE;

