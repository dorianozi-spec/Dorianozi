"use server";
import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { db } from "@/lib/db";
import { requireBenutzer, DARF_BEARBEITEN, NUR_ADMIN } from "@/lib/auth";
import { encrypt } from "@/lib/crypto";
import { dublettenSuchen } from "@/lib/dubletten";
import { text } from "@/lib/formdaten";
import { protokoll } from "@/lib/protokoll";
import { kundeLoeschPruefung, kundeVollstaendigLoeschen } from "@/lib/datenschutz/kunde-loeschen";
import type { FormZustand } from "@/components/formular";

function kundenDaten(fd: FormData) {
  const typ = fd.get("typ") === "PRIVAT" ? "PRIVAT" : "GEWERBE";
  return {
    typ: typ as "PRIVAT" | "GEWERBE",
    firma: text(fd, "firma"),
    anrede: text(fd, "anrede"),
    vorname: text(fd, "vorname"),
    nachname: text(fd, "nachname"),
    strasse: text(fd, "strasse"),
    plz: text(fd, "plz"),
    ort: text(fd, "ort"),
    email: encrypt(text(fd, "email")),
    telefon: encrypt(text(fd, "telefon")),
    mobil: encrypt(text(fd, "mobil")),
    notizen: encrypt(text(fd, "notizen")),
  };
}

function pruefen(d: ReturnType<typeof kundenDaten>): string | null {
  if (d.typ === "GEWERBE" && !d.firma) return "Bitte den Firmennamen angeben.";
  if (d.typ === "PRIVAT" && !d.nachname) return "Bitte den Nachnamen angeben.";
  return null;
}

export async function kundeAnlegen(_: FormZustand, fd: FormData): Promise<FormZustand> {
  const b = await requireBenutzer(DARF_BEARBEITEN);
  const d = kundenDaten(fd);
  const f = pruefen(d);
  if (f) return { fehler: f };
  // Kontrollierte Dublettenprüfung: Treffer anzeigen, der Mensch entscheidet ("Trotzdem neu anlegen")
  if (fd.get("trotzdem") !== "1") {
    const dubletten = await dublettenSuchen({ firma: d.firma, vorname: d.vorname, nachname: d.nachname, plz: d.plz, ort: d.ort, emails: [text(fd, "email")], telefone: [text(fd, "telefon"), text(fd, "mobil")] });
    if (dubletten.length) return { dubletten };
  }
  const k = await db.kunde.create({ data: d });
  await protokoll(b.id, "angelegt", "Kunde", k.id, `Kd-Nr. ${k.kundennummer}`);
  redirect(`/kunden/${k.id}`);
}

export async function kundeSpeichern(id: string, _: FormZustand, fd: FormData): Promise<FormZustand> {
  const b = await requireBenutzer(DARF_BEARBEITEN);
  const d = kundenDaten(fd);
  const f = pruefen(d);
  if (f) return { fehler: f };
  await db.kunde.update({ where: { id }, data: d });
  await protokoll(b.id, "geändert", "Kunde", id);
  revalidatePath(`/kunden/${id}`);
  redirect(`/kunden/${id}`);
}

export async function kundeLoeschen(id: string) {
  const b = await requireBenutzer(NUR_ADMIN);
  // Datenschutz-Modul: nur löschen, wenn keine Aufbewahrungspflicht und keine Sperre besteht; sonst Erklärung
  // auf der Datenschutz-Seite des Kunden (dort: Löschung per Anfrage = Rest sperren statt löschen).
  const p = await kundeLoeschPruefung(id);
  if (!p.gefunden) redirect("/kunden");
  if (p.pflichten.length || p.gesperrt) redirect(`/datenschutz/person?kunde=${id}&hinweis=pflicht`);
  await kundeVollstaendigLoeschen(id, "MANUELL");
  await protokoll(b.id, "vollständig gelöscht", "Kunde", id, `Kd-Nr. ${p.kundennummer}`, { kategorie: "datenschutz" });
  redirect("/kunden");
}

export async function ansprechpartnerAnlegen(kundeId: string, _: FormZustand, fd: FormData): Promise<FormZustand> {
  const b = await requireBenutzer(DARF_BEARBEITEN);
  const name = text(fd, "name");
  if (!name) return { fehler: "Bitte einen Namen angeben." };
  const a = await db.ansprechpartner.create({
    data: { kundeId, name, funktion: text(fd, "funktion"), telefon: encrypt(text(fd, "telefon")), email: encrypt(text(fd, "email")) },
  });
  await protokoll(b.id, "angelegt", "Ansprechpartner", a.id);
  revalidatePath(`/kunden/${kundeId}`);
  return { ok: `${name} wurde hinzugefügt.` };
}

export async function ansprechpartnerLoeschen(id: string, kundeId: string) {
  const b = await requireBenutzer(DARF_BEARBEITEN);
  await db.ansprechpartner.delete({ where: { id } });
  await protokoll(b.id, "gelöscht", "Ansprechpartner", id);
  revalidatePath(`/kunden/${kundeId}`);
}
