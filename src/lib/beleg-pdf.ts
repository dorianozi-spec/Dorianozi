// Angebote & Rechnungen als PDF: Briefbogen nach DIN 5008 (Form B), tintensparend.
import PDFDocument from "pdfkit";
import { readFileSync } from "node:fs";
import path from "node:path";
import type { Beleg, BelegPosition, Kunde, Projekt } from "@prisma/client";
import { BELEG_TEXT, belegSummen, positionGesamt, type Firmendaten, type Position } from "./kalkulation";
import { datum, kundenName } from "./format";
import { anrede } from "./erinnerung";

const mm = (n: number) => n * 2.8346;
const L = mm(25), R = mm(200); // Satzspiegel links / rechts
const GRAU = "#64748b", LINIE = "#cbd5e1", BLAU = "#0077d6";
const eur = (n: number) => n.toLocaleString("de-DE", { minimumFractionDigits: 2, maximumFractionDigits: 2 }) + " €";
const zahl = (n: number) => n.toLocaleString("de-DE", { maximumFractionDigits: 3 });

let logoCache: Buffer | null | undefined;
const logo = () => {
  if (logoCache === undefined) { try { logoCache = readFileSync(path.join(process.cwd(), "public", "logo-hell.png")); } catch { logoCache = null; } }
  return logoCache;
};

export type BelegFuerPdf = Beleg & { positionen: BelegPosition[]; kunde: Kunde; projekt: Projekt | null; vorlage: Beleg | null };

const MAHN_TITEL = ["", "Zahlungserinnerung", "2. Mahnung", "3. Mahnung"];

export async function belegPdf(b: BelegFuerPdf, firma: Firmendaten, abzugNetto: number, mahnung = 0): Promise<Buffer> {
  const titel = mahnung ? MAHN_TITEL[Math.min(mahnung, 3)] : BELEG_TEXT[b.art];
  const doc = new PDFDocument({ size: "A4", margins: { top: mm(20), bottom: mm(32), left: L, right: mm(210) - R }, bufferPages: true, info: { Title: `${titel} ${b.nummer ?? "Entwurf"}`, Author: firma.name } });
  const teile: Buffer[] = [];
  doc.on("data", (c: Buffer) => teile.push(c));
  const fertig = new Promise<Buffer>((res) => doc.on("end", () => res(Buffer.concat(teile))));
  const breite = R - L;

  // Falz- und Lochmarken (dünn)
  const marken = () => {
    for (const y of [mm(105), mm(210)]) doc.moveTo(mm(4), y).lineTo(mm(8), y).strokeColor(LINIE).lineWidth(0.3).stroke();
    doc.moveTo(mm(4), mm(148.5)).lineTo(mm(10), mm(148.5)).strokeColor(LINIE).lineWidth(0.3).stroke();
  };
  marken();
  doc.on("pageAdded", () => {
    marken();
    doc.font("Helvetica").fontSize(8).fillColor(GRAU).text(`${titel} ${b.nummer ?? "(Entwurf)"} · ${kundenName(b.kunde)}`, L, mm(12), { width: breite, align: "right" });
    doc.y = mm(22);
  });

  // Briefkopf: Logo rechts oben
  const l = logo();
  if (l) doc.image(l, R - 150, mm(12), { width: 150 });
  else doc.font("Helvetica-Bold").fontSize(14).fillColor("#000").text(firma.name, L, mm(14), { width: breite, align: "right" });

  // Anschriftfeld (DIN 5008 B: 45 mm von oben, 20 mm von links, 85 x 45 mm)
  const ax = mm(20), ay = mm(45);
  const absender = [firma.name, firma.strasse, firma.plzOrt].filter(Boolean).join(" · ");
  doc.font("Helvetica").fontSize(7).fillColor(GRAU).text(absender, ax + mm(5), ay + mm(2), { width: mm(80), lineBreak: false, underline: true });
  const k = b.kunde;
  const adresse = [
    k.typ === "GEWERBE" && k.firma ? k.firma : null,
    [k.anrede, k.vorname, k.nachname].filter(Boolean).join(" ") || (k.typ !== "GEWERBE" ? kundenName(k) : null),
    k.strasse,
    [k.plz, k.ort].filter(Boolean).join(" "),
  ].filter((x) => x && x.trim());
  doc.font("Helvetica").fontSize(10).fillColor("#000").text(adresse.join("\n"), ax + mm(5), ay + mm(12.7), { width: mm(80), lineGap: 1 });

  // Informationsblock rechts
  const info: [string, string][] = [
    [b.art === "ANGEBOT" ? "Angebots-Nr." : "Rechnungs-Nr.", b.nummer ?? "Entwurf"],
    ["Datum", datum(mahnung ? new Date() : b.datum)],
    ["Kunden-Nr.", String(k.kundennummer)],
  ];
  if (b.projekt) info.push(["Projekt", `${b.projekt.nummer} · ${b.projekt.titel}`]);
  if (b.art !== "ANGEBOT" && b.leistungVon) info.push(["Leistungsdatum", b.leistungBis && b.leistungBis.getTime() !== b.leistungVon.getTime() ? `${datum(b.leistungVon)} – ${datum(b.leistungBis)}` : datum(b.leistungVon)]);
  if (b.art === "ANGEBOT" && b.gueltigBis) info.push(["Gültig bis", datum(b.gueltigBis)]);
  if (b.art !== "ANGEBOT" && b.faelligAm) info.push(["Fällig am", datum(b.faelligAm)]);
  if (mahnung) info.push(["Rechnung vom", datum(b.datum)]);
  if (b.vorlage?.nummer) info.push([b.vorlage.art === "ANGEBOT" ? "Zu Angebot" : "Bezug", b.vorlage.nummer]);
  if (firma.telefon) info.push(["Telefon", firma.telefon]);
  const ix = mm(125);
  let iy = mm(50);
  for (const [t, w] of info) {
    doc.font("Helvetica").fontSize(8.5).fillColor(GRAU).text(t, ix, iy, { width: mm(30) });
    doc.font("Helvetica").fontSize(8.5).fillColor("#000").text(w, ix + mm(30), iy, { width: R - ix - mm(30) });
    iy = Math.max(iy + 12, doc.y + 2);
  }

  // Titel
  doc.y = Math.max(mm(98), iy + 10);
  doc.font("Helvetica-Bold").fontSize(15).fillColor("#000").text(`${titel}${b.nummer ? ` ${b.nummer}` : ""}`, L, doc.y);
  if (b.status === "ENTWURF") doc.font("Helvetica-Bold").fontSize(9).fillColor("#b91c1c").text("ENTWURF – nicht versenden", L, doc.y + 1);
  if (b.status === "STORNIERT") doc.font("Helvetica-Bold").fontSize(9).fillColor("#b91c1c").text("STORNIERT", L, doc.y + 1);
  doc.font("Helvetica").fontSize(10).fillColor("#000").text(b.betreff, L, doc.y + 2, { width: breite });
  doc.moveDown(1);
  doc.text(anrede(k), { width: breite });
  doc.moveDown(0.6);
  const einleitung = mahnung
    ? mahnung === 1
      ? `sicher ist es Ihrer Aufmerksamkeit entgangen: Unsere Rechnung ${b.nummer} vom ${datum(b.datum)} über ${eur(b.brutto)} ist seit dem ${datum(b.faelligAm)} fällig. Bitte überweisen Sie den offenen Betrag innerhalb der nächsten 7 Tage. Sollten Sie bereits gezahlt haben, betrachten Sie dieses Schreiben bitte als gegenstandslos.`
      : `leider konnten wir zu unserer Rechnung ${b.nummer} vom ${datum(b.datum)} über ${eur(b.brutto)} trotz Erinnerung noch keinen Zahlungseingang feststellen. Wir bitten Sie, den Betrag innerhalb von 7 Tagen zu überweisen.`
    : b.einleitung;
  if (einleitung) { doc.text(einleitung, { width: breite, lineGap: 1.5 }); doc.moveDown(0.8); }

  // Positionstabelle
  const sp = { pos: L, bez: L + 26, menge: L + breite - 190, einheit: L + breite - 140, ep: L + breite - 105, ges: L + breite - 60 };
  const tabKopf = () => {
    const y = doc.y;
    doc.font("Helvetica-Bold").fontSize(8).fillColor(GRAU);
    doc.text("Pos.", sp.pos, y).text("Bezeichnung", sp.bez, y).text("Menge", sp.menge - 10, y, { width: 46, align: "right" }).text("Einh.", sp.einheit + 4, y)
      .text("EP netto", sp.ep - 10, y, { width: 55, align: "right" }).text("Gesamt", sp.ges, y, { width: 60, align: "right" });
    const ly = doc.y + 2;
    doc.moveTo(L, ly).lineTo(R, ly).strokeColor("#111").lineWidth(0.5).stroke();
    doc.y = ly + 5;
  };
  tabKopf();
  const positionen = [...b.positionen].sort((x, y) => x.reihenfolge - y.reihenfolge);
  let nr = 0;
  for (const p of positionen) {
    doc.font("Helvetica").fontSize(9);
    const bezBreite = sp.menge - sp.bez - 16;
    const hoehe = doc.heightOfString(p.bezeichnung, { width: bezBreite }) + (p.beschreibung ? doc.fontSize(8).heightOfString(p.beschreibung, { width: bezBreite }) + 2 : 0) + 6;
    if (doc.y + hoehe > doc.page.height - mm(36)) { doc.addPage(); tabKopf(); }
    const y = doc.y;
    if (p.art === "TEXT") {
      doc.font("Helvetica-Bold").fontSize(9).fillColor("#000").text(p.bezeichnung, sp.bez, y + 3, { width: breite - 26 });
      if (p.beschreibung) doc.font("Helvetica").fontSize(8).fillColor(GRAU).text(p.beschreibung, sp.bez, doc.y + 1, { width: breite - 26 });
      doc.y += 4;
      continue;
    }
    nr++;
    const farbe = p.alternativ ? GRAU : "#000";
    doc.font("Helvetica").fontSize(9).fillColor(farbe);
    doc.text(String(nr), sp.pos, y, { width: 22 });
    doc.text(zahl(p.menge), sp.menge - 10, y, { width: 46, align: "right" });
    doc.text(p.einheit, sp.einheit + 4, y, { width: 34 });
    doc.text(eur(p.einzelpreis), sp.ep - 10, y, { width: 55, align: "right" });
    doc.text(p.alternativ ? `(${eur(positionGesamt(p as Position))})` : eur(positionGesamt(p as Position)), sp.ges, y, { width: 60, align: "right" });
    doc.font("Helvetica").fontSize(9).fillColor(farbe).text(p.alternativ ? `Alternativ: ${p.bezeichnung}` : p.bezeichnung, sp.bez, y, { width: bezBreite });
    if (p.beschreibung) doc.font("Helvetica").fontSize(8).fillColor(GRAU).text(p.beschreibung, sp.bez, doc.y + 1, { width: bezBreite, lineGap: 0.5 });
    doc.y += 5;
    doc.moveTo(L, doc.y - 2).lineTo(R, doc.y - 2).strokeColor("#e2e8f0").lineWidth(0.3).stroke();
  }

  // Summen
  const s = belegSummen(positionen as Position[], b.mwstSatz, b.rabattProzent, abzugNetto);
  if (doc.y + 110 > doc.page.height - mm(36)) doc.addPage();
  doc.y += 4;
  const summe = (t: string, w: string, fett = false) => {
    const y = doc.y;
    doc.font(fett ? "Helvetica-Bold" : "Helvetica").fontSize(fett ? 10.5 : 9).fillColor("#000");
    doc.text(t, L + breite - 260, y, { width: 190, align: "right" });
    doc.text(w, sp.ges - 20, y, { width: 80, align: "right" });
    doc.y = y + (fett ? 16 : 13);
  };
  if (b.rabattProzent > 0) { summe("Zwischensumme netto", eur(s.zwischen)); summe(`abzgl. ${zahl(b.rabattProzent)} % Rabatt`, `-${eur(s.rabatt)}`); }
  if (abzugNetto > 0) { summe("Gesamtleistung netto", eur(s.gesamtNetto)); summe("abzgl. bereits berechneter Abschläge (netto)", `-${eur(abzugNetto)}`); }
  summe("Summe netto", eur(s.netto));
  summe(`zzgl. ${zahl(b.mwstSatz)} % MwSt.`, eur(s.mwst));
  doc.moveTo(L + breite - 150, doc.y).lineTo(R, doc.y).strokeColor("#111").lineWidth(0.6).stroke();
  doc.y += 4;
  summe(b.art === "ANGEBOT" ? "Angebotssumme" : "Rechnungsbetrag", eur(s.brutto), true);
  doc.moveTo(L + breite - 150, doc.y - 3).lineTo(R, doc.y - 3).strokeColor("#111").lineWidth(0.6).stroke();
  doc.moveTo(L + breite - 150, doc.y - 1.5).lineTo(R, doc.y - 1.5).strokeColor("#111").lineWidth(0.6).stroke();
  doc.y += 8;

  // Hinweise
  doc.font("Helvetica").fontSize(8.5).fillColor(GRAU);
  if (b.mwstSatz === 0) doc.text("Steuerschuldnerschaft des Leistungsempfängers (§ 13b UStG).", L, doc.y, { width: breite });
  if (k.typ === "PRIVAT" && s.lohnBrutto > 0 && b.art !== "ANGEBOT")
    doc.text(`In diesem Betrag sind Arbeits- und Fahrtkosten in Höhe von ${eur(s.lohnBrutto)} (inkl. MwSt.) enthalten, steuerlich absetzbar nach § 35a EStG.`, L, doc.y, { width: breite });
  if (positionen.some((p) => p.alternativ)) doc.text("Alternativ-/Bedarfspositionen sind in der Summe nicht enthalten.", L, doc.y, { width: breite });
  doc.moveDown(1);
  const schluss = mahnung ? "Mit freundlichen Grüßen" : b.schluss;
  if (schluss) { doc.font("Helvetica").fontSize(10).fillColor("#000").text(schluss, L, doc.y, { width: breite, lineGap: 1.5 }); }
  if (!mahnung) { doc.moveDown(1); doc.text("Mit freundlichen Grüßen", L); }
  doc.moveDown(0.3);
  doc.text(firma.geschaeftsfuehrer ? `${firma.geschaeftsfuehrer}\n${firma.name}` : firma.name, L);

  // Fußzeile auf jeder Seite
  const seiten = doc.bufferedPageRange();
  for (let i = 0; i < seiten.count; i++) {
    doc.switchToPage(i);
    doc.page.margins.bottom = 0;
    const fy = doc.page.height - mm(26);
    doc.moveTo(L, fy - 4).lineTo(R, fy - 4).strokeColor(BLAU).lineWidth(0.4).stroke();
    const spalten = [
      [firma.name, firma.strasse, firma.plzOrt, firma.geschaeftsfuehrer && `GF: ${firma.geschaeftsfuehrer}`],
      [firma.telefon && `Tel. ${firma.telefon}`, firma.email, firma.web, firma.handelsregister],
      [firma.bank, firma.iban && `IBAN ${firma.iban}`, firma.bic && `BIC ${firma.bic}`, firma.ustId ? `USt-IdNr. ${firma.ustId}` : firma.steuernummer && `St.-Nr. ${firma.steuernummer}`],
    ];
    const w = breite / 3;
    spalten.forEach((z, j) => doc.font("Helvetica").fontSize(7).fillColor(GRAU).text(z.filter(Boolean).join("\n"), L + j * w, fy, { width: w - 6, lineGap: 0.5 }));
    doc.font("Helvetica").fontSize(7).fillColor(GRAU).text(`Seite ${i + 1} von ${seiten.count}`, L, doc.page.height - mm(10), { width: breite, align: "right", lineBreak: false });
  }
  doc.end();
  return fertig;
}
