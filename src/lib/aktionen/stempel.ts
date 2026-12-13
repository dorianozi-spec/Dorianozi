"use server";
// Stempeluhr fürs Handy: Arbeit/Fahrt beginnen, Pause, weiter, Feierabend. Jeder stempelt nur für sich selbst.
import { revalidatePath } from "next/cache";
import type { ZeitArt } from "@prisma/client";
import { db } from "@/lib/db";
import { requireBenutzer, DARF_BEARBEITEN } from "@/lib/auth";
import { encrypt } from "@/lib/crypto";
import { protokoll } from "@/lib/protokoll";
import { text } from "@/lib/formdaten";
import { pauseAbschliessen } from "@/lib/zeit";
import type { FormZustand } from "@/components/formular";

const ARTEN: ZeitArt[] = ["ARBEIT", "FAHRT", "BUERO"];

async function ich() {
  const b = await requireBenutzer();
  const m = await db.mitarbeiter.findUnique({ where: { benutzerId: b.id }, select: { id: true } });
  return { b, m };
}

function neuLaden() {
  revalidatePath("/", "layout");
}

/** Laufenden Eintrag beenden; eine laufende Pause wird dabei mitgezählt. */
async function laufendenBeenden(mitarbeiterId: string, jetzt: Date) {
  const l = await db.zeiteintrag.findFirst({ where: { mitarbeiterId, ende: null } });
  if (l) await db.zeiteintrag.update({ where: { id: l.id }, data: { ende: jetzt, pauseMin: pauseAbschliessen(l, jetzt), pauseSeit: null } });
  return l;
}

/** Einsatz prüfen: Monteure dürfen nur auf eigene Einsätze buchen. */
async function erlaubterEinsatz(einsatzId: string | null, b: { id: string; rolle: string }) {
  if (!einsatzId) return null;
  const e = await db.einsatz.findUnique({ where: { id: einsatzId }, select: { id: true, projektId: true, mitarbeiter: { select: { benutzerId: true } } } });
  if (!e) return null;
  if (b.rolle === "MONTEUR" && !e.mitarbeiter.some((m) => m.benutzerId === b.id)) return null;
  return e;
}

export async function stempelStart(fd: FormData) {
  const { b, m } = await ich();
  if (!m) return;
  const jetzt = new Date();
  const art = String(fd.get("art") ?? "ARBEIT") as ZeitArt;
  const e = await erlaubterEinsatz(text(fd, "einsatzId"), b);
  await laufendenBeenden(m.id, jetzt);
  await db.zeiteintrag.create({ data: { mitarbeiterId: m.id, beginn: jetzt, art: ARTEN.includes(art) ? art : "ARBEIT", einsatzId: e?.id ?? null, projektId: e?.projektId ?? null } });
  neuLaden();
}

/** Von Fahrt auf Arbeit wechseln (oder umgekehrt). Auftrag bleibt, außer es wird ein anderer mitgegeben. */
export async function stempelWechsel(fd: FormData) {
  const { b, m } = await ich();
  if (!m) return;
  const jetzt = new Date();
  const art = String(fd.get("art") ?? "ARBEIT") as ZeitArt;
  const alt = await laufendenBeenden(m.id, jetzt);
  const neu = fd.has("einsatzId") ? await erlaubterEinsatz(text(fd, "einsatzId"), b) : null;
  const einsatzId = fd.has("einsatzId") ? neu?.id ?? null : alt?.einsatzId ?? null;
  const projektId = fd.has("einsatzId") ? neu?.projektId ?? null : alt?.projektId ?? null;
  await db.zeiteintrag.create({ data: { mitarbeiterId: m.id, beginn: jetzt, art: ARTEN.includes(art) ? art : "ARBEIT", einsatzId, projektId } });
  neuLaden();
}

export async function stempelPause() {
  const { m } = await ich();
  if (!m) return;
  const l = await db.zeiteintrag.findFirst({ where: { mitarbeiterId: m.id, ende: null } });
  if (l && !l.pauseSeit) await db.zeiteintrag.update({ where: { id: l.id }, data: { pauseSeit: new Date() } });
  neuLaden();
}

export async function stempelWeiter() {
  const { m } = await ich();
  if (!m) return;
  const jetzt = new Date();
  const l = await db.zeiteintrag.findFirst({ where: { mitarbeiterId: m.id, ende: null } });
  if (l?.pauseSeit) await db.zeiteintrag.update({ where: { id: l.id }, data: { pauseMin: pauseAbschliessen(l, jetzt), pauseSeit: null } });
  neuLaden();
}

export async function stempelEnde() {
  const { m } = await ich();
  if (!m) return;
  await laufendenBeenden(m.id, new Date());
  neuLaden();
}

/** Notiz des Monteurs ans Büro (z. B. "Filter Größe 3 mitbringen", "Kunde wünscht Angebot"). */
export async function einsatzRueckmeldung(id: string, _: FormZustand, fd: FormData): Promise<FormZustand> {
  const b = await requireBenutzer();
  const e = await db.einsatz.findUnique({ where: { id }, select: { id: true, mitarbeiter: { select: { benutzerId: true } } } });
  if (!e) return { fehler: "Einsatz nicht gefunden." };
  if (!DARF_BEARBEITEN.includes(b.rolle) && !e.mitarbeiter.some((m) => m.benutzerId === b.id)) return { fehler: "Nur das eingeteilte Team kann hier etwas eintragen." };
  const notiz = text(fd, "rueckmeldung");
  if (notiz && notiz.length > 4000) return { fehler: "Bitte kürzer fassen (höchstens 4.000 Zeichen)." };
  await db.einsatz.update({ where: { id }, data: { rueckmeldung: notiz ? encrypt(notiz) : null } });
  await protokoll(b.id, "geändert", "Einsatz", id, "Rückmeldung ans Büro");
  revalidatePath(`/plantafel/${id}`);
  return { ok: "Gespeichert. Das Büro sieht die Notiz am Einsatz." };
}
