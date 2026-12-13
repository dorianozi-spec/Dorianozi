"use server";
import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { db } from "@/lib/db";
import { requireBenutzer, DARF_BEARBEITEN } from "@/lib/auth";
import { encrypt } from "@/lib/crypto";
import { datum, ganzzahl, text, zahl } from "@/lib/formdaten";
import { protokoll } from "@/lib/protokoll";
import { dateiEntfernen } from "@/lib/datenschutz/ablage";
import { rund } from "@/lib/kalkulation";
import type { FormZustand } from "@/components/formular";
import type { ProjektStatus, ZeitArt, ProtokollTyp } from "@prisma/client";
import { TYP_REIHENFOLGE } from "@/lib/protokolle";
import { offenePflichtprotokolle } from "@/lib/pflicht";
import { anfragenNachAuftrag } from "@/lib/anfragen-sync";

const STATI: ProjektStatus[] = ["ANFRAGE", "ANGEBOT", "AUFTRAG", "IN_ARBEIT", "ERLEDIGT", "ABGERECHNET", "VERLOREN"];

export async function projektSpeichern(id: string | null, _: FormZustand, fd: FormData): Promise<FormZustand> {
  const b = await requireBenutzer(DARF_BEARBEITEN);
  const titel = text(fd, "titel");
  const kundeId = text(fd, "kundeId");
  if (!titel || !kundeId) return { fehler: "Bitte Titel und Kunde angeben." };
  const status = String(fd.get("status") ?? "ANFRAGE") as ProjektStatus;
  const pflicht = fd.getAll("pflicht").map(String).filter((t): t is ProtokollTyp => TYP_REIHENFOLGE.includes(t as ProtokollTyp));
  const daten = { titel, kundeId, standortId: text(fd, "standortId"), status: STATI.includes(status) ? status : "ANFRAGE", beschreibung: encrypt(text(fd, "beschreibung")), pflichtProtokolle: pflicht };
  const p = id ? await db.projekt.update({ where: { id }, data: daten }) : await db.projekt.create({ data: daten });
  await protokoll(b.id, id ? "geändert" : "angelegt", "Projekt", p.id);
  await anfragenNachAuftrag(p.id, p.status, b.id);
  redirect(`/auftraege/${p.id}`);
}

export async function projektStatus(id: string, status: ProjektStatus) {
  const b = await requireBenutzer(DARF_BEARBEITEN);
  if (status === "ERLEDIGT" || status === "ABGERECHNET") {
    const offen = await offenePflichtprotokolle(id);
    if (offen.length) redirect(`/auftraege/${id}?pflicht=offen`);
  }
  await db.projekt.update({ where: { id }, data: { status } });
  await protokoll(b.id, "Status geändert", "Projekt", id, status);
  await anfragenNachAuftrag(id, status, b.id);
  revalidatePath(`/auftraege/${id}`);
  revalidatePath("/auftraege");
}

// ───────── Auftragsakte: Notizen & Dateien ─────────

export async function projektNotiz(projektId: string, _: FormZustand, fd: FormData): Promise<FormZustand> {
  const b = await requireBenutzer(DARF_BEARBEITEN);
  const t = text(fd, "notiz");
  if (!t) return { fehler: "Bitte eine Notiz eingeben." };
  await db.projektEintrag.create({ data: { projektId, art: "NOTIZ", benutzerId: b.id, text: encrypt(t) } });
  revalidatePath(`/auftraege/${projektId}`);
  return { ok: "Notiz gespeichert." };
}

export async function projektEintragLoeschen(id: string) {
  const b = await requireBenutzer(DARF_BEARBEITEN);
  const e = await db.projektEintrag.delete({ where: { id } });
  if (e.pfad) await dateiEntfernen(e.pfad); // Datenschutz: Datei wird mit dem Eintrag gelöscht
  await protokoll(b.id, `${e.art === "NOTIZ" ? "Notiz" : e.art === "EMAIL" ? "E-Mail" : "Datei"} gelöscht`, "Projekt", e.projektId);
  revalidatePath(`/auftraege/${e.projektId}`);
}

// ───────── Zeiterfassung ─────────

async function meinMitarbeiter(benutzerId: string) {
  return db.mitarbeiter.findUnique({ where: { benutzerId } });
}

const ZEITARTEN: ZeitArt[] = ["ARBEIT", "FAHRT", "BUERO"];

export async function zeitStarten(_: FormZustand, fd: FormData): Promise<FormZustand> {
  const b = await requireBenutzer();
  const m = await meinMitarbeiter(b.id);
  if (!m) return { fehler: "Ihr Login ist noch keinem Mitarbeiter zugeordnet. Bitte den Chef, das unter Personal zu verknüpfen." };
  const laeuft = await db.zeiteintrag.findFirst({ where: { mitarbeiterId: m.id, ende: null } });
  if (laeuft) await db.zeiteintrag.update({ where: { id: laeuft.id }, data: { ende: new Date() } });
  const art = String(fd.get("art") ?? "ARBEIT") as ZeitArt;
  await db.zeiteintrag.create({ data: { mitarbeiterId: m.id, beginn: new Date(), art: ZEITARTEN.includes(art) ? art : "ARBEIT", projektId: text(fd, "projektId"), notiz: text(fd, "notiz") } });
  revalidatePath("/zeiten");
  return { ok: "Zeit läuft." };
}

export async function zeitStoppen(id: string, _: FormZustand, fd: FormData): Promise<FormZustand> {
  const b = await requireBenutzer();
  const z = await db.zeiteintrag.findUnique({ where: { id }, include: { mitarbeiter: true } });
  if (!z || (z.mitarbeiter.benutzerId !== b.id && b.rolle === "MONTEUR")) return { fehler: "Nicht gefunden." };
  await db.zeiteintrag.update({ where: { id }, data: { ende: new Date(), pauseMin: ganzzahl(fd, "pauseMin") ?? z.pauseMin, notiz: text(fd, "notiz") ?? z.notiz } });
  revalidatePath("/zeiten");
  return { ok: "Gestoppt und gespeichert." };
}

function zeitAus(tag: Date, hhmm: string | null) {
  if (!hhmm || !/^\d{1,2}:\d{2}$/.test(hhmm)) return null;
  const [h, m] = hhmm.split(":").map(Number);
  const probe = new Date(Date.UTC(tag.getUTCFullYear(), tag.getUTCMonth(), tag.getUTCDate(), h, m));
  const berlin = new Date(probe.toLocaleString("en-US", { timeZone: "Europe/Berlin" }));
  const utc = new Date(probe.toLocaleString("en-US", { timeZone: "UTC" }));
  return new Date(probe.getTime() - (berlin.getTime() - utc.getTime()));
}

/** Nachtragen (Monteur für sich, Büro/Chef für alle). */
export async function zeitNachtragen(_: FormZustand, fd: FormData): Promise<FormZustand> {
  const b = await requireBenutzer();
  let mitarbeiterId = text(fd, "mitarbeiterId");
  if (b.rolle === "MONTEUR" || !mitarbeiterId) mitarbeiterId = (await meinMitarbeiter(b.id))?.id ?? null;
  if (!mitarbeiterId) return { fehler: "Kein Mitarbeiter zugeordnet." };
  const tag = datum(fd, "tag");
  const beginn = tag && zeitAus(tag, text(fd, "von"));
  const ende = tag && zeitAus(tag, text(fd, "bis"));
  if (!beginn || !ende || ende <= beginn) return { fehler: "Bitte Tag, Beginn und Ende angeben (Ende nach Beginn)." };
  const art = String(fd.get("art") ?? "ARBEIT") as ZeitArt;
  await db.zeiteintrag.create({ data: { mitarbeiterId, beginn, ende, pauseMin: ganzzahl(fd, "pauseMin") ?? 0, art: ZEITARTEN.includes(art) ? art : "ARBEIT", projektId: text(fd, "projektId"), notiz: text(fd, "notiz") } });
  revalidatePath("/zeiten");
  return { ok: "Zeit eingetragen." };
}

export async function zeitLoeschen(id: string) {
  const b = await requireBenutzer();
  const z = await db.zeiteintrag.findUnique({ where: { id }, include: { mitarbeiter: true } });
  if (!z) return;
  if (b.rolle === "MONTEUR" && (z.mitarbeiter.benutzerId !== b.id || Date.now() - z.beginn.getTime() > 7 * 86400_000)) return; // Monteure: nur eigene, max. 7 Tage zurück
  await db.zeiteintrag.delete({ where: { id } });
  await protokoll(b.id, "Arbeitszeit gelöscht", "Mitarbeiter", z.mitarbeiterId, z.beginn.toISOString().slice(0, 10));
  revalidatePath("/zeiten");
}

// ───────── Ausgaben (Eingangsrechnungen) ─────────

export async function ausgabeSpeichern(id: string | null, _: FormZustand, fd: FormData): Promise<FormZustand> {
  const b = await requireBenutzer(DARF_BEARBEITEN);
  const lieferant = text(fd, "lieferant");
  const mwstSatz = zahl(fd, "mwstSatz") ?? 19;
  let netto = zahl(fd, "netto");
  let brutto = zahl(fd, "brutto");
  if (netto === null && brutto !== null) netto = rund(brutto / (1 + mwstSatz / 100));
  if (brutto === null && netto !== null) brutto = rund(netto * (1 + mwstSatz / 100));
  if (!lieferant || netto === null || brutto === null) return { fehler: "Bitte Lieferant und Betrag (netto oder brutto) angeben." };
  const bezahlt = fd.get("bezahlt") === "on";
  const daten = {
    datum: datum(fd, "datum") ?? new Date(), lieferant, rechnungsNr: text(fd, "rechnungsNr"), kategorie: text(fd, "kategorie") ?? "Material",
    netto, brutto, mwstSatz, bezahlt, bezahltAm: bezahlt ? new Date() : null, projektId: text(fd, "projektId"), notiz: text(fd, "notiz"),
  };
  if (id) await db.ausgabe.update({ where: { id }, data: daten });
  else await db.ausgabe.create({ data: daten });
  await protokoll(b.id, id ? "geändert" : "angelegt", "Ausgabe", id ?? undefined);
  revalidatePath("/finanzen");
  revalidatePath("/finanzen/ausgaben");
  return { ok: "Ausgabe gespeichert." };
}

export async function ausgabeBezahlt(id: string) {
  await requireBenutzer(DARF_BEARBEITEN);
  await db.ausgabe.update({ where: { id }, data: { bezahlt: true, bezahltAm: new Date() } });
  revalidatePath("/finanzen/ausgaben");
}

export async function ausgabeLoeschen(id: string) {
  const b = await requireBenutzer(DARF_BEARBEITEN);
  const a = await db.ausgabe.delete({ where: { id } });
  if (a.datei) await dateiEntfernen(a.datei); // Belegdatei mitlöschen
  await protokoll(b.id, "gelöscht", "Ausgabe", id);
  revalidatePath("/finanzen/ausgaben");
}
