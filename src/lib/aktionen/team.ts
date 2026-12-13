"use server";
import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { db } from "@/lib/db";
import { requireBenutzer, DARF_BEARBEITEN, NUR_ADMIN } from "@/lib/auth";
import { darfEinsatz } from "@/lib/objektrechte";
import { encrypt } from "@/lib/crypto";
import { datum, text, zahl } from "@/lib/formdaten";
import { protokoll } from "@/lib/protokoll";
import { arbeitszeitPflichtBis } from "@/lib/datenschutz/loeschsperre";
import { stammAuslesen, stammFehlt } from "@/lib/stamm";
import { MITARBEITER_GRUPPEN, FAHRZEUG_GRUPPEN, VERSICHERUNG_GRUPPEN, arbeitstage } from "@/lib/team";
import type { FormZustand } from "@/components/formular";
import type { ProtokollTyp } from "@prisma/client";
import { DEFINITIONEN, TYP_REIHENFOLGE } from "@/lib/protokolle";
import { mappenStand } from "@/lib/mappe";
import type { Prisma } from "@prisma/client";

// ───────── Personal (nur Chef) ─────────

export async function mitarbeiterSpeichern(id: string | null, _: FormZustand, fd: FormData): Promise<FormZustand> {
  const b = await requireBenutzer(NUR_ADMIN);
  const d = stammAuslesen(MITARBEITER_GRUPPEN, fd);
  const f = stammFehlt(MITARBEITER_GRUPPEN, d);
  if (f) return { fehler: f };
  const benutzerId = text(fd, "benutzerId");
  if (benutzerId) {
    const belegt = await db.mitarbeiter.findFirst({ where: { benutzerId, NOT: id ? { id } : undefined } });
    if (belegt) return { fehler: "Dieser Login ist schon mit einem anderen Mitarbeiter verknüpft." };
  }
  if (d.urlaubstage === null) d.urlaubstage = 30;
  const daten = { ...d, benutzerId } as Prisma.MitarbeiterUncheckedCreateInput;
  const m = id ? await db.mitarbeiter.update({ where: { id }, data: daten }) : await db.mitarbeiter.create({ data: daten });
  await protokoll(b.id, id ? "geändert" : "angelegt", "Mitarbeiter", m.id);
  redirect(`/personal/${m.id}`);
}

export async function mitarbeiterLoeschen(id: string) {
  const b = await requireBenutzer(NUR_ADMIN);
  const bis = await arbeitszeitPflichtBis(id); // § 16 Abs. 2 ArbZG: Zeiten nicht per Kaskade mitlöschen
  if (bis) redirect(`/personal/${id}?loeschen=gesperrt&bis=${bis.toLocaleDateString("sv-SE", { timeZone: "Europe/Berlin" })}`);
  await db.mitarbeiter.delete({ where: { id } });
  await protokoll(b.id, "gelöscht", "Mitarbeiter", id);
  redirect("/personal");
}

const EREIGNISSE = ["VERTRAG", "LOHN", "SCHULUNG", "GESPRAECH", "ABMAHNUNG", "SONSTIGES"] as const;

export async function ereignisHinzufuegen(mitarbeiterId: string, _: FormZustand, fd: FormData): Promise<FormZustand> {
  const b = await requireBenutzer(NUR_ADMIN);
  const art = String(fd.get("art")) as (typeof EREIGNISSE)[number];
  const t = text(fd, "text");
  if (!EREIGNISSE.includes(art) || !t) return { fehler: "Bitte Art und Text angeben." };
  await db.personalEreignis.create({ data: { mitarbeiterId, art, datum: datum(fd, "datum") ?? new Date(), text: encrypt(t)! } });
  await protokoll(b.id, "Eintrag Personalakte", "Mitarbeiter", mitarbeiterId);
  revalidatePath(`/personal/${mitarbeiterId}`);
  return { ok: "Eingetragen." };
}

export async function ereignisLoeschen(id: string, mitarbeiterId: string) {
  const b = await requireBenutzer(NUR_ADMIN);
  await db.personalEreignis.delete({ where: { id } });
  await protokoll(b.id, "Eintrag Personalakte gelöscht", "Mitarbeiter", mitarbeiterId);
  revalidatePath(`/personal/${mitarbeiterId}`);
}

const ABWESENHEITEN = ["URLAUB", "KRANK", "SCHULUNG", "BERUFSSCHULE", "SONSTIGES"] as const;

export async function abwesenheitEintragen(festerMitarbeiter: string | null, _: FormZustand, fd: FormData): Promise<FormZustand> {
  const b = await requireBenutzer(DARF_BEARBEITEN);
  const mitarbeiterId = festerMitarbeiter ?? text(fd, "mitarbeiterId");
  const art = String(fd.get("art")) as (typeof ABWESENHEITEN)[number];
  const von = datum(fd, "von");
  const bis = datum(fd, "bis") ?? von;
  if (!mitarbeiterId || !von || !bis || !ABWESENHEITEN.includes(art)) return { fehler: "Bitte Mitarbeiter, Art und Zeitraum angeben." };
  if (bis < von) return { fehler: "Das Ende liegt vor dem Beginn." };
  const tage = zahl(fd, "tage") ?? arbeitstage(von, bis);
  await db.abwesenheit.create({ data: { mitarbeiterId, art, von, bis, tage, notiz: encrypt(text(fd, "notiz")) } }); // Notiz verschlüsselt (kann Gesundheitsangaben enthalten)
  await protokoll(b.id, "Abwesenheit eingetragen", "Mitarbeiter", mitarbeiterId);
  revalidatePath("/plantafel");
  revalidatePath(`/personal/${mitarbeiterId}`);
  return { ok: `Eingetragen (${tage} Arbeitstage).` };
}

export async function abwesenheitLoeschen(id: string) {
  const b = await requireBenutzer(DARF_BEARBEITEN);
  const a = await db.abwesenheit.delete({ where: { id } });
  await protokoll(b.id, "Abwesenheit gelöscht", "Mitarbeiter", a.mitarbeiterId);
  revalidatePath("/plantafel");
  revalidatePath(`/personal/${a.mitarbeiterId}`);
}

export async function ausruestungAusgeben(mitarbeiterId: string, _: FormZustand, fd: FormData): Promise<FormZustand> {
  await requireBenutzer(DARF_BEARBEITEN);
  const gegenstand = text(fd, "gegenstand");
  if (!gegenstand) return { fehler: "Bitte den Gegenstand angeben." };
  await db.ausruestung.create({ data: { mitarbeiterId, gegenstand, seriennummer: text(fd, "seriennummer"), ausgegebenAm: datum(fd, "ausgegebenAm") ?? new Date(), notiz: text(fd, "notiz") } });
  revalidatePath(`/personal/${mitarbeiterId}`);
  return { ok: "Ausgabe eingetragen." };
}

export async function ausruestungZurueck(id: string) {
  await requireBenutzer(DARF_BEARBEITEN);
  const a = await db.ausruestung.update({ where: { id }, data: { zurueckAm: new Date() } });
  revalidatePath(`/personal/${a.mitarbeiterId}`);
}

// ───────── Fahrzeuge ─────────

export async function fahrzeugSpeichern(id: string | null, _: FormZustand, fd: FormData): Promise<FormZustand> {
  const b = await requireBenutzer(DARF_BEARBEITEN);
  const d = stammAuslesen(FAHRZEUG_GRUPPEN, fd);
  const f = stammFehlt(FAHRZEUG_GRUPPEN, d);
  if (f) return { fehler: f };
  d.kennzeichen = String(d.kennzeichen).toUpperCase();
  const daten = { ...d, mitarbeiterId: text(fd, "mitarbeiterId"), kmStandAm: d.kmStand ? new Date() : null } as Prisma.FahrzeugUncheckedCreateInput;
  const doppelt = await db.fahrzeug.findFirst({ where: { kennzeichen: daten.kennzeichen, NOT: id ? { id } : undefined } });
  if (doppelt) return { fehler: "Ein Fahrzeug mit diesem Kennzeichen gibt es schon." };
  const x = id ? await db.fahrzeug.update({ where: { id }, data: daten }) : await db.fahrzeug.create({ data: daten });
  await protokoll(b.id, id ? "geändert" : "angelegt", "Fahrzeug", x.id);
  redirect(`/fahrzeuge/${x.id}`);
}

export async function fahrzeugLoeschen(id: string) {
  const b = await requireBenutzer(NUR_ADMIN);
  await db.fahrzeug.delete({ where: { id } });
  await protokoll(b.id, "gelöscht", "Fahrzeug", id);
  redirect("/fahrzeuge");
}

/** km-Stand darf jeder eintragen (z. B. Monteur vom Handy). */
export async function kmStandEintragen(id: string, _: FormZustand, fd: FormData): Promise<FormZustand> {
  await requireBenutzer();
  const km = zahl(fd, "km");
  if (km === null || km < 0) return { fehler: "Bitte den km-Stand eingeben." };
  await db.fahrzeug.update({ where: { id }, data: { kmStand: Math.round(km), kmStandAm: new Date() } });
  revalidatePath(`/fahrzeuge/${id}`);
  return { ok: "km-Stand gespeichert." };
}

// ───────── Versicherungen (nur Chef) ─────────

export async function versicherungSpeichern(id: string | null, _: FormZustand, fd: FormData): Promise<FormZustand> {
  const b = await requireBenutzer(NUR_ADMIN);
  const d = stammAuslesen(VERSICHERUNG_GRUPPEN, fd);
  const f = stammFehlt(VERSICHERUNG_GRUPPEN, d);
  if (f) return { fehler: f };
  if (d.kuendigungsfristMonate === null) d.kuendigungsfristMonate = 3;
  const daten = { ...d, fahrzeugId: text(fd, "fahrzeugId") } as Prisma.VersicherungUncheckedCreateInput;
  const x = id ? await db.versicherung.update({ where: { id }, data: daten }) : await db.versicherung.create({ data: daten });
  await protokoll(b.id, id ? "geändert" : "angelegt", "Versicherung", x.id);
  redirect(`/versicherungen?gespeichert=${x.id}`);
}

export async function versicherungLoeschen(id: string) {
  const b = await requireBenutzer(NUR_ADMIN);
  await db.versicherung.delete({ where: { id } });
  await protokoll(b.id, "gelöscht", "Versicherung", id);
  redirect("/versicherungen");
}

// ───────── Plantafel ─────────

const EINSATZARTEN = ["WARTUNG", "DICHTHEIT", "REPARATUR", "MONTAGE", "NOTDIENST", "BESICHTIGUNG", "SONSTIGES"] as const;

function zeitpunkt(tag: Date, hhmm: string | null, standard: string) {
  const [h, m] = (hhmm && /^\d{1,2}:\d{2}$/.test(hhmm) ? hhmm : standard).split(":").map(Number);
  // Eingaben sind deutsche Ortszeit; wir speichern UTC. Sommer-/Winterzeit über Intl ermitteln.
  const probe = new Date(Date.UTC(tag.getUTCFullYear(), tag.getUTCMonth(), tag.getUTCDate(), h, m));
  const berlin = new Date(probe.toLocaleString("en-US", { timeZone: "Europe/Berlin" }));
  const utc = new Date(probe.toLocaleString("en-US", { timeZone: "UTC" }));
  return new Date(probe.getTime() - (berlin.getTime() - utc.getTime()));
}

export async function einsatzSpeichern(id: string | null, _: FormZustand, fd: FormData): Promise<FormZustand> {
  const b = await requireBenutzer(DARF_BEARBEITEN);
  const tag = datum(fd, "tag");
  const art = String(fd.get("art")) as (typeof EINSATZARTEN)[number];
  const mitarbeiter = fd.getAll("mitarbeiter").map(String).filter(Boolean);
  if (!tag) return { fehler: "Bitte einen Tag wählen." };
  if (mitarbeiter.length === 0) return { fehler: "Bitte mindestens einen Mitarbeiter auswählen." };
  const bisTag = datum(fd, "bisTag") ?? tag;
  const beginn = zeitpunkt(tag, text(fd, "von"), "08:00");
  const ende = zeitpunkt(bisTag, text(fd, "bis"), "16:00");
  if (ende <= beginn) return { fehler: "Das Ende muss nach dem Beginn liegen." };
  const anlageId = text(fd, "anlageId");
  let standortId = text(fd, "standortId");
  let titel = text(fd, "titel");
  if (anlageId) {
    const a = await db.anlage.findUnique({ where: { id: anlageId }, include: { standort: { include: { kunde: true } } } });
    if (a) {
      standortId = a.standortId;
      titel ??= `${a.bezeichnung} · ${a.standort.kunde.firma ?? a.standort.kunde.nachname ?? ""}`.trim();
    }
  } else if (standortId && !titel) {
    const s = await db.standort.findUnique({ where: { id: standortId }, include: { kunde: true } });
    if (s) titel = `${s.kunde.firma ?? s.kunde.nachname ?? ""} · ${s.bezeichnung}`;
  }
  if (!titel) return { fehler: "Bitte einen Titel angeben oder einen Kunden/Standort wählen." };
  const daten = {
    titel,
    art: EINSATZARTEN.includes(art) ? art : "SONSTIGES",
    beginn,
    ende,
    anlageId,
    standortId,
    fahrzeugId: text(fd, "fahrzeugId"),
    projektId: text(fd, "projektId"),
    notiz: encrypt(text(fd, "notiz")),
    protokolle: await vorgegebeneProtokolle(fd, text(fd, "projektId")),
  };
  const verbinden = mitarbeiter.map((mid) => ({ id: mid }));
  const e = id
    ? await db.einsatz.update({ where: { id }, data: { ...daten, mitarbeiter: { set: verbinden } } })
    : await db.einsatz.create({ data: { ...daten, mitarbeiter: { connect: verbinden } } });
  await protokoll(b.id, id ? "geändert" : "angelegt", "Einsatz", e.id);
  redirect(`/plantafel?woche=${tag.toISOString().slice(0, 10)}&neu=${e.id}`);
}

/** Vom Büro gewählte Protokolle + Pflichtprotokolle des Projekts (die kann man nicht vergessen). */
async function vorgegebeneProtokolle(fd: FormData, projektId: string | null): Promise<ProtokollTyp[]> {
  const s = new Set(fd.getAll("protokolle").map(String));
  if (projektId) {
    const p = await db.projekt.findUnique({ where: { id: projektId }, select: { pflichtProtokolle: true } });
    p?.pflichtProtokolle.forEach((t) => s.add(t));
  }
  return TYP_REIHENFOLGE.filter((t) => s.has(t));
}

function bild(fd: FormData, name: string): string | null {
  const v = fd.get(name);
  if (typeof v !== "string" || !v.startsWith("data:image/png;base64,") || v.length > 400_000) return null;
  return v;
}

/** Abschluss vor Ort: Kunde und Monteur unterschreiben einmal – die Unterschrift gilt für alle Protokolle des Einsatzes. */
export async function einsatzAbschliessen(id: string, _: FormZustand, fd: FormData): Promise<FormZustand> {
  const b = await requireBenutzer();
  const e = (await darfEinsatz(b, id)) ? await db.einsatz.findUnique({ where: { id } }) : null; // Monteure: nur eigene
  if (!e) return { fehler: "Einsatz nicht gefunden." };
  if (e.abgeschlossenAm) return { fehler: "Der Einsatz ist schon abgeschlossen." };
  const stand = await mappenStand(id, e.protokolle);
  if (stand.offen.length) return { fehler: `Es fehlen noch Protokolle: ${stand.offen.map((p) => DEFINITIONEN[p.typ].kurz).join(", ")}.` };
  if (!stand.protokolle.length) return { fehler: "Es wurde noch kein Protokoll ausgefüllt." };
  const unterzeichner = text(fd, "unterzeichner");
  const kunde = bild(fd, "unterschriftKunde");
  const monteur = bild(fd, "unterschriftMonteur");
  if (!unterzeichner) return { fehler: "Bitte den Namen des Kunden eintragen." };
  if (!kunde) return { fehler: "Bitte den Kunden unterschreiben lassen." };
  if (!monteur) return { fehler: "Bitte auch als Monteur unterschreiben." };
  const bewertung = Number(fd.get("bewertung"));
  await db.$transaction([
    db.protokolleintrag.updateMany({ where: { einsatzId: id, unterschriftKunde: null }, data: { unterschriftKunde: encrypt(kunde), unterzeichner } }),
    db.protokolleintrag.updateMany({ where: { einsatzId: id, unterschriftMonteur: null }, data: { unterschriftMonteur: encrypt(monteur) } }),
    db.einsatz.update({
      where: { id },
      data: { erledigt: true, abgeschlossenAm: new Date(), unterzeichner, unterschriftKunde: encrypt(kunde), bewertung: bewertung >= 1 && bewertung <= 5 ? bewertung : null, bewertungText: encrypt(text(fd, "bewertungText")) },
    }),
  ]);
  await protokoll(b.id, "vom Kunden unterschrieben", "Einsatz", id, `${stand.protokolle.length} Protokolle${bewertung ? `, Bewertung ${bewertung}/5` : ""}`);
  revalidatePath("/");
  revalidatePath("/plantafel");
  if (e.projektId) revalidatePath(`/auftraege/${e.projektId}`);
  redirect(`/plantafel/${id}?abgeschlossen=1`);
}

export async function einsatzLoeschen(id: string) {
  const b = await requireBenutzer(DARF_BEARBEITEN);
  await db.einsatz.delete({ where: { id } });
  await protokoll(b.id, "gelöscht", "Einsatz", id);
  redirect("/plantafel");
}

export async function einsatzErledigt(id: string, erledigt: boolean) {
  const b = await requireBenutzer();
  // Monteure haken nur Einsätze ab, für die sie eingeteilt sind
  if (b.rolle === "MONTEUR" && !(await db.einsatz.count({ where: { id, mitarbeiter: { some: { benutzerId: b.id } } } }))) return;
  await db.einsatz.update({ where: { id }, data: { erledigt } });
  revalidatePath("/auftraege/meine");
  revalidatePath("/plantafel");
  revalidatePath(`/plantafel/${id}`);
  revalidatePath("/");
}
