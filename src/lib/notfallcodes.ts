import "server-only";
// Notfall-Codes gegen Aussperren (Abschnitt 6 der Produktionsfreigabe): Ist das Handy mit der
// Authenticator-App weg, ersetzt ein Notfall-Code einmalig den Zwei-Faktor-Code. Jeder Code gilt einmal.
// In der Datenbank steht nur der Hash; die Codes sieht man genau einmal beim Erzeugen.
import { db } from "./db";
import { NOTFALL_ANZAHL, notfallCodeAnzeige, notfallCodeHash, notfallCodeNeu, notfallCodeNormal } from "./notfallcode-regeln";

/** Neue Codes erzeugen; alle bisherigen werden ungültig. Gibt die Codes zum einmaligen Anzeigen zurück. */
export async function notfallCodesErzeugen(benutzerId: string): Promise<string[]> {
  const codes = new Set<string>();
  while (codes.size < NOTFALL_ANZAHL) codes.add(notfallCodeNeu());
  await db.$transaction([
    db.notfallCode.deleteMany({ where: { benutzerId } }),
    db.notfallCode.createMany({ data: [...codes].map((c) => ({ benutzerId, codeHash: notfallCodeHash(benutzerId, c) })) }),
  ]);
  return [...codes].map(notfallCodeAnzeige);
}

/** Löst einen Code ein (atomar: zwei gleichzeitige Versuche mit demselben Code klappen nicht beide). */
export async function notfallCodeEinloesen(benutzerId: string, eingabe: unknown): Promise<boolean> {
  const normal = notfallCodeNormal(eingabe);
  if (!normal) return false;
  const r = await db.notfallCode.updateMany({
    where: { benutzerId, codeHash: notfallCodeHash(benutzerId, normal), benutztAm: null },
    data: { benutztAm: new Date() },
  });
  return r.count === 1;
}

export async function notfallCodesOffen(benutzerId: string): Promise<number> {
  return db.notfallCode.count({ where: { benutzerId, benutztAm: null } });
}
