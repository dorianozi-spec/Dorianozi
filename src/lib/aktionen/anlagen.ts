"use server";
import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { db } from "@/lib/db";
import { requireBenutzer, DARF_BEARBEITEN } from "@/lib/auth";
import { darfAnlage } from "@/lib/objektrechte";
import { encrypt } from "@/lib/crypto";
import { datum, ganzzahl, haken, text, zahl } from "@/lib/formdaten";
import { protokoll } from "@/lib/protokoll";
import { fgasPflichtBis } from "@/lib/datenschutz/loeschsperre";
import type { FormZustand } from "@/components/formular";

const ARTEN = ["KLIMA", "KAELTE", "WAERMEPUMPE"] as const;

function daten(fd: FormData) {
  const art = String(fd.get("art"));
  return {
    bezeichnung: text(fd, "bezeichnung") ?? "",
    art: (ARTEN as readonly string[]).includes(art) ? (art as (typeof ARTEN)[number]) : "KLIMA",
    hersteller: text(fd, "hersteller"),
    modell: text(fd, "modell"),
    seriennummer: text(fd, "seriennummer"),
    baujahr: ganzzahl(fd, "baujahr"),
    inbetriebnahme: datum(fd, "inbetriebnahme"),
    kaeltemittel: text(fd, "kaeltemittel"),
    fuellmengeKg: zahl(fd, "fuellmengeKg"),
    hermetisch: haken(fd, "hermetisch"),
    leckageerkennung: haken(fd, "leckageerkennung"),
    letzteDichtheitspruefung: datum(fd, "letzteDichtheitspruefung"),
    letzteWartung: datum(fd, "letzteWartung"),
    wartungsintervallMonate: ganzzahl(fd, "wartungsintervallMonate") ?? 12,
    notizen: encrypt(text(fd, "notizen")),
  };
}

function pruefen(d: ReturnType<typeof daten>): string | null {
  if (!d.bezeichnung) return "Bitte eine Bezeichnung angeben (z. B. „Kühlzelle 1“ oder „Split Büro EG“).";
  if (d.fuellmengeKg !== null && (d.fuellmengeKg < 0 || d.fuellmengeKg > 100000)) return "Die Füllmenge ist nicht plausibel.";
  if (d.wartungsintervallMonate < 1 || d.wartungsintervallMonate > 120) return "Das Wartungsintervall muss zwischen 1 und 120 Monaten liegen.";
  return null;
}

export async function anlageAnlegen(standortId: string, _: FormZustand, fd: FormData): Promise<FormZustand> {
  const b = await requireBenutzer(DARF_BEARBEITEN);
  const d = daten(fd);
  const f = pruefen(d);
  if (f) return { fehler: f };
  const a = await db.anlage.create({ data: { ...d, standortId } });
  await protokoll(b.id, "angelegt", "Anlage", a.id);
  redirect(`/anlagen/${a.id}`);
}

export async function anlageSpeichern(id: string, _: FormZustand, fd: FormData): Promise<FormZustand> {
  const b = await requireBenutzer(DARF_BEARBEITEN);
  const d = daten(fd);
  const f = pruefen(d);
  if (f) return { fehler: f };
  await db.anlage.update({ where: { id }, data: d });
  await protokoll(b.id, "geändert", "Anlage", id);
  redirect(`/anlagen/${id}`);
}

/** Schnell-Eintrag (auch für Monteure): Prüfung oder Wartung heute erledigt. */
export async function pruefungErledigt(id: string, was: "dichtheit" | "wartung", _: FormZustand, fd: FormData): Promise<FormZustand> {
  const b = await requireBenutzer();
  if (!(await darfAnlage(b, id))) return { fehler: "Anlage nicht gefunden." }; // Monteure: nur Anlagen ihrer Einsätze
  const am = datum(fd, "am") ?? new Date();
  await db.anlage.update({
    where: { id },
    data: was === "dichtheit" ? { letzteDichtheitspruefung: am } : { letzteWartung: am },
  });
  await protokoll(b.id, was === "dichtheit" ? "Dichtheitsprüfung eingetragen" : "Wartung eingetragen", "Anlage", id);
  revalidatePath(`/anlagen/${id}`);
  return { ok: "Eingetragen." };
}

export async function anlageLoeschen(id: string) {
  const b = await requireBenutzer(DARF_BEARBEITEN);
  const bis = await fgasPflichtBis({ anlageId: id }); // Datenschutz/F-Gas: Pflichtunterlagen nicht per Kaskade mitlöschen
  if (bis) redirect(`/anlagen/${id}?loeschen=gesperrt&bis=${bis.toLocaleDateString("sv-SE", { timeZone: "Europe/Berlin" })}`);
  const a = await db.anlage.delete({ where: { id } });
  await protokoll(b.id, "gelöscht", "Anlage", id);
  redirect(`/standorte/${a.standortId}`);
}

/** Vermerkt, dass der Kunde erinnert wurde (nach dem Öffnen in Outlook). */
export async function erinnerungVermerken(id: string, was: string) {
  const b = await requireBenutzer(DARF_BEARBEITEN);
  const kunde = (await db.anlage.findUnique({ where: { id }, select: { standort: { select: { kunde: { select: { werbewiderspruchAm: true, einschraenkungAm: true } } } } } }))?.standort.kunde;
  if (!kunde || kunde.werbewiderspruchAm || kunde.einschraenkungAm) redirect(`/anlagen/${id}/erinnerung`);
  await db.anlage.update({ where: { id }, data: { letzteErinnerung: new Date() } });
  await protokoll(b.id, `Kunde erinnert (${was === "wartung" ? "Wartung" : "Dichtheitsprüfung"})`, "Anlage", id);
  revalidatePath("/");
  redirect(`/anlagen/${id}`);
}
