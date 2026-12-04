"use server";
import { redirect } from "next/navigation";
import { db } from "@/lib/db";
import {
  abmelden, getSitzung, MAX_FEHLVERSUCHE, passwortHash, passwortPruefen, SPERRE_MINUTEN, sitzungAnlegen, zweiFaktorBestaetigen,
} from "@/lib/auth";
import { decrypt } from "@/lib/crypto";
import { verifyTotp } from "@/lib/totp";
import { protokoll } from "@/lib/protokoll";
import type { FormZustand } from "@/components/formular";

let dummyHash: string | null = null;

async function fehlversuch(id: string, anzahl: number) {
  const neu = anzahl + 1;
  await db.benutzer.update({
    where: { id },
    data: { fehlversuche: neu, gesperrtBis: neu >= MAX_FEHLVERSUCHE ? new Date(Date.now() + SPERRE_MINUTEN * 60_000) : null },
  });
  if (neu >= MAX_FEHLVERSUCHE) await protokoll(id, "gesperrt", "Benutzer", id, "Zu viele Fehlversuche");
}

const GESPERRT = `Zu viele Fehlversuche. Bitte in ${SPERRE_MINUTEN} Minuten erneut versuchen.`;

export async function anmelden(_: FormZustand, fd: FormData): Promise<FormZustand> {
  const email = String(fd.get("email") ?? "").trim().toLowerCase();
  const pw = String(fd.get("passwort") ?? "");
  const b = await db.benutzer.findUnique({ where: { email } });

  if (!b || !b.aktiv) {
    dummyHash ??= await passwortHash("dummy-passwort-zum-zeitausgleich");
    await passwortPruefen(dummyHash, pw);
    return { fehler: "E-Mail oder Passwort ist falsch." };
  }
  if (b.gesperrtBis && b.gesperrtBis > new Date()) return { fehler: GESPERRT };
  if (!(await passwortPruefen(b.passwortHash, pw))) {
    await fehlversuch(b.id, b.fehlversuche);
    return { fehler: "E-Mail oder Passwort ist falsch." };
  }
  await sitzungAnlegen(b.id);
  redirect(b.totpAktiv ? "/login/code" : "/login/zwei-faktor-einrichten");
}

export async function codePruefen(_: FormZustand, fd: FormData): Promise<FormZustand> {
  const s = await getSitzung();
  if (!s) redirect("/login");
  const b = s.benutzer;
  if (b.gesperrtBis && b.gesperrtBis > new Date()) return { fehler: GESPERRT };
  const secret = decrypt(b.totpSecret);
  if (!secret || !verifyTotp(secret, String(fd.get("code") ?? ""))) {
    await fehlversuch(b.id, b.fehlversuche);
    return { fehler: "Der Code stimmt nicht. Bitte den aktuellen Code aus der App eingeben." };
  }
  await db.benutzer.update({ where: { id: b.id }, data: { fehlversuche: 0, gesperrtBis: null } });
  await zweiFaktorBestaetigen(s.id);
  await protokoll(b.id, "angemeldet", "Benutzer", b.id);
  redirect("/");
}

export async function zweiFaktorAktivieren(_: FormZustand, fd: FormData): Promise<FormZustand> {
  const s = await getSitzung();
  if (!s) redirect("/login");
  const secret = decrypt(s.benutzer.totpSecret);
  if (!secret || !verifyTotp(secret, String(fd.get("code") ?? ""))) {
    return { fehler: "Der Code stimmt nicht. Bitte QR-Code scannen und den angezeigten 6-stelligen Code eingeben." };
  }
  await db.benutzer.update({ where: { id: s.benutzer.id }, data: { totpAktiv: true, fehlversuche: 0, gesperrtBis: null } });
  await zweiFaktorBestaetigen(s.id);
  await protokoll(s.benutzer.id, "2FA eingerichtet", "Benutzer", s.benutzer.id);
  redirect("/");
}

export async function abmeldenAktion() {
  await abmelden();
  redirect("/login");
}
