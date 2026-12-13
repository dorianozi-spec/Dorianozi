"use server";
import { revalidatePath } from "next/cache";
import { randomInt } from "node:crypto";
import { db } from "@/lib/db";
import { requireBenutzer, getSitzung, NUR_ADMIN, passwortHash, passwortPruefen } from "@/lib/auth";
import { neuesPasswortPruefen } from "@/lib/passwort";
import { text } from "@/lib/formdaten";
import { sicherheitsereignis } from "@/lib/sicherheitsereignis";
import { hinweisSenden } from "@/lib/sicherheitshinweis";
import { mitCodeBestaetigen, requireBestaetigung } from "@/lib/bestaetigung";
import { notfallCodesErzeugen } from "@/lib/notfallcodes";
import type { FormZustand } from "@/components/formular";

const ROLLEN = ["ADMIN", "BUERO", "MONTEUR"] as const;

/**
 * Neues Konto. Das Startpasswort erzeugt das CRM (ASVS 6.4.6: der Admin wählt kein Passwort für andere);
 * es wird einmal angezeigt, persönlich übergeben und beim ersten Login ersetzt.
 * Bestätigung mit dem Zwei-Faktor-Code des Admins (ASVS 7.5.3).
 */
export async function benutzerAnlegen(_: FormZustand, fd: FormData): Promise<FormZustand> {
  const admin = await requireBenutzer(NUR_ADMIN);
  const email = text(fd, "email")?.toLowerCase();
  const name = text(fd, "name");
  const rolle = String(fd.get("rolle"));
  if (!email || !name) return { fehler: "Bitte Name und E-Mail angeben." };
  if (!(ROLLEN as readonly string[]).includes(rolle)) return { fehler: "Ungültige Rolle." };
  if (await db.benutzer.findUnique({ where: { email } })) return { fehler: "Diese E-Mail ist bereits vergeben." };
  const nein = await mitCodeBestaetigen(admin, fd.get("bestaetigung"), "Benutzer anlegen");
  if (nein) return { fehler: nein };
  const pw = startpasswort();
  const b = await db.benutzer.create({
    data: { email, name, rolle: rolle as (typeof ROLLEN)[number], passwortHash: await passwortHash(pw), mussPasswortAendern: true },
  });
  await sicherheitsereignis(admin.id, "angelegt", b.id, rolle);
  revalidatePath("/benutzer");
  return { ok: `${name} wurde angelegt. Startpasswort: ${pw} – nur persönlich oder am Telefon weitergeben, nicht per E-Mail. Es wird nicht noch einmal angezeigt. Beim ersten Login richtet die Person den Zwei-Faktor-Schutz ein und ersetzt das Startpasswort durch ein eigenes.` };
}

/** Konto sperren (sofort, ohne Code: Schutzmaßnahme) oder wieder freigeben (nur mit Zwei-Faktor-Code). */
export async function benutzerAktivUmschalten(id: string, _: FormZustand, fd?: FormData): Promise<FormZustand> {
  const admin = await requireBenutzer(NUR_ADMIN);
  if (id === admin.id) return { fehler: "Das eigene Konto lässt sich hier nicht sperren." };
  const b = await db.benutzer.findUnique({ where: { id }, select: { id: true, aktiv: true, name: true } });
  if (!b) return { fehler: "Benutzer nicht gefunden." };
  if (!b.aktiv) {
    const nein = await mitCodeBestaetigen(admin, fd?.get("bestaetigung"), "Konto freigeben");
    if (nein) return { fehler: nein };
  }
  await db.benutzer.update({ where: { id }, data: { aktiv: !b.aktiv } });
  if (b.aktiv) await db.sitzung.deleteMany({ where: { benutzerId: id } });
  await sicherheitsereignis(admin.id, b.aktiv ? "deaktiviert" : "aktiviert", id);
  revalidatePath("/benutzer");
  return { ok: b.aktiv ? `${b.name} ist gesperrt und überall abgemeldet.` : `${b.name} ist wieder freigegeben.` };
}

/** Alle Sitzungen eines anderen Benutzers beenden (ASVS 7.4.5), z. B. Handy verloren. Schutzmaßnahme, daher ohne Code. */
export async function sitzungenBeenden(id: string, _: FormZustand): Promise<FormZustand> {
  const admin = await requireBenutzer(NUR_ADMIN);
  if (id === admin.id) return { fehler: "Eigene Sitzungen bitte unter Mein Zugang beenden." };
  const b = await db.benutzer.findUnique({ where: { id }, select: { id: true, name: true } });
  if (!b) return { fehler: "Benutzer nicht gefunden." };
  const weg = await db.sitzung.deleteMany({ where: { benutzerId: id } });
  await sicherheitsereignis(admin.id, "Sitzungen beendet", id, `${weg.count} Sitzung(en)`);
  revalidatePath("/benutzer");
  return { ok: weg.count ? `${b.name} wurde auf ${weg.count} Gerät${weg.count === 1 ? "" : "en"} abgemeldet.` : `${b.name} war nirgends angemeldet.` };
}

/** Zufälliges Startpasswort, gut vorlesbar (keine verwechselbaren Zeichen wie 0/O, 1/l). */
function startpasswort() {
  const zeichen = "abcdefghjkmnpqrstuvwxyzABCDEFGHJKLMNPQRSTUVWXYZ23456789";
  const gruppen = Array.from({ length: 4 }, () => Array.from({ length: 4 }, () => zeichen[randomInt(zeichen.length)]).join(""));
  return gruppen.join("-");
}

/**
 * Zwei-Faktor zurücksetzen (z. B. neues Handy). Dabei wird auch das Passwort ersetzt: Sonst könnte jemand,
 * der nur das alte Passwort kennt, die 2FA auf seinem eigenen Handy neu einrichten. Das neue Startpasswort
 * wird einmal angezeigt und muss persönlich übergeben werden; danach legt die Person ein eigenes fest.
 */
export async function zweiFaktorZuruecksetzen(id: string, _: FormZustand, fd?: FormData): Promise<FormZustand> {
  const admin = await requireBenutzer(NUR_ADMIN);
  if (id === admin.id) return { fehler: "Den eigenen Zwei-Faktor-Schutz bitte nicht hier zurücksetzen." };
  const b = await db.benutzer.findUnique({ where: { id }, select: { id: true, name: true, email: true } });
  if (!b) return { fehler: "Benutzer nicht gefunden." };
  const nein = await mitCodeBestaetigen(admin, fd?.get("bestaetigung"), "Zwei-Faktor zurücksetzen");
  if (nein) return { fehler: nein };
  const pw = startpasswort();
  await db.benutzer.update({
    where: { id },
    data: { totpAktiv: false, totpSecret: null, totpLetzterSchritt: null, passwortHash: await passwortHash(pw), mussPasswortAendern: true, fehlversuche: 0, gesperrtBis: null },
  });
  await db.sitzung.deleteMany({ where: { benutzerId: id } });
  // Auch Passkeys und Notfall-Codes entfernen: Das Zurücksetzen ist für verlorene oder gestohlene Geräte gedacht
  const pk = await db.passkey.deleteMany({ where: { benutzerId: id } });
  await db.notfallCode.deleteMany({ where: { benutzerId: id } });
  await sicherheitsereignis(admin.id, "2FA zurückgesetzt", id, `neues Startpasswort vergeben${pk.count ? `, ${pk.count} Passkey(s) entfernt` : ""}`);
  await hinweisSenden(b, "zwei-faktor-zurueckgesetzt", { details: `durch ${admin.name}` });
  revalidatePath("/benutzer");
  return { ok: `Neues Startpasswort für ${b.name}: ${pw} – nur persönlich oder am Telefon weitergeben, nicht per E-Mail. Es wird nicht noch einmal angezeigt.` };
}

export async function passwortAendern(_: FormZustand, fd: FormData): Promise<FormZustand> {
  const b = await requireBenutzer();
  const alt = String(fd.get("alt") ?? "");
  const neu = String(fd.get("neu") ?? "");
  if (!(await passwortPruefen(b.passwortHash, alt))) return { fehler: "Das bisherige Passwort stimmt nicht." };
  if (neu !== String(fd.get("neu2") ?? "")) return { fehler: "Die beiden neuen Passwörter sind nicht gleich." };
  const pf = await neuesPasswortPruefen(neu, [b.email, b.name]);
  if (pf.fehler) return { fehler: pf.fehler };
  await db.benutzer.update({ where: { id: b.id }, data: { passwortHash: await passwortHash(neu), mussPasswortAendern: false } });
  // Andere Geräte abmelden: Wer das alte Passwort kannte, bleibt nicht angemeldet.
  const jetzt = await getSitzung();
  const weg = await db.sitzung.deleteMany({ where: { benutzerId: b.id, ...(jetzt ? { id: { not: jetzt.id } } : {}) } });
  const hinweis = [weg.count ? `${weg.count} andere Sitzung(en) beendet` : "", pf.leakUngeprueft ? "Leak-Prüfung nicht erreichbar" : ""].filter(Boolean).join(", ");
  await sicherheitsereignis(b.id, "Passwort geändert", b.id, hinweis || undefined);
  await hinweisSenden(b, "passwort-geaendert");
  revalidatePath("/sicherheit");
  return { ok: weg.count ? `Passwort wurde geändert. Andere Geräte (${weg.count}) wurden abgemeldet.` : "Passwort wurde geändert." };
}

/** Mein Zugang: alle anderen Sitzungen dieses Benutzers beenden (z. B. Handy verloren). */
/** Eigenen Passkey entfernen (z. B. Handy verloren). Nur eigene; fremde IDs tun nichts. */
export async function passkeyEntfernen(id: string, _: FormZustand): Promise<FormZustand> {
  // Änderung an der eigenen Anmeldung: nur mit frischer Bestätigung (Code)
  const b = await requireBestaetigung("/sicherheit");
  const pk = await db.passkey.findFirst({ where: { id, benutzerId: b.id }, select: { id: true, name: true } });
  if (!pk) return { fehler: "Passkey nicht gefunden." };
  await db.passkey.deleteMany({ where: { id: pk.id, benutzerId: b.id } });
  await sicherheitsereignis(b.id, "Passkey entfernt", b.id, pk.name);
  await hinweisSenden(b, "passkey-entfernt", { details: pk.name });
  revalidatePath("/sicherheit");
  return { ok: `Passkey „${pk.name}“ entfernt.` };
}

export async function andereSitzungenBeenden(_: FormZustand): Promise<FormZustand> {
  const b = await requireBenutzer();
  const jetzt = await getSitzung();
  if (!jetzt) return { fehler: "Bitte neu anmelden." };
  const weg = await db.sitzung.deleteMany({ where: { benutzerId: b.id, id: { not: jetzt.id } } });
  await sicherheitsereignis(b.id, "Andere Sitzungen beendet", b.id, `${weg.count} Sitzung(en)`);
  revalidatePath("/sicherheit");
  return { ok: weg.count ? `${weg.count} andere Sitzung${weg.count === 1 ? "" : "en"} beendet.` : "Es gab keine anderen Sitzungen." };
}

/**
 * Einkaufspreise, Margen und interne Kalkulation für ein Büro-Konto freischalten (mit Zwei-Faktor-Code)
 * oder wieder entziehen (sofort, ohne Code: Schutzmaßnahme). Chef-Konten sehen sie immer, Monteure nie.
 */
export async function einkaufsrechtUmschalten(id: string, _: FormZustand, fd?: FormData): Promise<FormZustand> {
  const admin = await requireBenutzer(NUR_ADMIN);
  const b = await db.benutzer.findUnique({ where: { id }, select: { id: true, name: true, rolle: true, darfEinkaufspreise: true } });
  if (!b) return { fehler: "Benutzer nicht gefunden." };
  if (b.rolle !== "BUERO") return { fehler: "Das Recht gibt es nur für Büro-Konten (der Chef sieht Einkaufspreise immer, Monteure nie)." };
  if (!b.darfEinkaufspreise) {
    const nein = await mitCodeBestaetigen(admin, fd?.get("bestaetigung"), "Einkaufspreise freischalten");
    if (nein) return { fehler: nein };
  }
  await db.benutzer.update({ where: { id }, data: { darfEinkaufspreise: !b.darfEinkaufspreise } });
  await sicherheitsereignis(admin.id, b.darfEinkaufspreise ? "Recht entzogen" : "Recht vergeben", id, "Einkaufspreise und Margen");
  revalidatePath("/benutzer");
  return { ok: b.darfEinkaufspreise ? `${b.name} sieht keine Einkaufspreise mehr.` : `${b.name} sieht jetzt Einkaufspreise und Margen.` };
}

export type NotfallZustand = { codes?: string[]; fehler?: string } | undefined;

/** Neue Notfall-Codes für das eigene Konto (alte werden ungültig). Nur mit frischer Bestätigung. */
export async function notfallCodesNeu(_: NotfallZustand): Promise<NotfallZustand> {
  const b = await requireBestaetigung("/sicherheit");
  const codes = await notfallCodesErzeugen(b.id);
  await sicherheitsereignis(b.id, "Notfall-Codes erzeugt", b.id, `${codes.length} neue Codes, alte ungültig`);
  await hinweisSenden(b, "notfall-codes-neu");
  revalidatePath("/sicherheit");
  return { codes };
}
