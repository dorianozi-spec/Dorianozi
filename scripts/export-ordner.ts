// Erzeugt die übersichtliche Backup-Ordnerstruktur mit lesbaren Stammdaten.
//   npm run export:ordner -- /pfad/zum/ziel
//
// Ergebnis z. B.:
//   Kunden/10001 Müller Kältetechnik GmbH/Stammdaten.txt
//   Kunden/10001 Müller Kältetechnik GmbH/Standorte/Hauptsitz/Standort.txt
//   Kunden/10001 Müller .../Standorte/Hauptsitz/Anlagen/Kühlzelle 1/Anlage.txt
//                                                  .../Wartungsprotokolle, Dichtheitspruefungen, Arbeitsberichte, Logbuch
import { mkdir, writeFile, rm } from "node:fs/promises";
import path from "node:path";
import { PrismaClient } from "@prisma/client";
import { decryptFields, VERSCHLUESSELT } from "../src/lib/crypto";
import { kundenName, datum, ART_TEXT } from "../src/lib/format";
import { anlageTermine } from "../src/lib/termine";
import { entschluesseln } from "../src/lib/protokoll-laden";
import { logbuchPdf, protokollPdf } from "../src/lib/pdf";
import { DEFINITIONEN, nummerText } from "../src/lib/protokolle";
import { ablageLesen } from "../src/lib/datei-schutz";
import { belegPdf } from "../src/lib/beleg-pdf";
import { FIRMA_STANDARD, rund, type Firmendaten } from "../src/lib/kalkulation";

const UNTERORDNER_ANLAGE = ["Wartungsprotokolle", "Dichtheitspruefungen", "Arbeitsberichte", "Logbuch", "Fotos"];

/**
 * Schlüssel-, Tresor- und Alarmcodes gehören nicht in die lesbare Ordnerstruktur auf der Storage Box.
 * Sie bleiben im CRM und in der verschlüsselten Datenbank-Sicherung.
 */
export function zugangHinweis(zugangsinfo: string | null | undefined): string | null {
  return zugangsinfo ? "hinterlegt – nur im CRM einsehbar (wird aus Sicherheitsgründen nicht ins Backup geschrieben)" : null;
}

/** Macht aus einem Namen einen gültigen Ordnernamen (Windows/Mac/Linux). */
export function ordnerName(s: string): string {
  return s.replace(/[\\/:*?"<>|\x00-\x1f]/g, "-").replace(/\s+/g, " ").trim().replace(/[. ]+$/, "").slice(0, 80) || "Ohne Namen";
}

function zeilen(eintraege: [string, unknown][]): string {
  return eintraege.map(([k, v]) => `${k.padEnd(28)}${v === null || v === undefined || v === "" ? "–" : String(v)}`).join("\n") + "\n";
}

async function main() {
  const ziel = process.argv[2];
  if (!ziel) throw new Error("Bitte Zielordner angeben: npm run export:ordner -- /pfad");
  const db = new PrismaClient();
  const kundenOrdner = path.join(ziel, "Kunden");
  await rm(kundenOrdner, { recursive: true, force: true });
  await mkdir(kundenOrdner, { recursive: true });

  const kunden = await db.kunde.findMany({
    include: {
      ansprechpartner: true,
      standorte: {
        include: {
          anlagen: { include: { logbuch: { orderBy: { datum: "asc" } } } },
          protokolle: { include: { standort: { include: { kunde: true } }, anlage: true } },
        },
      },
    },
    orderBy: { kundennummer: "asc" },
  });
  let anzahlAnlagen = 0;
  let anzahlPdf = 0;
  const protokollDatei = async (ordner: string, p: (typeof kunden)[number]["standorte"][number]["protokolle"][number]) => {
    const g = entschluesseln(p);
    const def = DEFINITIONEN[g.typ];
    const name = ordnerName(`${p.datum.toISOString().slice(0, 10)} ${def.kurz} ${nummerText(p.nummer, p.datum)}`) + ".pdf";
    await mkdir(ordner, { recursive: true });
    await writeFile(path.join(ordner, name), await protokollPdf(g));
    anzahlPdf++;
  };
  for (const roh of kunden) {
    const k = decryptFields(roh, VERSCHLUESSELT.kunde);
    const kOrdner = path.join(kundenOrdner, ordnerName(`${k.kundennummer} ${kundenName(k)}`));
    await mkdir(path.join(kOrdner, "Standorte"), { recursive: true });
    await mkdir(path.join(kOrdner, "Angebote"), { recursive: true });
    await mkdir(path.join(kOrdner, "Rechnungen"), { recursive: true });
    await mkdir(path.join(kOrdner, "Schriftverkehr"), { recursive: true });
    const ap = roh.ansprechpartner.map((a) => decryptFields(a, VERSCHLUESSELT.ansprechpartner));
    await writeFile(path.join(kOrdner, "Stammdaten.txt"),
      `KUNDE ${k.kundennummer}\n${"=".repeat(40)}\n` + zeilen([
        ["Name", kundenName(k)], ["Art", k.typ === "GEWERBE" ? "Gewerbe" : "Privat"], ["Anrede", k.anrede],
        ["Vorname", k.vorname], ["Nachname", k.nachname], ["Straße", k.strasse], ["PLZ / Ort", [k.plz, k.ort].filter(Boolean).join(" ")],
        ["Telefon", k.telefon], ["Mobil", k.mobil], ["E-Mail", k.email], ["Kunde seit", datum(k.erstelltAm)], ["Notizen", k.notizen],
      ]) + (ap.length ? `\nANSPRECHPARTNER\n${"-".repeat(40)}\n` + ap.map((a) => `${a.name}${a.funktion ? ` (${a.funktion})` : ""}  ${a.telefon ?? ""}  ${a.email ?? ""}`).join("\n") + "\n" : ""));

    const benutzt = new Set<string>();
    for (const sRoh of roh.standorte) {
      const s = decryptFields(sRoh, VERSCHLUESSELT.standort);
      let sName = ordnerName(s.bezeichnung);
      if (benutzt.has(sName)) sName = `${sName} (${s.id.slice(-4)})`;
      benutzt.add(sName);
      const sOrdner = path.join(kOrdner, "Standorte", sName);
      await mkdir(path.join(sOrdner, "Anlagen"), { recursive: true });
      await writeFile(path.join(sOrdner, "Standort.txt"), `STANDORT ${s.bezeichnung}\n${"=".repeat(40)}\n` + zeilen([
        ["Straße", s.strasse], ["PLZ / Ort", [s.plz, s.ort].filter(Boolean).join(" ")], ["Kontakt vor Ort", s.kontaktVorOrt],
        ["Telefon vor Ort", s.telefonVorOrt], ["Zugang", zugangHinweis(s.zugangsinfo)], ["Notizen", s.notizen],
      ]));
      for (const p of sRoh.protokolle.filter((x) => !x.anlageId)) await protokollDatei(path.join(sOrdner, "Arbeitsberichte"), p);
      const aBenutzt = new Set<string>();
      for (const aRoh of sRoh.anlagen) {
        const a = decryptFields(aRoh, VERSCHLUESSELT.anlage);
        const t = anlageTermine(a);
        let aName = ordnerName(a.bezeichnung);
        if (aBenutzt.has(aName)) aName = `${aName} (${a.id.slice(-4)})`;
        aBenutzt.add(aName);
        const aOrdner = path.join(sOrdner, "Anlagen", aName);
        for (const u of UNTERORDNER_ANLAGE) await mkdir(path.join(aOrdner, u), { recursive: true });
        await writeFile(path.join(aOrdner, "Anlage.txt"), `ANLAGE ${a.bezeichnung}\n${"=".repeat(40)}\n` + zeilen([
          ["Art", ART_TEXT[a.art]], ["Hersteller", a.hersteller], ["Modell", a.modell], ["Seriennummer", a.seriennummer],
          ["Baujahr", a.baujahr], ["Inbetriebnahme", datum(a.inbetriebnahme)], ["Kältemittel", a.kaeltemittel],
          ["Füllmenge (kg)", a.fuellmengeKg?.toLocaleString("de-DE")], ["CO2-Äquivalent (t)", t.pruef.co2eTonnen?.toLocaleString("de-DE")],
          ["Hermetisch", a.hermetisch ? "Ja" : "Nein"], ["Leckage-Erkennung", a.leckageerkennung ? "Ja" : "Nein"],
          ["Prüfpflicht", t.pruef.hinweis], ["Letzte Dichtheitsprüfung", datum(a.letzteDichtheitspruefung)],
          ["Nächste Dichtheitsprüfung", datum(t.naechsteDichtheit)], ["Letzte Wartung", datum(a.letzteWartung)],
          ["Nächste Wartung", datum(t.naechsteWartung)], ["Notizen", a.notizen],
        ]));
        for (const p of sRoh.protokolle.filter((x) => x.anlageId === aRoh.id)) await protokollDatei(path.join(aOrdner, DEFINITIONEN[p.typ].ordner), p);
        if (aRoh.logbuch.length) {
          await writeFile(path.join(aOrdner, "Logbuch", "Logbuch.pdf"), await logbuchPdf({ ...aRoh, standort: { ...sRoh, kunde: k } }, aRoh.logbuch));
          anzahlPdf++;
        }
        anzahlAnlagen++;
      }
    }
  }
  // Auftragsakten: E-Mails und Dateien je Kunde/Auftrag
  const datenOrdner = process.env.DATEN_DIR || path.join(process.cwd(), "daten");
  const projekte = await db.projekt.findMany({ include: { kunde: true, eintraege: { where: { pfad: { not: null } } } } });
  for (const pr of projekte) {
    if (!pr.eintraege.length) continue;
    const o = path.join(kundenOrdner, ordnerName(`${pr.kunde.kundennummer} ${kundenName(pr.kunde)}`), "Auftraege", ordnerName(`${pr.nummer} ${pr.titel}`));
    await mkdir(o, { recursive: true });
    for (const e of pr.eintraege) {
      // Ablage ist verschlüsselt; im Backup-Ordner sollen die Dateien lesbar sein (der Ordner selbst wird verschlüsselt übertragen).
      const inhalt = await ablageLesen(datenOrdner, e.pfad!).catch((f) => { console.error(`Datei nicht lesbar: ${e.pfad} (${f.message})`); return null; });
      if (inhalt) await writeFile(path.join(o, ordnerName(`${e.erstelltAm.toISOString().slice(0, 10)} ${e.name ?? "datei"}`)), inhalt);
    }
  }

  // Finanzen: Ausgangs- und Eingangsrechnungen nach Jahr und Monat
  const finanzOrdner = path.join(ziel, "Finanzen");
  await rm(finanzOrdner, { recursive: true, force: true });
  const firmaE = await db.einstellung.findUnique({ where: { schluessel: "firma" } });
  const firma = { ...FIRMA_STANDARD, ...((firmaE?.wert as object | null) ?? {}) } as Firmendaten;
  const rechnungen = await db.beleg.findMany({ where: { art: { not: "ANGEBOT" }, nummer: { not: null } }, include: { positionen: true, kunde: true, projekt: true, vorlage: true } });
  for (const r of rechnungen) {
    let abzug = 0;
    if (r.art === "SCHLUSS" && r.vorlageId) {
      const ab = await db.beleg.findMany({ where: { art: "ABSCHLAG", vorlageId: r.vorlageId, status: { in: ["OFFEN", "BEZAHLT"] }, NOT: { id: r.id } } });
      abzug = rund(ab.reduce((s, a) => s + a.netto, 0));
    }
    const o = path.join(finanzOrdner, String(r.datum.getUTCFullYear()), "Ausgangsrechnungen", r.datum.toISOString().slice(0, 7));
    await mkdir(o, { recursive: true });
    await writeFile(path.join(o, ordnerName(`${r.nummer} ${kundenName(r.kunde)}${r.status === "STORNIERT" ? " STORNIERT" : ""}`) + ".pdf"), await belegPdf(r, firma, abzug));
    anzahlPdf++;
  }
  const datenDir = datenOrdner;
  for (const a of await db.ausgabe.findMany({ where: { datei: { not: null } } })) {
    const inhalt = await ablageLesen(datenDir, a.datei!).catch((f) => { console.error(`Datei nicht lesbar: ${a.datei} (${f.message})`); return null; });
    if (!inhalt) continue;
    const o = path.join(finanzOrdner, String(a.datum.getUTCFullYear()), "Eingangsrechnungen", a.datum.toISOString().slice(0, 7));
    await mkdir(o, { recursive: true });
    await writeFile(path.join(o, ordnerName(`${a.datum.toISOString().slice(0, 10)} ${a.lieferant} ${a.rechnungsNr ?? ""}`) + "." + a.datei!.split(".").pop()), inhalt);
  }

  await writeFile(path.join(ziel, "LIESMICH.txt"),
    `Backup OZ Kälte CRM vom ${new Date().toLocaleString("de-DE", { timeZone: "Europe/Berlin" })}\n` +
    `${kunden.length} Kunden, ${anzahlAnlagen} Anlagen, ${anzahlPdf} PDF-Dokumente.\n\n` +
    `Ordner "Kunden": lesbare Stammdaten je Kunde / Standort / Anlage.\n` +
    `Ordner "Finanzen": Ausgangs- und Eingangsrechnungen nach Jahr und Monat.\n` +
    `Ordner "Datenbank": vollständige, verschlüsselte Datenbank-Sicherung (zum Wiederherstellen).\n`);
  await db.$disconnect();
  console.log(`✓ Ordnerstruktur erstellt: ${kunden.length} Kunden, ${anzahlAnlagen} Anlagen, ${anzahlPdf} PDFs → ${ziel}`);
}

if (process.argv[1]?.includes("export-ordner")) {
  main().catch((e) => {
    console.error("Fehler:", e.message);
    process.exit(1);
  });
}
