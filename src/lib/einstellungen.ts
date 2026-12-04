import "server-only";
import { db } from "./db";
import { FIRMA_STANDARD, STUNDENSATZ_STANDARD, stundensatz, type Firmendaten, type StundensatzEingabe } from "./kalkulation";
import { jahresbeitrag } from "./team";

export async function lies<T extends object>(schluessel: string, standard: T): Promise<T> {
  const e = await db.einstellung.findUnique({ where: { schluessel } });
  return { ...standard, ...((e?.wert as object | null) ?? {}) } as T;
}

export async function schreib(schluessel: string, wert: object) {
  await db.einstellung.upsert({ where: { schluessel }, create: { schluessel, wert }, update: { wert } });
}

export const firmendaten = () => lies<Firmendaten>("firma", FIRMA_STANDARD);

/** Fixkosten aus Fahrzeugen und Versicherungen automatisch übernehmen. */
export async function automatischeKosten() {
  const [fz, vs] = await Promise.all([
    db.fahrzeug.findMany({ where: { aktiv: true }, select: { rateMonat: true } }),
    db.versicherung.findMany({ where: { aktiv: true }, select: { beitrag: true, zahlweise: true } }),
  ]);
  return {
    fahrzeuge: Math.round(fz.reduce((s, f) => s + (f.rateMonat ?? 0) * 12, 0)),
    versicherungen: Math.round(vs.reduce((s, v) => s + jahresbeitrag(v.beitrag, v.zahlweise), 0)),
  };
}

export async function kalkulationsBasis() {
  const e = await lies<StundensatzEingabe & { fahrzeugeAuto?: boolean; versicherungenAuto?: boolean; verrechnungssatzEigen?: number }>("stundensatz", { ...STUNDENSATZ_STANDARD, fahrzeugeAuto: true, versicherungenAuto: true, verrechnungssatzEigen: 0 });
  const auto = await automatischeKosten();
  const eingabe: StundensatzEingabe = { ...e, fahrzeuge: e.fahrzeugeAuto ? auto.fahrzeuge + e.fahrzeuge : e.fahrzeuge, versicherungen: e.versicherungenAuto ? auto.versicherungen + e.versicherungen : e.versicherungen };
  const ergebnis = stundensatz(eingabe);
  // Der Satz, der in Angeboten verwendet wird: eigener Marktpreis oder der berechnete
  const satz = e.verrechnungssatzEigen && e.verrechnungssatzEigen > 0 ? e.verrechnungssatzEigen : Math.ceil(ergebnis.verrechnungssatz);
  return { gespeichert: e, auto, eingabe, ergebnis, satz };
}
