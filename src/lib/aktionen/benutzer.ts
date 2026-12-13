"use server";
import { revalidatePath } from "next/cache";
import { db } from "@/lib/db";
import { requireBenutzer, getSitzung, NUR_ADMIN, passwortHash, passwortPruefen, passwortRegelnFehler } from "@/lib/auth";
import { text } from "@/lib/formdaten";
import { protokoll } from "@/lib/protokoll";
import type { FormZustand } from "@/components/formular";

const ROLLEN = ["ADMIN", "BUERO", "MONTEUR"] as const;

export async function benutzerAnlegen(_: FormZustand, fd: FormData): Promise<FormZustand> {
  const admin = await requireBenutzer(NUR_ADMIN);
  const email = text(fd, "email")?.toLowerCase();
  const name = text(fd, "name");
  const pw = String(fd.get("passwort") ?? "");
  const rolle = String(fd.get("rolle"));
  if (!email || !name) return { fehler: "Bitte Name und E-Mail angeben." };
  if (!(ROLLEN as readonly string[]).includes(rolle)) return { fehler: "Ungültige Rolle." };
  const pf = passwortRegelnFehler(pw);
  if (pf) return { fehler: pf };
  if (await db.benutzer.findUnique({ where: { email } })) return { fehler: "Diese E-Mail ist bereits vergeben." };
  const b = await db.benutzer.create({
    data: { email, name, rolle: rolle as (typeof ROLLEN)[number], passwortHash: await passwortHash(pw) },
  });
  await protokoll(admin.id, "angelegt", "Benutzer", b.id, rolle);
  revalidatePath("/benutzer");
  return { ok: `${name} wurde angelegt. Beim ersten Login richtet die Person den Zwei-Faktor-Schutz ein.` };
}

export async function benutzerAktivUmschalten(id: string) {
  const admin = await requireBenutzer(NUR_ADMIN);
  if (id === admin.id) return;
  const b = await db.benutzer.findUniqueOrThrow({ where: { id } });
  await db.benutzer.update({ where: { id }, data: { aktiv: !b.aktiv } });
  if (b.aktiv) await db.sitzung.deleteMany({ where: { benutzerId: id } });
  await protokoll(admin.id, b.aktiv ? "deaktiviert" : "aktiviert", "Benutzer", id);
  revalidatePath("/benutzer");
}

export async function zweiFaktorZuruecksetzen(id: string) {
  const admin = await requireBenutzer(NUR_ADMIN);
  await db.benutzer.update({ where: { id }, data: { totpAktiv: false, totpSecret: null } });
  await db.sitzung.deleteMany({ where: { benutzerId: id } });
  await protokoll(admin.id, "2FA zurückgesetzt", "Benutzer", id);
  revalidatePath("/benutzer");
}

export async function passwortAendern(_: FormZustand, fd: FormData): Promise<FormZustand> {
  const b = await requireBenutzer();
  const alt = String(fd.get("alt") ?? "");
  const neu = String(fd.get("neu") ?? "");
  if (!(await passwortPruefen(b.passwortHash, alt))) return { fehler: "Das bisherige Passwort stimmt nicht." };
  const pf = passwortRegelnFehler(neu);
  if (pf) return { fehler: pf };
  if (neu !== String(fd.get("neu2") ?? "")) return { fehler: "Die beiden neuen Passwörter sind nicht gleich." };
  await db.benutzer.update({ where: { id: b.id }, data: { passwortHash: await passwortHash(neu) } });
  // Andere Geräte abmelden: Wer das alte Passwort kannte, bleibt nicht angemeldet.
  const jetzt = await getSitzung();
  const weg = await db.sitzung.deleteMany({ where: { benutzerId: b.id, ...(jetzt ? { id: { not: jetzt.id } } : {}) } });
  await protokoll(b.id, "Passwort geändert", "Benutzer", b.id, weg.count ? `${weg.count} andere Sitzung(en) beendet` : undefined);
  revalidatePath("/sicherheit");
  return { ok: weg.count ? `Passwort wurde geändert. Andere Geräte (${weg.count}) wurden abgemeldet.` : "Passwort wurde geändert." };
}

/** Mein Zugang: alle anderen Sitzungen dieses Benutzers beenden (z. B. Handy verloren). */
export async function andereSitzungenBeenden(_: FormZustand): Promise<FormZustand> {
  const b = await requireBenutzer();
  const jetzt = await getSitzung();
  if (!jetzt) return { fehler: "Bitte neu anmelden." };
  const weg = await db.sitzung.deleteMany({ where: { benutzerId: b.id, id: { not: jetzt.id } } });
  await protokoll(b.id, "Andere Sitzungen beendet", "Benutzer", b.id, `${weg.count} Sitzung(en)`);
  revalidatePath("/sicherheit");
  return { ok: weg.count ? `${weg.count} andere Sitzung${weg.count === 1 ? "" : "en"} beendet.` : "Es gab keine anderen Sitzungen." };
}
