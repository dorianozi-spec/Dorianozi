-- Sicherheits-Härtung Login/Sitzungen (rein additiv)
ALTER TABLE "Benutzer" ADD COLUMN "totpLetzterSchritt" INTEGER;
ALTER TABLE "Benutzer" ADD COLUMN "mussPasswortAendern" BOOLEAN NOT NULL DEFAULT false;
ALTER TABLE "Sitzung" ADD COLUMN "zuletztAktivAm" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP;
