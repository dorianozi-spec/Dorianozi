"use server";
import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { db } from "@/lib/db";
import {
  abmelden, getSitzung, MAX_FEHLVERSUCHE, passwortHash, passwortPruefen, SPERRE_MINUTEN, sitzungAnlegen, totpSchrittVerbrauchen,
  zweiFaktorBestaetigen,
} from "@/lib/auth";
import { neuesPasswortPruefen } from "@/lib/passwort";
import { decrypt } from "@/lib/crypto";
import { totpSchritt } from "@/lib/totp";
import { protokoll } from "@/lib/protokoll";
import { fehlversuchBremse, ipAusKopf, LOGIN_FENSTER_MINUTEN, LOGIN_MAX_JE_IP } from "@/lib/bremse";
import { geraetPruefen, hinweisSenden } from "@/lib/sicherheitshinweis";
import { requireSitzung } from "@/lib/auth";
import { mitCodeBestaetigen } from "@/lib/bestaetigung";
import { notfallCodeEinloesen, notfallCodesOffen } from "@/lib/notfallcodes";
import { notfallCodeNormal } from "@/lib/notfallcode-regeln";
import { sicheresZiel } from "@/lib/bereiche";
import type { FormZustand } from "@/components/formular";

let dummyHash: string | null = null;

async function fehlversuch(b: { id: string; email: string; name: string; fehlversuche: number }, ip: string, schritt: "Passwort" | "Zwei-Faktor-Code") {
  const neu = b.fehlversuche + 1;
  await db.benutzer.update({
    where: { id: b.id },
    data: { fehlversuche: neu, gesperrtBis: neu >= MAX_FEHLVERSUCHE ? new Date(Date.now() + SPERRE_MINUTEN * 60_000) : null },
  });
  // Nur für bestehende Konten (unbekannte E-Mails werden nicht gespeichert); die Kontosperre begrenzt die Menge.
  await protokoll(b.id, "Anmeldung fehlgeschlagen", "Benutzer", b.id, `${schritt} falsch (${neu}. Versuch)`, { kategorie: "sicherheit", ip });
  if (neu >= MAX_FEHLVERSUCHE) {
    await protokoll(b.id, "gesperrt", "Benutzer", b.id, "Zu viele Fehlversuche", { kategorie: "sicherheit", ip });
    await hinweisSenden(b, "gesperrt", { ip, details: `${MAX_FEHLVERSUCHE} Fehlversuche, ${SPERRE_MINUTEN} Minuten gesperrt` });
  }
}

const GESPERRT = `Zu viele Fehlversuche. Bitte in ${SPERRE_MINUTEN} Minuten erneut versuchen.`;
// Eine Meldung für alles, was beim Passwort-Schritt schiefgeht: Unbekannte E-Mail, falsches Passwort und
// gesperrtes Konto sehen gleich aus, damit niemand herausfinden kann, welche Konten es gibt (ASVS 6.3.8).
const ANMELDUNG_FALSCH = `E-Mail oder Passwort ist falsch. Nach ${MAX_FEHLVERSUCHE} Fehlversuchen ist die Anmeldung ${SPERRE_MINUTEN} Minuten gesperrt.`;

// Login-Bremse pro Anschluss (zusätzlich zur Kontosperre), siehe src/lib/bremse.ts
const bremse = fehlversuchBremse(LOGIN_MAX_JE_IP, LOGIN_FENSTER_MINUTEN * 60_000);
const GEBREMST = `Zu viele Fehlversuche von diesem Internetanschluss. Bitte in ${LOGIN_FENSTER_MINUTEN} Minuten erneut versuchen.`;
const absender = async () => ipAusKopf((await headers()).get("x-forwarded-for"));

export async function anmelden(_: FormZustand, fd: FormData): Promise<FormZustand> {
  const ip = await absender();
  if (bremse.gesperrt(ip)) return { fehler: GEBREMST };
  const email = String(fd.get("email") ?? "").trim().toLowerCase();
  const pw = String(fd.get("passwort") ?? "");
  const b = await db.benutzer.findUnique({ where: { email } });

  const gesperrt = Boolean(b?.gesperrtBis && b.gesperrtBis > new Date());
  if (!b || !b.aktiv || gesperrt) {
    bremse.fehlversuch(ip);
    // gleiche Rechenzeit wie eine echte Prüfung, damit die Antwortzeit nichts verrät
    dummyHash ??= await passwortHash("dummy-passwort-zum-zeitausgleich");
    await passwortPruefen(dummyHash, pw);
    return { fehler: ANMELDUNG_FALSCH };
  }
  if (!(await passwortPruefen(b.passwortHash, pw))) {
    bremse.fehlversuch(ip);
    await fehlversuch(b, ip, "Passwort");
    return { fehler: ANMELDUNG_FALSCH };
  }
  await sitzungAnlegen(b.id);
  redirect(b.totpAktiv ? "/login/code" : "/login/zwei-faktor-einrichten");
}

export async function codePruefen(_: FormZustand, fd: FormData): Promise<FormZustand> {
  const s = await getSitzung();
  if (!s) redirect("/login");
  const b = s.benutzer;
  const ip = await absender();
  if (bremse.gesperrt(ip)) return { fehler: GEBREMST };
  if (b.gesperrtBis && b.gesperrtBis > new Date()) return { fehler: GESPERRT };
  const eingabe = String(fd?.get("code") ?? "");
  // Notfall-Code statt Zwei-Faktor-Code (Handy verloren): gilt einmal, wird protokolliert und gemeldet
  if (notfallCodeNormal(eingabe)) {
    if (!(await notfallCodeEinloesen(b.id, eingabe))) {
      bremse.fehlversuch(ip);
      await fehlversuch(b, ip, "Zwei-Faktor-Code");
      return { fehler: "Dieser Notfall-Code stimmt nicht oder wurde schon benutzt." };
    }
    const rest = await notfallCodesOffen(b.id);
    await db.benutzer.update({ where: { id: b.id }, data: { fehlversuche: 0, gesperrtBis: null } });
    await zweiFaktorBestaetigen(s.id, b.id);
    await protokoll(b.id, "angemeldet mit Notfall-Code", "Benutzer", b.id, `noch ${rest} Notfall-Code(s) übrig`, { kategorie: "sicherheit", ip });
    await hinweisSenden(b, "notfall-code-benutzt", { ip, details: `noch ${rest} übrig` });
    await geraetPruefen(b, await headers(), ip);
    redirect(b.mussPasswortAendern ? "/login/passwort-festlegen" : "/sicherheit?notfall=1");
  }
  const secret = decrypt(b.totpSecret);
  const schritt = secret ? totpSchritt(secret, eingabe) : null;
  if (schritt === null) {
    bremse.fehlversuch(ip);
    await fehlversuch(b, ip, "Zwei-Faktor-Code");
    return { fehler: "Der Code stimmt nicht. Bitte den aktuellen Code aus der App eingeben." };
  }
  if (!(await totpSchrittVerbrauchen(b.id, schritt))) {
    bremse.fehlversuch(ip);
    await protokoll(b.id, "2FA-Code doppelt benutzt", "Benutzer", b.id, undefined, { kategorie: "sicherheit", ip });
    return { fehler: "Dieser Code wurde schon benutzt. Bitte auf den nächsten Code in der App warten." };
  }
  await db.benutzer.update({ where: { id: b.id }, data: { fehlversuche: 0, gesperrtBis: null } });
  await zweiFaktorBestaetigen(s.id, b.id);
  await protokoll(b.id, "angemeldet", "Benutzer", b.id, undefined, { kategorie: "sicherheit", ip });
  await geraetPruefen(b, await headers(), ip);
  redirect(b.mussPasswortAendern ? "/login/passwort-festlegen" : "/");
}

export async function zweiFaktorAktivieren(_: FormZustand, fd: FormData): Promise<FormZustand> {
  const s = await getSitzung();
  if (!s) redirect("/login");
  if (s.benutzer.totpAktiv) redirect("/login/code"); // schon eingerichtet: nicht ein zweites Mal ohne Code
  const ip = await absender();
  if (bremse.gesperrt(ip)) return { fehler: GEBREMST };
  const secret = decrypt(s.benutzer.totpSecret);
  const schritt = secret ? totpSchritt(secret, String(fd?.get("code") ?? "")) : null;
  if (schritt === null || !(await totpSchrittVerbrauchen(s.benutzer.id, schritt))) {
    bremse.fehlversuch(ip);
    return { fehler: "Der Code stimmt nicht. Bitte QR-Code scannen und den angezeigten 6-stelligen Code eingeben." };
  }
  await db.benutzer.update({ where: { id: s.benutzer.id }, data: { totpAktiv: true, fehlversuche: 0, gesperrtBis: null } });
  await zweiFaktorBestaetigen(s.id, s.benutzer.id);
  await protokoll(s.benutzer.id, "2FA eingerichtet", "Benutzer", s.benutzer.id, undefined, { kategorie: "sicherheit", ip });
  await hinweisSenden(s.benutzer, "zwei-faktor-eingerichtet", { ip });
  await geraetPruefen(s.benutzer, await headers(), ip);
  redirect(s.benutzer.mussPasswortAendern ? "/login/passwort-festlegen" : "/");
}

/**
 * Startpasswort ersetzen: Wer ein Passwort vom Admin bekommen hat (neues Konto oder 2FA zurückgesetzt),
 * legt nach Passwort + 2FA zuerst ein eigenes fest. Vorher sind keine anderen Seiten erreichbar.
 */
export async function passwortFestlegen(_: FormZustand, fd: FormData): Promise<FormZustand> {
  const s = await getSitzung();
  if (!s) redirect("/login");
  if (!s.zweiFaktorOk) redirect(s.benutzer.totpAktiv ? "/login/code" : "/login/zwei-faktor-einrichten");
  if (!s.benutzer.mussPasswortAendern) redirect("/");
  const b = s.benutzer;
  const alt = String(fd?.get("alt") ?? "");
  const neu = String(fd?.get("neu") ?? "");
  if (!(await passwortPruefen(b.passwortHash, alt))) return { fehler: "Das Startpasswort stimmt nicht." };
  if (neu !== String(fd?.get("neu2") ?? "")) return { fehler: "Die beiden neuen Passwörter sind nicht gleich." };
  if (neu === alt) return { fehler: "Bitte ein neues Passwort wählen, nicht das Startpasswort." };
  const p = await neuesPasswortPruefen(neu, [b.email, b.name]);
  if (p.fehler) return { fehler: p.fehler };
  await db.benutzer.update({ where: { id: b.id }, data: { passwortHash: await passwortHash(neu), mussPasswortAendern: false } });
  await db.sitzung.deleteMany({ where: { benutzerId: b.id, id: { not: s.id } } });
  const ip = await absender();
  await protokoll(b.id, "Startpasswort ersetzt", "Benutzer", b.id, p.leakUngeprueft ? "Leak-Prüfung nicht erreichbar" : undefined, { kategorie: "sicherheit", ip });
  await hinweisSenden(b, "startpasswort-ersetzt", { ip });
  redirect("/");
}

/** Erneute Bestätigung (Code oder Notfall-Code) für Exporte und Sicherheits-Einstellungen, gilt 10 Minuten. */
export async function erneutBestaetigen(weiter: string, _: FormZustand, fd: FormData): Promise<FormZustand> {
  const s = await requireSitzung();
  const nein = await mitCodeBestaetigen(s.benutzer, fd?.get("code"), "Erneute Bestätigung");
  if (nein) return { fehler: nein };
  await db.sitzung.update({ where: { id: s.id }, data: { bestaetigtAm: new Date() } });
  await protokoll(s.benutzer.id, "erneut bestätigt", "Benutzer", s.benutzer.id, undefined, { kategorie: "sicherheit", ip: await absender() });
  redirect(sicheresZiel(weiter));
}

export async function abmeldenAktion() {
  await abmelden();
  redirect("/login");
}
