-- CreateTable
CREATE TABLE "Material" (
    "id" TEXT NOT NULL,
    "bezeichnung" TEXT NOT NULL,
    "einheit" TEXT NOT NULL DEFAULT 'Stk.',
    "kategorie" TEXT NOT NULL DEFAULT 'Sonstiges',
    "aktiv" BOOLEAN NOT NULL DEFAULT true,
    "erstelltAm" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "Material_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "Material_bezeichnung_key" ON "Material"("bezeichnung");

-- Standard-Materialkatalog (kann im CRM geändert werden)
INSERT INTO "Material" ("id","bezeichnung","einheit","kategorie") VALUES ('m' || md5(random()::text), 'Kupferrohr 1/4"', 'm', 'Rohr & Isolierung');
INSERT INTO "Material" ("id","bezeichnung","einheit","kategorie") VALUES ('m' || md5(random()::text), 'Kupferrohr 3/8"', 'm', 'Rohr & Isolierung');
INSERT INTO "Material" ("id","bezeichnung","einheit","kategorie") VALUES ('m' || md5(random()::text), 'Kupferrohr 1/2"', 'm', 'Rohr & Isolierung');
INSERT INTO "Material" ("id","bezeichnung","einheit","kategorie") VALUES ('m' || md5(random()::text), 'Kupferrohr 5/8"', 'm', 'Rohr & Isolierung');
INSERT INTO "Material" ("id","bezeichnung","einheit","kategorie") VALUES ('m' || md5(random()::text), 'Kupferrohr 3/4"', 'm', 'Rohr & Isolierung');
INSERT INTO "Material" ("id","bezeichnung","einheit","kategorie") VALUES ('m' || md5(random()::text), 'Kupferrohr 7/8"', 'm', 'Rohr & Isolierung');
INSERT INTO "Material" ("id","bezeichnung","einheit","kategorie") VALUES ('m' || md5(random()::text), 'Kälteisolierung 1/4"', 'm', 'Rohr & Isolierung');
INSERT INTO "Material" ("id","bezeichnung","einheit","kategorie") VALUES ('m' || md5(random()::text), 'Kälteisolierung 3/8"', 'm', 'Rohr & Isolierung');
INSERT INTO "Material" ("id","bezeichnung","einheit","kategorie") VALUES ('m' || md5(random()::text), 'Kälteisolierung 1/2"', 'm', 'Rohr & Isolierung');
INSERT INTO "Material" ("id","bezeichnung","einheit","kategorie") VALUES ('m' || md5(random()::text), 'Kälteisolierung 5/8"', 'm', 'Rohr & Isolierung');
INSERT INTO "Material" ("id","bezeichnung","einheit","kategorie") VALUES ('m' || md5(random()::text), 'Leitungsabdeckung / Kabelkanal', 'm', 'Rohr & Isolierung');
INSERT INTO "Material" ("id","bezeichnung","einheit","kategorie") VALUES ('m' || md5(random()::text), 'Wanddurchführung', 'Stk.', 'Rohr & Isolierung');
INSERT INTO "Material" ("id","bezeichnung","einheit","kategorie") VALUES ('m' || md5(random()::text), 'Lötbogen 90°', 'Stk.', 'Fittings & Löten');
INSERT INTO "Material" ("id","bezeichnung","einheit","kategorie") VALUES ('m' || md5(random()::text), 'Lötmuffe', 'Stk.', 'Fittings & Löten');
INSERT INTO "Material" ("id","bezeichnung","einheit","kategorie") VALUES ('m' || md5(random()::text), 'Bördelmutter', 'Stk.', 'Fittings & Löten');
INSERT INTO "Material" ("id","bezeichnung","einheit","kategorie") VALUES ('m' || md5(random()::text), 'Hartlot / Silberlot', 'Stab', 'Fittings & Löten');
INSERT INTO "Material" ("id","bezeichnung","einheit","kategorie") VALUES ('m' || md5(random()::text), 'Stickstoff (Formieren / Druckprobe)', 'Füllung', 'Fittings & Löten');
INSERT INTO "Material" ("id","bezeichnung","einheit","kategorie") VALUES ('m' || md5(random()::text), 'Kältemittel R32', 'kg', 'Kältemittel');
INSERT INTO "Material" ("id","bezeichnung","einheit","kategorie") VALUES ('m' || md5(random()::text), 'Kältemittel R410A', 'kg', 'Kältemittel');
INSERT INTO "Material" ("id","bezeichnung","einheit","kategorie") VALUES ('m' || md5(random()::text), 'Kältemittel R134a', 'kg', 'Kältemittel');
INSERT INTO "Material" ("id","bezeichnung","einheit","kategorie") VALUES ('m' || md5(random()::text), 'Kältemittel R404A', 'kg', 'Kältemittel');
INSERT INTO "Material" ("id","bezeichnung","einheit","kategorie") VALUES ('m' || md5(random()::text), 'Kältemittel R449A', 'kg', 'Kältemittel');
INSERT INTO "Material" ("id","bezeichnung","einheit","kategorie") VALUES ('m' || md5(random()::text), 'Kältemittel R290', 'kg', 'Kältemittel');
INSERT INTO "Material" ("id","bezeichnung","einheit","kategorie") VALUES ('m' || md5(random()::text), 'Kältemittel R744 (CO2)', 'kg', 'Kältemittel');
INSERT INTO "Material" ("id","bezeichnung","einheit","kategorie") VALUES ('m' || md5(random()::text), 'Verdichteröl', 'l', 'Kältemittel');
INSERT INTO "Material" ("id","bezeichnung","einheit","kategorie") VALUES ('m' || md5(random()::text), 'Filtertrockner', 'Stk.', 'Bauteile');
INSERT INTO "Material" ("id","bezeichnung","einheit","kategorie") VALUES ('m' || md5(random()::text), 'Schauglas', 'Stk.', 'Bauteile');
INSERT INTO "Material" ("id","bezeichnung","einheit","kategorie") VALUES ('m' || md5(random()::text), 'Magnetventil', 'Stk.', 'Bauteile');
INSERT INTO "Material" ("id","bezeichnung","einheit","kategorie") VALUES ('m' || md5(random()::text), 'Expansionsventil', 'Stk.', 'Bauteile');
INSERT INTO "Material" ("id","bezeichnung","einheit","kategorie") VALUES ('m' || md5(random()::text), 'Druckschalter', 'Stk.', 'Bauteile');
INSERT INTO "Material" ("id","bezeichnung","einheit","kategorie") VALUES ('m' || md5(random()::text), 'Ventilatormotor', 'Stk.', 'Bauteile');
INSERT INTO "Material" ("id","bezeichnung","einheit","kategorie") VALUES ('m' || md5(random()::text), 'Kondensatpumpe', 'Stk.', 'Bauteile');
INSERT INTO "Material" ("id","bezeichnung","einheit","kategorie") VALUES ('m' || md5(random()::text), 'Kondensatschlauch', 'm', 'Bauteile');
INSERT INTO "Material" ("id","bezeichnung","einheit","kategorie") VALUES ('m' || md5(random()::text), 'Temperaturfühler', 'Stk.', 'Bauteile');
INSERT INTO "Material" ("id","bezeichnung","einheit","kategorie") VALUES ('m' || md5(random()::text), 'Wandkonsole Außengerät', 'Stk.', 'Montage');
INSERT INTO "Material" ("id","bezeichnung","einheit","kategorie") VALUES ('m' || md5(random()::text), 'Bodenkonsole / Standfüße', 'Satz', 'Montage');
INSERT INTO "Material" ("id","bezeichnung","einheit","kategorie") VALUES ('m' || md5(random()::text), 'Schwingungsdämpfer', 'Satz', 'Montage');
INSERT INTO "Material" ("id","bezeichnung","einheit","kategorie") VALUES ('m' || md5(random()::text), 'Elektrokabel NYM-J 3x1,5', 'm', 'Montage');
INSERT INTO "Material" ("id","bezeichnung","einheit","kategorie") VALUES ('m' || md5(random()::text), 'Kommunikationskabel', 'm', 'Montage');
INSERT INTO "Material" ("id","bezeichnung","einheit","kategorie") VALUES ('m' || md5(random()::text), 'Kleinmaterial (Dübel, Schrauben, Kabelbinder)', 'pauschal', 'Montage');
INSERT INTO "Material" ("id","bezeichnung","einheit","kategorie") VALUES ('m' || md5(random()::text), 'Silikon / Dichtmasse', 'Kartusche', 'Montage');
INSERT INTO "Material" ("id","bezeichnung","einheit","kategorie") VALUES ('m' || md5(random()::text), 'Luftfilter', 'Satz', 'Wartung');
INSERT INTO "Material" ("id","bezeichnung","einheit","kategorie") VALUES ('m' || md5(random()::text), 'Reinigungsmittel Verdampfer/Verflüssiger', 'Flasche', 'Wartung');
INSERT INTO "Material" ("id","bezeichnung","einheit","kategorie") VALUES ('m' || md5(random()::text), 'Desinfektionsspray', 'Flasche', 'Wartung');
