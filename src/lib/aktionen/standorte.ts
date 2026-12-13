"use server";
import { redirect } from "next/navigation";
import { db } from "@/lib/db";
import { requireBenutzer, DARF_BEARBEITEN } from "@/lib/auth";
import { encrypt } from "@/lib/crypto";
import { text } from "@/lib/formdaten";
import { protokoll } from "@/lib/protokoll";
import { fgasPflichtBis } from "@/lib/datenschutz/loeschsperre";
import type { FormZustand } from "@/components/formular";

function daten(fd: FormData) {
  return {
    bezeichnung: text(fd, "bezeichnung") ?? "",
    strasse: text(fd, "strasse"),
    plz: text(fd, "plz"),
    ort: text(fd, "ort"),
    kontaktVorOrt: text(fd, "kontaktVorOrt"),
    telefonVorOrt: encrypt(text(fd, "telefonVorOrt")),
    zugangsinfo: encrypt(text(fd, "zugangsinfo")),
    notizen: encrypt(text(fd, "notizen")),
  };
}

export async function standortAnlegen(kundeId: string, _: FormZustand, fd: FormData): Promise<FormZustand> {
  const b = await requireBenutzer(DARF_BEARBEITEN);
  const d = daten(fd);
  if (!d.bezeichnung) return { fehler: "Bitte eine Bezeichnung angeben (z. B. „Hauptsitz“ oder „Filiale Nord“)." };
  const s = await db.standort.create({ data: { ...d, kundeId } });
  await protokoll(b.id, "angelegt", "Standort", s.id);
  redirect(`/standorte/${s.id}`);
}

export async function standortSpeichern(id: string, _: FormZustand, fd: FormData): Promise<FormZustand> {
  const b = await requireBenutzer(DARF_BEARBEITEN);
  const d = daten(fd);
  if (!d.bezeichnung) return { fehler: "Bitte eine Bezeichnung angeben." };
  await db.standort.update({ where: { id }, data: d });
  await protokoll(b.id, "geändert", "Standort", id);
  redirect(`/standorte/${id}`);
}

export async function standortLoeschen(id: string) {
  const b = await requireBenutzer(DARF_BEARBEITEN);
  const bis = await fgasPflichtBis({ standortId: id }); // Datenschutz/F-Gas: Pflichtunterlagen nicht per Kaskade mitlöschen
  if (bis) redirect(`/standorte/${id}?loeschen=gesperrt&bis=${bis.toLocaleDateString("sv-SE", { timeZone: "Europe/Berlin" })}`);
  const s = await db.standort.delete({ where: { id } });
  await protokoll(b.id, "gelöscht", "Standort", id);
  redirect(`/kunden/${s.kundeId}`);
}
