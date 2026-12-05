"use server";
import { revalidatePath } from "next/cache";
import { db } from "@/lib/db";
import { requireBenutzer, NUR_ADMIN } from "@/lib/auth";
import { encrypt } from "@/lib/crypto";
import { text } from "@/lib/formdaten";
import { protokoll } from "@/lib/protokoll";
import { arbeitszeitSchreiben } from "@/lib/telematik";
import { tankCsvLesen, tankImportieren } from "@/lib/tanken";
import type { FormZustand } from "@/components/formular";

function neuLaden(fahrzeugId?: string | null) {
  revalidatePath("/fahrzeuge/fahrten");
  if (fahrzeugId) revalidatePath(`/fahrzeuge/${fahrzeugId}`);
}

export async function fahrtEinstufen(id: string, pruefung: "DIENSTLICH" | "PRIVAT", fd: FormData) {
  const b = await requireBenutzer(NUR_ADMIN);
  const f = await db.fahrt.update({ where: { id }, data: { pruefung, grund: encrypt(text(fd, "grund")), geprueftVon: b.name } });
  await protokoll(b.id, `Fahrt als ${pruefung === "PRIVAT" ? "privat" : "dienstlich"} eingestuft`, "Fahrzeug", f.fahrzeugId, f.beginn.toISOString());
  neuLaden(f.fahrzeugId);
}

export async function tankKlaeren(id: string, fd: FormData) {
  const b = await requireBenutzer(NUR_ADMIN);
  const t = await db.tankvorgang.update({ where: { id }, data: { pruefung: "GEKLAERT", notiz: encrypt(text(fd, "notiz")) } });
  await protokoll(b.id, "Tankvorgang geklärt", "Fahrzeug", t.fahrzeugId ?? "-", t.zeit.toISOString());
  neuLaden(t.fahrzeugId);
}

export async function tankCsvHochladen(_: FormZustand, fd: FormData): Promise<FormZustand> {
  const b = await requireBenutzer(NUR_ADMIN);
  const datei = fd.get("datei");
  if (!(datei instanceof File) || datei.size === 0) return { fehler: "Bitte eine CSV-Datei auswählen." };
  if (datei.size > 5_000_000) return { fehler: "Die Datei ist zu groß (max. 5 MB)." };
  const roh = Buffer.from(await datei.arrayBuffer());
  let inhalt = roh.toString("utf8");
  if (inhalt.includes("�")) inhalt = roh.toString("latin1"); // ältere Exporte in Windows-1252
  const { daten, fehler } = tankCsvLesen(inhalt);
  if (fehler) return { fehler };
  if (!daten.length) return { fehler: "In der Datei wurden keine Tankvorgänge gefunden." };
  const e = await tankImportieren(daten);
  await protokoll(b.id, "Tankdaten importiert", "Fahrzeug", "-", `${e.neu} neu, ${e.doppelt} doppelt, ${e.auffaellig} auffällig`);
  neuLaden();
  return { ok: `${e.neu} Tankvorgänge übernommen${e.doppelt ? `, ${e.doppelt} waren schon da` : ""}. ${e.auffaellig ? `⚠ ${e.auffaellig} auffällig – bitte prüfen.` : "Keine Auffälligkeiten."}` };
}

export async function arbeitszeitSpeichern(_: FormZustand, fd: FormData): Promise<FormZustand> {
  const b = await requireBenutzer(NUR_ADMIN);
  const tage = fd.getAll("tage").map(Number).filter((n) => n >= 0 && n <= 6);
  const von = text(fd, "von") ?? "06:30", bis = text(fd, "bis") ?? "17:30";
  if (!/^\d{2}:\d{2}$/.test(von) || !/^\d{2}:\d{2}$/.test(bis) || von >= bis) return { fehler: "Bitte eine gültige Arbeitszeit angeben." };
  const toleranzMin = Math.min(120, Math.max(0, Number(fd.get("toleranzMin")) || 0));
  await arbeitszeitSchreiben({ tage, von, bis, toleranzMin });
  await protokoll(b.id, "Arbeitszeit geändert", "Einstellung", "arbeitszeit", `${tage.join(",")} ${von}-${bis}`);
  neuLaden();
  return { ok: "Arbeitszeit gespeichert. Gilt für neue Fahrten und Tankvorgänge." };
}
