// PDF-Erzeugung für Protokolle und das Anlagen-Logbuch (pdfkit, Standardschrift Helvetica)
import PDFDocument from "pdfkit";
import type { Anlage, LogbuchEintrag } from "@prisma/client";
import { DEFINITIONEN, nummerText, wertText, type MaterialZeile } from "./protokolle";
import type { GeladenesProtokoll } from "./protokoll-laden";
import { datum, kundenName, ART_TEXT } from "./format";
import { pruefIntervall } from "./fgas";
import { FIRMA } from "./erinnerung";
import { readFileSync } from "node:fs";
import path from "node:path";

let logoCache: Buffer | null | undefined;
function logo(): Buffer | null {
  if (logoCache === undefined) {
    try { logoCache = readFileSync(path.join(process.cwd(), "public", "logo-hell.png")); } catch { logoCache = null; }
  }
  return logoCache;
}

const BLAU = "#0077d6";
const GRAU = "#64748b";

function neuesDokument(titel: string) {
  const doc = new PDFDocument({ size: "A4", margin: 48, bufferPages: true, info: { Title: titel, Author: FIRMA } });
  const teile: Buffer[] = [];
  doc.on("data", (c: Buffer) => teile.push(c));
  const fertig = new Promise<Buffer>((res) => doc.on("end", () => res(Buffer.concat(teile))));
  return { doc, fertig };
}

// Tintensparend: weißer Hintergrund, keine Farbflächen, dünne Linien, Logo klein
function kopf(doc: PDFKit.PDFDocument, titel: string, rechts: string) {
  const l = logo();
  if (l) doc.image(l, 48, 36, { height: 30 });
  else doc.fillColor("#000").font("Helvetica-Bold").fontSize(14).text(FIRMA, 48, 42);
  doc.fillColor(GRAU).font("Helvetica").fontSize(8.5).text(rechts, 300, 40, { width: 247, align: "right" });
  doc.moveTo(48, 76).lineTo(547, 76).strokeColor("#cbd5e1").lineWidth(0.5).stroke();
  doc.fillColor("#111").font("Helvetica-Bold").fontSize(13).text(titel, 48, 88);
  doc.moveDown(0.5);
}

function platz(doc: PDFKit.PDFDocument, hoehe: number) {
  if (doc.y + hoehe > doc.page.height - 60) doc.addPage();
}

function ueberschrift(doc: PDFKit.PDFDocument, t: string) {
  platz(doc, 40);
  doc.moveDown(0.5);
  doc.font("Helvetica-Bold").fontSize(9.5).fillColor("#111").text(t.toUpperCase(), 48, doc.y, { characterSpacing: 0.6 });
  const y = doc.y + 2;
  doc.moveTo(48, y).lineTo(547, y).strokeColor(BLAU).lineWidth(0.4).stroke();
  doc.y = y + 4;
  doc.fillColor("#000");
}

function zeile(doc: PDFKit.PDFDocument, label: string, wert: string, farbe = "#000") {
  platz(doc, 15);
  const y = doc.y;
  doc.font("Helvetica").fontSize(9).fillColor(GRAU).text(label, 48, y, { width: 230 });
  const h1 = doc.y;
  doc.font("Helvetica").fontSize(9).fillColor(farbe).text(wert, 285, y, { width: 262 });
  doc.y = Math.max(h1, doc.y) + 1.5;
  doc.fillColor("#000");
}

function bild(doc: PDFKit.PDFDocument, dataUrl: string | null, x: number, y: number, label: string, name: string) {
  if (dataUrl) {
    try {
      doc.image(Buffer.from(dataUrl.split(",")[1], "base64"), x, y, { fit: [220, 70] });
    } catch { /* ungültiges Bild ignorieren */ }
  }
  doc.moveTo(x, y + 74).lineTo(x + 220, y + 74).strokeColor("#999").lineWidth(0.5).stroke();
  doc.font("Helvetica").fontSize(8.5).fillColor(GRAU).text(`${label}${name ? `: ${name}` : ""}`, x, y + 78, { width: 220 });
}

export async function protokollPdf(p: GeladenesProtokoll): Promise<Buffer> {
  const def = DEFINITIONEN[p.typ];
  const nr = nummerText(p.nummer, p.datum);
  const { doc, fertig } = neuesDokument(`${def.titel} ${nr}`);
  kopf(doc, def.titel, `Protokoll ${nr}\nDatum: ${datum(p.datum)}`);

  ueberschrift(doc, "Kunde & Anlage");
  const adr = [p.standort.strasse, [p.standort.plz, p.standort.ort].filter(Boolean).join(" ")].filter(Boolean).join(", ");
  zeile(doc, "Kunde", `${kundenName(p.kunde)} (Kd-Nr. ${p.kunde.kundennummer})`);
  zeile(doc, "Standort", `${p.standort.bezeichnung}${adr ? `, ${adr}` : ""}`);
  if (p.anlage) {
    const a = p.anlage;
    zeile(doc, "Anlage", `${a.bezeichnung} (${ART_TEXT[a.art]})`);
    zeile(doc, "Hersteller / Modell / Seriennr.", [a.hersteller, a.modell, a.seriennummer].filter(Boolean).join(" / ") || "–");
    const pr = pruefIntervall(a);
    zeile(doc, "Kältemittel / Füllmenge", `${a.kaeltemittel ?? "–"}${a.fuellmengeKg != null ? ` / ${a.fuellmengeKg.toLocaleString("de-DE")} kg` : ""}${pr.co2eTonnen != null ? ` / ${pr.co2eTonnen.toLocaleString("de-DE")} t CO2e` : ""}`);
  }
  zeile(doc, "Monteur", `${p.monteurName}${p.sachkundeNr ? ` (Sachkunde-Nr. ${p.sachkundeNr})` : ""}`);

  for (const ab of def.abschnitte) {
    const felder = ab.felder.filter((f) => {
      const v = p.werte[f.key];
      return f.typ === "check" || (v !== null && v !== undefined && v !== "" && !(Array.isArray(v) && v.length === 0));
    });
    if (felder.length === 0) continue;
    ueberschrift(doc, ab.titel);
    for (const f of felder) {
      if (f.typ === "material") {
        for (const m of p.werte[f.key] as MaterialZeile[]) zeile(doc, m.bez, `${m.menge} ${m.einheit}`.trim());
        continue;
      }
      const v = p.werte[f.key];
      zeile(doc, f.label, wertText(f, v).replace(/₂/g, "2"), v === "mangel" || v === "undicht" ? "#b91c1c" : "#000");
    }
  }

  if (p.ergebnis) {
    ueberschrift(doc, "Ergebnis");
    doc.font("Helvetica-Bold").fontSize(11).fillColor(/undicht|Mängel|Folge/.test(p.ergebnis) ? "#b91c1c" : "#047857").text(p.ergebnis, 48);
    doc.fillColor("#000");
    if (p.ergebnis === "undicht") doc.font("Helvetica").fontSize(9).text("Nach Reparatur ist innerhalb eines Monats eine Nachprüfung erforderlich (Art. 4 VO (EU) 2024/573).", 48);
  }

  platz(doc, 120);
  doc.moveDown(1.5);
  const y = doc.y;
  bild(doc, p.sigKunde, 48, y, "Unterschrift Kunde", p.unterzeichner ?? "");
  bild(doc, p.sigMonteur, 327, y, "Unterschrift Monteur", p.monteurName);

  const seiten = doc.bufferedPageRange();
  for (let i = 0; i < seiten.count; i++) {
    doc.switchToPage(i);
    doc.page.margins.bottom = 0;
    doc.font("Helvetica").fontSize(7.5).fillColor(GRAU).text(`${FIRMA} · ${def.kurz} ${nr} · Seite ${i + 1}/${seiten.count}`, 48, doc.page.height - 40, { width: 499, align: "center", lineBreak: false });
  }
  doc.end();
  return fertig;
}

const ART_LOGBUCH: Record<string, string> = {
  PRUEFUNG: "Dichtheitsprüfung", WARTUNG: "Wartung", NACHFUELLUNG: "Nachfüllung", RUECKGEWINNUNG: "Rückgewinnung", REPARATUR: "Reparatur / Arbeit", SONSTIGES: "Sonstiges",
};
export const LOGBUCH_TEXT = ART_LOGBUCH;

export async function logbuchPdf(a: Anlage & { standort: { bezeichnung: string; strasse: string | null; plz: string | null; ort: string | null; kunde: Parameters<typeof kundenName>[0] & { kundennummer: number } } }, eintraege: LogbuchEintrag[]): Promise<Buffer> {
  const { doc, fertig } = neuesDokument(`Anlagenlogbuch ${a.bezeichnung}`);
  kopf(doc, "Anlagenlogbuch nach VO (EU) 2024/573", `Stand: ${datum(new Date())}`);
  const pr = pruefIntervall(a);
  zeile(doc, "Betreiber", `${kundenName(a.standort.kunde)} (Kd-Nr. ${a.standort.kunde.kundennummer})`);
  zeile(doc, "Standort", [a.standort.bezeichnung, a.standort.strasse, [a.standort.plz, a.standort.ort].filter(Boolean).join(" ")].filter(Boolean).join(", "));
  zeile(doc, "Anlage", `${a.bezeichnung} (${ART_TEXT[a.art]})`);
  zeile(doc, "Hersteller / Modell / Seriennr.", [a.hersteller, a.modell, a.seriennummer].filter(Boolean).join(" / ") || "–");
  zeile(doc, "Kältemittel / Füllmenge", `${a.kaeltemittel ?? "–"} / ${a.fuellmengeKg?.toLocaleString("de-DE") ?? "–"} kg`);
  zeile(doc, "CO2-Äquivalent / Prüfpflicht", `${pr.co2eTonnen?.toLocaleString("de-DE") ?? "–"} t / ${pr.hinweis.replace(/₂/g, "2")}`);
  const nach = eintraege.filter((e) => e.art === "NACHFUELLUNG").reduce((s, e) => s + (e.mengeKg ?? 0), 0);
  const rueck = eintraege.filter((e) => e.art === "RUECKGEWINNUNG").reduce((s, e) => s + (e.mengeKg ?? 0), 0);
  zeile(doc, "Summe nachgefüllt / zurückgewonnen", `${nach.toLocaleString("de-DE")} kg / ${rueck.toLocaleString("de-DE")} kg`);

  ueberschrift(doc, "Einträge");
  const spalten = [48, 110, 205, 380, 430];
  const kopfY = doc.y;
  doc.font("Helvetica-Bold").fontSize(8.5);
  ["Datum", "Art", "Beschreibung", "Menge", "Durchgeführt von"].forEach((t, i) => doc.text(t, spalten[i], kopfY, { width: (spalten[i + 1] ?? 547) - spalten[i] - 4 }));
  doc.y = kopfY + 14;
  doc.font("Helvetica").fontSize(8.5);
  for (const e of eintraege) {
    platz(doc, 30);
    const y = doc.y;
    const werte = [datum(e.datum), ART_LOGBUCH[e.art], `${e.text}${e.protokollNr ? ` (Prot. ${e.protokollNr})` : ""}`, e.mengeKg != null ? `${e.mengeKg.toLocaleString("de-DE")} kg` : "", `${e.personName}${e.sachkundeNr ? `\nSK-Nr. ${e.sachkundeNr}` : ""}`];
    let maxY = y;
    werte.forEach((t, i) => {
      doc.text(t, spalten[i], y, { width: (spalten[i + 1] ?? 547) - spalten[i] - 4 });
      maxY = Math.max(maxY, doc.y);
    });
    doc.moveTo(48, maxY + 3).lineTo(547, maxY + 3).strokeColor("#e2e8f0").lineWidth(0.5).stroke();
    doc.y = maxY + 6;
  }
  if (eintraege.length === 0) doc.text("Noch keine Einträge.", 48);
  doc.end();
  return fertig;
}
