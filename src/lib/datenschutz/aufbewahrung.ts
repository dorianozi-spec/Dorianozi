// Lösch-Automatik (Data Retention Engine).
// Läuft nachts vor dem Backup (scripts/aufbewahrung.ts) und auf Knopfdruck im CRM.
// Modus "vorschau" (Standard): zählt nur, was fällig wäre. Modus "automatisch": löscht nach dem Fristenkatalog.
// Fristbasierte Löschungen sind reproduzierbar: Nach einer Wiederherstellung aus dem Backup reicht ein neuer Lauf.
// Einzelfall-Löschungen (Art. 17, manuell) stehen zusätzlich im Lösch-Journal.
// Bewusst ohne "server-only" (wird auch vom nächtlichen Skript genutzt).
import { Prisma } from "@prisma/client";
import { db } from "../db";
import { protokoll, protokollAufraeumen, protokollVersiegeln } from "../protokoll";
import { alleDateien, dateiEntfernen } from "./ablage";
import { REGELN, stichtage, type Regel, type RegelId } from "./fristen";
import { aktiveSperren, gesperrteIds, kategorieGesperrt, type Sperrstand } from "./sperren";

export type Modus = "vorschau" | "automatisch";
export type AufbewahrungEinstellung = { modus: Modus; aus: RegelId[]; an: RegelId[] };
const SCHLUESSEL = "datenschutz-aufbewahrung";
const LAUF = "datenschutz-aufbewahrung-lauf";
const STANDARD: AufbewahrungEinstellung = { modus: "vorschau", aus: [], an: [] };

export async function aufbewahrungLesen(): Promise<AufbewahrungEinstellung> {
  const e = await db.einstellung.findUnique({ where: { schluessel: SCHLUESSEL } });
  const w = { ...STANDARD, ...((e?.wert as Partial<AufbewahrungEinstellung> | null) ?? {}) };
  const gueltig = new Set(REGELN.map((r) => r.id));
  return { modus: w.modus === "automatisch" ? "automatisch" : "vorschau", aus: (w.aus ?? []).filter((x) => gueltig.has(x)), an: (w.an ?? []).filter((x) => gueltig.has(x)) };
}

export async function aufbewahrungSchreiben(w: AufbewahrungEinstellung) {
  await db.einstellung.upsert({ where: { schluessel: SCHLUESSEL }, create: { schluessel: SCHLUESSEL, wert: w }, update: { wert: w } });
}

export const regelAktiv = (e: AufbewahrungEinstellung, r: Regel) => (r.standardAus ? e.an.includes(r.id) : !e.aus.includes(r.id));

export type RegelErgebnis = { anzahl: number; geloescht: number; gesperrt: boolean; fehler?: string };
export type LaufErgebnis = { zeit: string; modus: Modus; ausgefuehrt: boolean; regeln: Partial<Record<RegelId, RegelErgebnis>>; summe: number };

type Kontext = { jetzt: Date; st: ReturnType<typeof stichtage>; sp: Sperrstand; los: boolean; talentpool: string[]; gesperrteKunden: string[]; gesperrteMitarbeiter: string[] };

const anhaenge = (liste: { anhaenge: Prisma.JsonValue }[]) => liste.flatMap((p) => ((p.anhaenge as { pfad?: string }[] | null) ?? []).map((a) => a.pfad)).filter((x): x is string => !!x);

/** Eine Regel: zählt Treffer und löscht sie, wenn ctx.los. Gibt die Trefferzahl zurück. */
type Ausfuehrung = (ctx: Kontext) => Promise<number>;

async function posteingangRegel(ctx: Kontext, where: Prisma.PosteingangWhereInput): Promise<number> {
  if (kategorieGesperrt(ctx.sp, "Posteingang")) return 0;
  const w: Prisma.PosteingangWhereInput = { AND: [where, { id: { notIn: gesperrteIds(ctx.sp, "Posteingang") } }, { OR: [{ kundeId: null }, { kundeId: { notIn: ctx.gesperrteKunden } }] }] };
  const treffer = await db.posteingang.findMany({ where: w, select: { id: true, anhaenge: true } });
  if (ctx.los && treffer.length) {
    await db.posteingang.deleteMany({ where: { id: { in: treffer.map((t) => t.id) } } });
    for (const p of anhaenge(treffer)) await dateiEntfernen(p);
  }
  return treffer.length;
}

async function anrufRegel(ctx: Kontext, where: Prisma.AnrufWhereInput): Promise<number> {
  if (kategorieGesperrt(ctx.sp, "Anruf")) return 0;
  const w: Prisma.AnrufWhereInput = { AND: [where, { id: { notIn: gesperrteIds(ctx.sp, "Anruf") } }, { OR: [{ kundeId: null }, { kundeId: { notIn: ctx.gesperrteKunden } }] }] };
  if (!ctx.los) return db.anruf.count({ where: w });
  return (await db.anruf.deleteMany({ where: w })).count;
}

async function bewerbungRegel(ctx: Kontext, where: Prisma.BewerbungWhereInput): Promise<number> {
  if (kategorieGesperrt(ctx.sp, "Bewerbung")) return 0;
  const w: Prisma.BewerbungWhereInput = { AND: [where, { id: { notIn: [...gesperrteIds(ctx.sp, "Bewerbung"), ...ctx.talentpool] } }] };
  if (!ctx.los) return db.bewerbung.count({ where: w });
  return (await db.bewerbung.deleteMany({ where: w })).count;
}

async function zaehlOderLoesch<W>(los: boolean, d: { count: (a: { where: W }) => Promise<number>; deleteMany: (a: { where: W }) => Promise<{ count: number }> }, where: W) {
  return los ? (await d.deleteMany({ where })).count : d.count({ where });
}

const AUSFUEHRUNG: Record<RegelId, Ausfuehrung> = {
  "sitzungen": (c) => zaehlOderLoesch(c.los, db.sitzung, { laeuftAbAm: { lt: c.jetzt } }),
  "posteingang-werbung": (c) => posteingangRegel(c, { kategorie: "WERBUNG", kundeId: null, projektId: null, empfangenAm: { lt: c.st.werbung } }),
  "posteingang-ohne-bezug": (c) => posteingangRegel(c, { kundeId: null, projektId: null, empfangenAm: { lt: c.st.ohneBezug } }),
  "posteingang-kunde": (c) => posteingangRegel(c, { kundeId: { not: null }, projektId: null, empfangenAm: { lt: c.st.kundenPost } }),
  "anruf-transkript": async (c) => {
    if (kategorieGesperrt(c.sp, "Anruf")) return 0;
    const w: Prisma.AnrufWhereInput = { transkript: { not: null }, zeit: { lt: c.st.transkript }, id: { notIn: gesperrteIds(c.sp, "Anruf") } };
    return c.los ? (await db.anruf.updateMany({ where: w, data: { transkript: null } })).count : db.anruf.count({ where: w });
  },
  "anruf-verpasst": (c) => anrufRegel(c, { kundeId: null, projektId: null, notiz: null, zusammenfassung: null, transkript: null, anliegen: null, zeit: { lt: c.st.verpasst } }),
  "anruf-ohne-auftrag": (c) => anrufRegel(c, { projektId: null, zeit: { lt: c.st.anrufOhneAuftrag } }),
  "bewerbung-entschieden": (c) => bewerbungRegel(c, { loeschenAm: { lte: c.jetzt } }),
  "bewerbung-offen": (c) => bewerbungRegel(c, { loeschenAm: null, mitarbeiterId: null, eingangAm: { lt: c.st.bewerbungOffen } }),
  "telematik-positionen": (c) => kategorieGesperrt(c.sp, "Telematik") ? Promise.resolve(0) : zaehlOderLoesch(c.los, db.fahrzeugPosition, { zeit: { lt: c.st.positionen } }),
  "telematik-fahrten": (c) => kategorieGesperrt(c.sp, "Telematik") ? Promise.resolve(0) : zaehlOderLoesch(c.los, db.fahrt, { beginn: { lt: c.st.fahrten }, pruefung: { not: "OFFEN" } }),
  "telematik-tank": (c) => kategorieGesperrt(c.sp, "Telematik") ? Promise.resolve(0) : zaehlOderLoesch(c.los, db.tankvorgang, { zeit: { lt: c.st.tank }, pruefung: { not: "AUFFAELLIG" } }),
  "krankheitstage": (c) => kategorieGesperrt(c.sp, "Mitarbeiter") ? Promise.resolve(0) : zaehlOderLoesch(c.los, db.abwesenheit, { art: "KRANK", bis: { lt: c.st.krank }, mitarbeiterId: { notIn: c.gesperrteMitarbeiter } }),
  "arbeitszeiten": (c) => kategorieGesperrt(c.sp, "Mitarbeiter") ? Promise.resolve(0) : zaehlOderLoesch(c.los, db.zeiteintrag, { beginn: { lt: c.st.zeiten }, ende: { not: null }, mitarbeiterId: { notIn: c.gesperrteMitarbeiter } }),
  "protokoll": (c) => kategorieGesperrt(c.sp, "Protokoll") ? Promise.resolve(0) : protokollAufraeumen(c.st.protokoll, c.los),
  "loeschjournal": (c) => zaehlOderLoesch(c.los, db.loeschung, { zeitpunkt: { lt: c.st.journal } }),
  "ds-anfragen": (c) => zaehlOderLoesch(c.los, db.datenschutzAnfrage, { status: { in: ["ERLEDIGT", "ABGELEHNT"] }, erledigtAm: { lt: c.st.dsAnfragen } }),
  "vorfaelle": (c) => zaehlOderLoesch(c.los, db.vorfall, { status: "ABGESCHLOSSEN", abgeschlossenAm: { lt: c.st.vorfaelle } }),
  "einwilligungen-widerrufen": (c) => zaehlOderLoesch(c.los, db.einwilligung, { widerrufenAm: { lt: c.st.einwilligungen } }),
  "dateien-verwaist": async (c) => {
    const waisen = await verwaisteDateien(c.st.dateien);
    if (c.los) for (const d of waisen) await dateiEntfernen(d);
    return waisen.length;
  },
};

/** Dateien in daten/, auf die kein Datensatz mehr verweist (älter als der Stichtag, damit laufende Uploads sicher sind). */
export async function verwaisteDateien(vor: Date): Promise<string[]> {
  const dateien = (await alleDateien()).filter((d) => d.geaendert < vor);
  if (dateien.length === 0) return [];
  const [ausgaben, eintraege, post] = await Promise.all([
    db.ausgabe.findMany({ where: { datei: { not: null } }, select: { datei: true } }),
    db.projektEintrag.findMany({ where: { pfad: { not: null } }, select: { pfad: true } }),
    db.posteingang.findMany({ where: { anhaenge: { not: Prisma.AnyNull } }, select: { anhaenge: true } }),
  ]);
  const benutzt = new Set<string>([...ausgaben.map((a) => a.datei!), ...eintraege.map((e) => e.pfad!), ...anhaenge(post)].map((p) => p.replace(/^\/+/, "")));
  return dateien.map((d) => d.rel).filter((rel) => !benutzt.has(rel));
}

/** Ein Lauf der Lösch-Automatik. ausfuehren=false oder Modus "vorschau" → nur zählen. */
export async function aufbewahrungLauf(opt: { ausfuehren?: boolean; benutzerId?: string | null; jetzt?: Date; speichern?: boolean } = {}): Promise<LaufErgebnis> {
  const jetzt = opt.jetzt ?? new Date();
  const e = await aufbewahrungLesen();
  const ausgefuehrt = !!opt.ausfuehren && e.modus === "automatisch";
  const sp = await aktiveSperren(jetzt);
  const talentpool = (await db.einwilligung.findMany({ where: { zweck: "TALENTPOOL", widerrufenAm: null, bewerbungId: { not: null } }, select: { bewerbungId: true } })).map((x) => x.bewerbungId!);
  const ctxBasis = { jetzt, st: stichtage(jetzt), sp, talentpool, gesperrteKunden: gesperrteIds(sp, "Kunde"), gesperrteMitarbeiter: gesperrteIds(sp, "Mitarbeiter") };
  const ergebnis: LaufErgebnis = { zeit: jetzt.toISOString(), modus: e.modus, ausgefuehrt, regeln: {}, summe: 0 };

  if (ausgefuehrt) await protokollVersiegeln().catch(() => undefined);
  for (const r of REGELN) {
    const aktiv = regelAktiv(e, r);
    const los = ausgefuehrt && aktiv && !sp.alles;
    try {
      const anzahl = await AUSFUEHRUNG[r.id]({ ...ctxBasis, los });
      ergebnis.regeln[r.id] = { anzahl, geloescht: los ? anzahl : 0, gesperrt: sp.alles };
      if (los) ergebnis.summe += anzahl;
    } catch (err) {
      ergebnis.regeln[r.id] = { anzahl: 0, geloescht: 0, gesperrt: false, fehler: err instanceof Error ? err.message.split("\n")[0].slice(0, 200) : "Fehler" };
    }
  }
  if (opt.speichern ?? opt.ausfuehren) await db.einstellung.upsert({ where: { schluessel: LAUF }, create: { schluessel: LAUF, wert: ergebnis }, update: { wert: ergebnis } });
  if (ausgefuehrt) {
    const teile = REGELN.filter((r) => (ergebnis.regeln[r.id]?.geloescht ?? 0) > 0).map((r) => `${r.titel}: ${ergebnis.regeln[r.id]!.geloescht}`);
    await protokoll(opt.benutzerId ?? null, "Lösch-Automatik ausgeführt", "Datenschutz", "aufbewahrung", teile.length ? teile.join("; ") : "nichts fällig", { kategorie: "datenschutz" });
  }
  return ergebnis;
}

export async function letzterLauf(): Promise<LaufErgebnis | null> {
  const e = await db.einstellung.findUnique({ where: { schluessel: LAUF } });
  return (e?.wert as LaufErgebnis | null) ?? null;
}
