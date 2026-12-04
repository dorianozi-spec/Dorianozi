import "server-only";
// Export für Lexware Office: ZIP mit beschrifteten Ordnern, allen Belegen als Datei und einer Belegliste (CSV).
// In Lexware Office: "Belege" → "Hochladen" → Dateien aus den Ordnern hineinziehen; die CSV dient zur Kontrolle.
import JSZip from "jszip";
import { db } from "./db";
import { belegPdf } from "./beleg-pdf";
import { firmendaten } from "./einstellungen";
import { abzugNetto } from "./belege";
import { dateiLesen } from "./dateien";
import { BELEG_TEXT } from "./kalkulation";
import { kundenName } from "./format";

const d = (x: Date | null) => (x ? x.toISOString().slice(0, 10).split("-").reverse().join(".") : "");
const n = (x: number) => x.toFixed(2).replace(".", ",");
const datei = (s: string) => s.replace(/[\\/:*?"<>|]/g, "-").replace(/\s+/g, " ").trim().slice(0, 90);
const csv = (v: string) => `"${v.replace(/"/g, '""')}"`;

export async function lexwareZip(von: Date, bis: Date, markieren = true) {
  const [rechnungen, ausgaben, firma] = await Promise.all([
    db.beleg.findMany({ where: { art: { not: "ANGEBOT" }, status: { in: ["OFFEN", "BEZAHLT", "STORNIERT"] }, datum: { gte: von, lt: bis } }, include: { positionen: true, kunde: true, projekt: true, vorlage: true }, orderBy: { nummer: "asc" } }),
    db.ausgabe.findMany({ where: { datum: { gte: von, lt: bis } }, orderBy: { datum: "asc" } }),
    firmendaten(),
  ]);
  const zip = new JSZip();
  const zeilen = [["Datum", "Belegart", "Belegnummer", "Geschäftspartner", "Kategorie", "Netto", "MwSt-Satz", "MwSt", "Brutto", "Status", "Bezahlt am", "Datei"].join(";")];
  for (const r of rechnungen) {
    const monat = r.datum.toISOString().slice(0, 7);
    const name = `Ausgangsrechnungen/${monat}/${datei(`${r.nummer} ${kundenName(r.kunde)}`)}.pdf`;
    zip.file(name, await belegPdf(r, firma, await abzugNetto(r)));
    zeilen.push([d(r.datum), BELEG_TEXT[r.art], r.nummer ?? "", csv(kundenName(r.kunde)), "Erlöse", n(r.netto), n(r.mwstSatz), n(r.mwst), n(r.brutto), r.status === "STORNIERT" ? "storniert" : r.status === "BEZAHLT" ? "bezahlt" : "offen", d(r.bezahltAm), csv(name)].join(";"));
  }
  for (const a of ausgaben) {
    const monat = a.datum.toISOString().slice(0, 7);
    let name = "";
    if (a.datei) {
      const inhalt = await dateiLesen(a.datei);
      if (inhalt) {
        name = `Eingangsrechnungen/${monat}/${datei(`${a.datum.toISOString().slice(0, 10)} ${a.lieferant} ${a.rechnungsNr ?? ""}`)}.${a.datei.split(".").pop()}`;
        zip.file(name, inhalt);
      }
    }
    zeilen.push([d(a.datum), "Eingangsrechnung", csv(a.rechnungsNr ?? ""), csv(a.lieferant), csv(a.kategorie), n(a.netto), n(a.mwstSatz), n(a.brutto - a.netto), n(a.brutto), a.bezahlt ? "bezahlt" : "offen", d(a.bezahltAm), csv(name || "(kein Beleg hochgeladen)")].join(";"));
  }
  zip.file("Belegliste.csv", "﻿" + zeilen.join("\r\n"));
  zip.file(
    "LIESMICH.txt",
    [
      `Export für Lexware Office – ${firma.name}`,
      `Zeitraum: ${d(von)} bis ${d(new Date(bis.getTime() - 1))}`,
      "",
      "So geht's:",
      "1. In Lexware Office links auf „Belege“ und dann „Belege hochladen“ klicken.",
      "2. Den Ordner „Eingangsrechnungen“ öffnen und alle Dateien hineinziehen – Lexware liest sie automatisch aus.",
      "3. Die Ausgangsrechnungen ebenso hochladen (oder an den Steuerberater geben).",
      "4. Mit der Belegliste.csv (Excel) prüfen, ob alles vollständig ist.",
      "",
      `${rechnungen.length} Ausgangsrechnungen, ${ausgaben.length} Eingangsrechnungen (${ausgaben.filter((a) => !a.datei).length} ohne Belegdatei).`,
    ].join("\r\n"),
  );
  if (markieren && ausgaben.length) await db.ausgabe.updateMany({ where: { id: { in: ausgaben.map((a) => a.id) } }, data: { exportiertAm: new Date() } });
  return zip.generateAsync({ type: "uint8array", compression: "DEFLATE" });
}
