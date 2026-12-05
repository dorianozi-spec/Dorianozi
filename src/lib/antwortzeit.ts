// Kundenfokus: Jede Anfrage bekommt innerhalb von 24 Stunden eine Antwort.
// Zählt E-Mails/WhatsApp/Leads aus dem Posteingang (ohne Werbung und Rechnungen) und eingehende Anrufe.
import "server-only";
import { db } from "./db";
import { decrypt } from "./crypto";

export const ZIEL_STUNDEN = 24;
const H = 3600_000;

export type OffeneAnfrage = { id: string; art: "post" | "anruf"; titel: string; von: string; seit: Date; restStunden: number; dringend: boolean; href: string; quelle: string };

const POST_FILTER = { OR: [{ kategorie: null }, { kategorie: { notIn: ["WERBUNG", "RECHNUNG"] } }] };

export async function antwortUebersicht(jetzt = new Date()) {
  const seit30 = new Date(jetzt.getTime() - 30 * 86400_000);
  const seit8w = new Date(jetzt.getTime() - 56 * 86400_000);
  const [postOffen, anrufeOffen, post, anrufe] = await Promise.all([
    db.posteingang.findMany({ where: { status: "NEU", beantwortetAm: null, ...POST_FILTER }, orderBy: { empfangenAm: "asc" }, take: 50 }),
    db.anruf.findMany({ where: { richtung: "EIN", status: "NEU" }, orderBy: { zeit: "asc" }, take: 50 }),
    db.posteingang.findMany({ where: { empfangenAm: { gte: seit8w }, ...POST_FILTER }, select: { empfangenAm: true, beantwortetAm: true, status: true } }),
    db.anruf.findMany({ where: { richtung: "EIN", zeit: { gte: seit8w } }, select: { zeit: true, erledigtAm: true, status: true } }),
  ]);
  const offen: OffeneAnfrage[] = [
    ...postOffen.map((p) => ({ id: p.id, art: "post" as const, titel: p.betreff ?? decrypt(p.zusammenfassung)?.slice(0, 80) ?? "Nachricht", von: p.von, seit: p.empfangenAm, dringend: p.dringend, href: `/posteingang/${p.id}`, quelle: p.quelle })),
    ...anrufeOffen.map((a) => ({ id: a.id, art: "anruf" as const, titel: decrypt(a.anliegen) ?? "Anruf", von: [a.name, a.nummer].filter(Boolean).join(" · ") || "unbekannt", seit: a.zeit, dringend: a.dringend, href: "/anrufe", quelle: "TELEFON" })),
  ].map((x) => ({ ...x, restStunden: ZIEL_STUNDEN - (jetzt.getTime() - x.seit.getTime()) / H }))
    .sort((a, b) => a.restStunden - b.restStunden);

  // Vorgänge mit Eingang + Reaktionszeit
  const faelle = [
    ...post.map((p) => ({ ein: p.empfangenAm, aus: p.beantwortetAm ?? (p.status === "ERLEDIGT" ? p.empfangenAm : null) })),
    ...anrufe.map((a) => ({ ein: a.zeit, aus: a.erledigtAm ?? (a.status !== "NEU" ? a.zeit : null) })),
  ];
  const bewerte = (von: Date, bis: Date) => {
    // nur Fälle, deren Ausgang feststeht: beantwortet oder älter als 24 h
    const f = faelle.filter((x) => x.ein >= von && x.ein < bis && (x.aus || jetzt.getTime() - x.ein.getTime() > ZIEL_STUNDEN * H));
    const puenktlich = f.filter((x) => x.aus && x.aus.getTime() - x.ein.getTime() <= ZIEL_STUNDEN * H).length;
    return { gesamt: f.length, puenktlich, quote: f.length ? Math.round((puenktlich / f.length) * 100) : null };
  };
  const monat = bewerte(seit30, jetzt);
  const zeiten = faelle.filter((x) => x.ein >= seit30 && x.aus).map((x) => (x.aus!.getTime() - x.ein.getTime()) / H).sort((a, b) => a - b);
  const median = zeiten.length ? zeiten[Math.floor(zeiten.length / 2)] : null;
  const wochen = Array.from({ length: 8 }, (_, i) => {
    const bis = new Date(jetzt.getTime() - (7 - i) * 7 * 86400_000);
    const von = new Date(bis.getTime() - 7 * 86400_000);
    const w = bewerte(von, bis);
    return { label: i === 7 ? "diese" : `−${7 - i}`, wert: w.quote ?? 0, text: w.gesamt ? `${w.quote} % von ${w.gesamt}` : "keine Anfragen" };
  });
  return { offen, ueberfaellig: offen.filter((x) => x.restStunden < 0).length, monat, median, wochen };
}

export async function zufriedenheit(jetzt = new Date()) {
  const liste = await db.einsatz.findMany({
    where: { bewertung: { not: null }, abgeschlossenAm: { gte: new Date(jetzt.getTime() - 90 * 86400_000) } },
    orderBy: { abgeschlossenAm: "desc" },
    select: { id: true, bewertung: true, bewertungText: true, unterzeichner: true, abgeschlossenAm: true, titel: true },
  });
  const n = liste.length;
  const schnitt = n ? liste.reduce((s, e) => s + e.bewertung!, 0) / n : null;
  const verteilung = [5, 4, 3, 2, 1].map((s) => ({ sterne: s, anzahl: liste.filter((e) => e.bewertung === s).length }));
  const stimmen = liste.filter((e) => e.bewertungText).slice(0, 3).map((e) => ({ id: e.id, text: decrypt(e.bewertungText)!, wer: e.unterzeichner, sterne: e.bewertung!, am: e.abgeschlossenAm! }));
  const kritisch = liste.filter((e) => e.bewertung! <= 2).slice(0, 5);
  return { n, schnitt, verteilung, stimmen, kritisch };
}

export function restText(h: number) {
  if (h < 0) { const u = -h; return u < 24 ? `seit ${Math.ceil(u)} h überfällig` : `seit ${Math.floor(u / 24)} T überfällig`; }
  return h < 1 ? "noch < 1 h" : `noch ${Math.floor(h)} h`;
}
