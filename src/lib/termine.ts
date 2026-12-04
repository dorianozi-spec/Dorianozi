import type { Anlage } from "@prisma/client";
import { naechsterTermin, pruefIntervall, terminStatus, type Status } from "./fgas";

const RANG: Record<Status, number> = { ueberfaellig: 3, bald: 2, ok: 1, keine: 0 };

export function anlageTermine(a: Pick<Anlage, "kaeltemittel" | "fuellmengeKg" | "hermetisch" | "leckageerkennung" | "letzteDichtheitspruefung" | "letzteWartung" | "inbetriebnahme" | "wartungsintervallMonate">, heute = new Date()) {
  const pruef = pruefIntervall(a);
  const naechsteDichtheit = naechsterTermin(a.letzteDichtheitspruefung, a.inbetriebnahme, pruef.intervallMonate);
  const naechsteWartung = naechsterTermin(a.letzteWartung, a.inbetriebnahme, a.wartungsintervallMonate);
  const statusDichtheit = terminStatus(naechsteDichtheit, heute);
  const statusWartung = terminStatus(naechsteWartung, heute);
  const status = RANG[statusDichtheit] >= RANG[statusWartung] ? statusDichtheit : statusWartung;
  return { pruef, naechsteDichtheit, naechsteWartung, statusDichtheit, statusWartung, status };
}
