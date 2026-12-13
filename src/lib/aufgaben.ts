// Aufgaben: automatisch aus den Daten erzeugt (keine eigene Tabelle, nichts zu pflegen).
// Jede Aufgabe führt mit einem Klick zu der Stelle, an der sie erledigt wird.
import "server-only";
import type { Rolle } from "@prisma/client";
import { db } from "./db";
import { decrypt } from "./crypto";
import { anlageTermine } from "./termine";
import { erinnerungFaellig } from "./erinnerung";
import { kundenName } from "./format";
import { DEFINITIONEN, type ProtokollTyp } from "./protokolle";
import { fahrzeugFristen, versicherungFrist, naechsterGeburtstag, tageBis, berlinZeit } from "./team";
import { ZIEL_STUNDEN } from "./antwortzeit";

export type Gruppe = "rueckruf" | "antwort" | "einsatz" | "protokoll" | "pruefung" | "erinnern" | "rechnung" | "frist" | "bewerbung";
export type Dringlichkeit = "gefahr" | "warnung" | "info";

export type Aufgabe = {
  id: string;
  gruppe: Gruppe;
  titel: string;
  unter: string;
  href: string;
  wann?: Date;
  ton: Dringlichkeit;
  aktion?: string;
};

export const GRUPPEN: { id: Gruppe; text: string }[] = [
  { id: "rueckruf", text: "Rückrufe" },
  { id: "antwort", text: "Anfragen beantworten" },
  { id: "einsatz", text: "Einsätze abschließen" },
  { id: "protokoll", text: "Pflichtprotokolle" },
  { id: "pruefung", text: "Prüfungen & Wartungen" },
  { id: "erinnern", text: "Kunden erinnern" },
  { id: "rechnung", text: "Rechnungen" },
  { id: "frist", text: "Fristen" },
  { id: "bewerbung", text: "Bewerbungen" },
];

const H = 3600_000;
const RANG: Record<Dringlichkeit, number> = { gefahr: 0, warnung: 1, info: 2 };
const kurzDatum = (d: Date) => d.toLocaleDateString("de-DE", { timeZone: "Europe/Berlin", day: "2-digit", month: "2-digit", year: "numeric" });

/** Alle offenen Aufgaben für einen Benutzer: dringende zuerst, dann nach Fälligkeit. */
export async function aufgabenFuer(b: { id: string; rolle: Rolle }, jetzt = new Date()): Promise<Aufgabe[]> {
  const buero = b.rolle !== "MONTEUR";
  const chef = b.rolle === "ADMIN";
  const meinEinsatz = { mitarbeiter: { some: { benutzerId: b.id } } };

  const [anrufe, anfragen, einsaetze, projekte, anlagen, rechnungen, erledigtOhneRechnung, fahrzeuge, versicherungen, mitarbeiter, bewerbungen] = await Promise.all([
    db.anruf.findMany({
      where: { status: { not: "ERLEDIGT" }, OR: [{ rueckruf: true }, { richtung: "EIN", status: "NEU" }], ...(buero ? {} : { AND: [{ OR: [{ benutzerId: b.id }, { bearbeiterId: b.id }] }] }) },
      orderBy: { zeit: "asc" }, take: 100,
      select: { id: true, zeit: true, name: true, nummer: true, anliegen: true, dringend: true, status: true },
    }),
    buero ? db.posteingang.findMany({
      where: { bearbeitung: "NEU", beantwortetAm: null, empfangenAm: { lt: new Date(jetzt.getTime() - (ZIEL_STUNDEN - 6) * H) }, OR: [{ kategorie: null }, { kategorie: { notIn: ["WERBUNG", "RECHNUNG"] } }] },
      orderBy: { empfangenAm: "asc" }, take: 100,
      select: { id: true, von: true, betreff: true, empfangenAm: true, dringend: true },
    }) : Promise.resolve([]),
    db.einsatz.findMany({
      where: { erledigt: false, abgeschlossenAm: null, ende: { lt: jetzt, gt: new Date(jetzt.getTime() - 60 * 86400_000) }, ...(buero ? {} : meinEinsatz) },
      orderBy: { ende: "asc" }, take: 100,
      select: { id: true, titel: true, beginn: true, ende: true, standort: { select: { ort: true, kunde: { select: { typ: true, firma: true, vorname: true, nachname: true, kundennummer: true } } } } },
    }),
    db.projekt.findMany({
      where: { status: { in: ["AUFTRAG", "IN_ARBEIT"] }, NOT: { pflichtProtokolle: { isEmpty: true } }, ...(buero ? {} : { einsaetze: { some: meinEinsatz } }) },
      select: { id: true, nummer: true, titel: true, pflichtProtokolle: true, kunde: { select: { typ: true, firma: true, vorname: true, nachname: true, kundennummer: true } } },
    }),
    db.anlage.findMany({ include: { standort: { include: { kunde: true } } } }),
    buero ? db.beleg.findMany({ where: { art: { not: "ANGEBOT" }, status: "OFFEN", faelligAm: { lt: jetzt } }, orderBy: { faelligAm: "asc" }, take: 100, select: { id: true, nummer: true, brutto: true, faelligAm: true, kunde: { select: { typ: true, firma: true, vorname: true, nachname: true, kundennummer: true } } } }) : Promise.resolve([]),
    buero ? db.projekt.findMany({ where: { status: "ERLEDIGT", belege: { none: { art: { in: ["RECHNUNG", "SCHLUSS"] }, status: { not: "STORNIERT" } } } }, select: { id: true, nummer: true, titel: true, geaendertAm: true, kunde: { select: { typ: true, firma: true, vorname: true, nachname: true, kundennummer: true } } } }) : Promise.resolve([]),
    db.fahrzeug.findMany({ where: { aktiv: true } }),
    chef ? db.versicherung.findMany({ where: { aktiv: true } }) : Promise.resolve([]),
    db.mitarbeiter.findMany({ where: { aktiv: true }, select: { id: true, vorname: true, nachname: true, geburtstag: true, probezeitBis: true } }),
    chef ? db.bewerbung.count({ where: { status: "NEU" } }) : Promise.resolve(0),
  ]);

  const vorhanden = projekte.length ? await db.protokolleintrag.findMany({ where: { projektId: { in: projekte.map((p) => p.id) } }, select: { projektId: true, typ: true } }) : [];
  const liste: Aufgabe[] = [];

  for (const a of anrufe) {
    const alt = jetzt.getTime() - a.zeit.getTime() > ZIEL_STUNDEN * H;
    liste.push({
      id: `anruf-${a.id}`, gruppe: "rueckruf",
      titel: decrypt(a.anliegen) ?? "Zurückrufen",
      unter: [[a.name, a.nummer].filter(Boolean).join(" · ") || "Unbekannte Nummer", `seit ${kurzDatum(a.zeit)} ${berlinZeit(a.zeit)}`].join(" · "),
      href: "/anrufe", wann: a.zeit, ton: a.dringend ? "gefahr" : alt ? "warnung" : "info", aktion: "Anrufen",
    });
  }

  for (const p of anfragen) {
    const rest = ZIEL_STUNDEN - (jetzt.getTime() - p.empfangenAm.getTime()) / H;
    liste.push({
      id: `anfrage-${p.id}`, gruppe: "antwort",
      titel: p.betreff ?? "Anfrage beantworten",
      unter: `${p.von} · ${rest < 0 ? `seit ${Math.round(-rest)} h über der 24-Stunden-Frist` : `noch ${Math.max(1, Math.round(rest))} h bis zur 24-Stunden-Frist`}`,
      href: `/anfragen/${p.id}`, wann: p.empfangenAm, ton: p.dringend || rest < 0 ? "gefahr" : "warnung", aktion: "Antworten",
    });
  }

  for (const e of einsaetze) {
    const kunde = e.standort?.kunde ? kundenName(e.standort.kunde) : null;
    liste.push({
      id: `einsatz-${e.id}`, gruppe: "einsatz",
      titel: `Einsatz abschließen: ${e.titel}`,
      unter: [kunde, e.standort?.ort, `${kurzDatum(e.beginn)} ${berlinZeit(e.beginn)}`].filter(Boolean).join(" · "),
      href: `/plantafel/${e.id}`, wann: e.ende, ton: jetzt.getTime() - e.ende.getTime() > 2 * 86400_000 ? "warnung" : "info", aktion: "Abschließen",
    });
  }

  for (const p of projekte) {
    const offen = p.pflichtProtokolle.filter((t) => !vorhanden.some((x) => x.projektId === p.id && x.typ === t));
    if (!offen.length) continue;
    liste.push({
      id: `pflicht-${p.id}`, gruppe: "protokoll",
      titel: `Pflichtprotokoll fehlt: ${offen.map((t) => DEFINITIONEN[t as ProtokollTyp]?.kurz ?? t).join(", ")}`,
      unter: `#${p.nummer} ${p.titel} · ${kundenName(p.kunde)}`,
      href: `/auftraege/${p.id}`, ton: "warnung", aktion: "Ausfüllen",
    });
  }

  for (const a of anlagen) {
    const t = anlageTermine(a, jetzt);
    const kunde = kundenName(a.standort.kunde);
    const ort = a.standort.ort ?? a.standort.bezeichnung;
    for (const [was, wann, status] of [["Dichtheitsprüfung", t.naechsteDichtheit, t.statusDichtheit], ["Wartung", t.naechsteWartung, t.statusWartung]] as const) {
      if (!wann || (status !== "ueberfaellig" && status !== "bald")) continue;
      liste.push({
        id: `pruefung-${a.id}-${was}`, gruppe: "pruefung",
        titel: `${was} ${status === "ueberfaellig" ? "überfällig" : "fällig"}: ${a.bezeichnung}`,
        unter: `${kunde} · ${ort} · fällig ${kurzDatum(wann)}`,
        href: `/anlagen/${a.id}`, wann, ton: status === "ueberfaellig" ? "gefahr" : "warnung", aktion: "Einplanen",
      });
    }
    // Kein Erinnerungs-Vorschlag, wenn der Kunde Werbung widersprochen hat oder die Verarbeitung eingeschränkt ist (Art. 18, 21 DSGVO).
    const erinnernErlaubt = !a.standort.kunde.werbewiderspruchAm && !a.standort.kunde.einschraenkungAm;
    if (buero && erinnernErlaubt) {
      const was = erinnerungFaellig(t.naechsteDichtheit, a.letzteErinnerung, jetzt) ? "dichtheit" : erinnerungFaellig(t.naechsteWartung, a.letzteErinnerung, jetzt) ? "wartung" : null;
      if (was) {
        const wann = (was === "dichtheit" ? t.naechsteDichtheit : t.naechsteWartung)!;
        liste.push({
          id: `erinnern-${a.id}`, gruppe: "erinnern",
          titel: `Kunde erinnern: ${kunde}`,
          unter: `${was === "dichtheit" ? "Dichtheitsprüfung" : "Wartung"} · ${a.bezeichnung} · fällig ${kurzDatum(wann)}`,
          href: `/anlagen/${a.id}/erinnerung?was=${was}`, wann, ton: "info", aktion: "E-Mail vorbereiten",
        });
      }
    }
  }

  const eur = (n: number) => n.toLocaleString("de-DE", { style: "currency", currency: "EUR" });
  for (const r of rechnungen) {
    liste.push({
      id: `rechnung-${r.id}`, gruppe: "rechnung",
      titel: `Rechnung ${r.nummer ?? ""} überfällig`.replace("  ", " "),
      unter: `${kundenName(r.kunde)} · ${eur(r.brutto)} · fällig ${kurzDatum(r.faelligAm!)}`,
      href: `/belege/${r.id}`, wann: r.faelligAm!, ton: "gefahr", aktion: "Mahnen",
    });
  }
  for (const p of erledigtOhneRechnung) {
    liste.push({
      id: `abrechnen-${p.id}`, gruppe: "rechnung",
      titel: `Rechnung schreiben: #${p.nummer} ${p.titel}`,
      unter: `${kundenName(p.kunde)} · Auftrag erledigt, noch keine Rechnung`,
      href: `/auftraege/${p.id}?tab=angebote`, wann: p.geaendertAm, ton: "warnung", aktion: "Rechnung schreiben",
    });
  }

  for (const fz of fahrzeuge) for (const f of fahrzeugFristen(fz, jetzt)) {
    if (f.status === "ok") continue;
    liste.push({ id: `fahrzeug-${fz.id}-${f.was}`, gruppe: "frist", titel: `${f.was}: ${fz.kennzeichen}`, unter: `${f.status === "ueberfaellig" ? "abgelaufen" : "fällig"} ${kurzDatum(f.am)}`, href: `/fahrzeuge/${fz.id}`, wann: f.am, ton: f.status === "ueberfaellig" ? "gefahr" : "warnung" });
  }
  for (const v of versicherungen) {
    const f = versicherungFrist(v, jetzt);
    if (!f || f.status === "ok") continue;
    liste.push({ id: `versicherung-${v.id}`, gruppe: "frist", titel: `${f.was}: ${v.bezeichnung}`, unter: `bis ${kurzDatum(f.am)}`, href: `/versicherungen/${v.id}`, wann: f.am, ton: f.status === "ueberfaellig" ? "gefahr" : "warnung" });
  }
  for (const m of mitarbeiter) {
    if (m.geburtstag) {
      const g = naechsterGeburtstag(m.geburtstag, jetzt);
      if (g.inTagen <= 14) liste.push({ id: `geburtstag-${m.id}`, gruppe: "frist", titel: `Geburtstag: ${m.vorname} ${m.nachname} (${g.alter})`, unter: g.inTagen === 0 ? "heute" : `am ${kurzDatum(g.am)}`, href: chef ? `/personal/${m.id}` : "/plantafel", wann: g.am, ton: "info" });
    }
    if (chef && m.probezeitBis) {
      const t = tageBis(m.probezeitBis, jetzt);
      if (t >= 0 && t <= 30) liste.push({ id: `probezeit-${m.id}`, gruppe: "frist", titel: `Probezeit endet: ${m.vorname} ${m.nachname}`, unter: `am ${kurzDatum(m.probezeitBis)}`, href: `/personal/${m.id}`, wann: m.probezeitBis, ton: t <= 7 ? "warnung" : "info" });
    }
  }

  if (bewerbungen > 0) liste.push({ id: "bewerbungen", gruppe: "bewerbung", titel: `${bewerbungen} neue Bewerbung${bewerbungen === 1 ? "" : "en"} ansehen`, unter: "Bewerber warten auf eine Rückmeldung", href: "/personal/bewerbungen", ton: "warnung", aktion: "Ansehen" });

  return liste.sort((x, y) => RANG[x.ton] - RANG[y.ton] || (x.wann?.getTime() ?? Infinity) - (y.wann?.getTime() ?? Infinity));
}
