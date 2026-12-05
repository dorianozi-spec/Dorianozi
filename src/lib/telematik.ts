// Fahrzeug-Telematik: GPS-Positionen → Fahrten, Arbeitszeit-Prüfung, Löschfristen.
// Datenschutz: Rohpositionen 30 Tage, Fahrten 12 Monate, Tankvorgänge 24 Monate. Nur ADMIN sieht die Daten.
import "server-only";
import { db } from "./db";
import { lies, schreib } from "./einstellungen";

export const LOESCHFRIST = { positionenTage: 30, fahrtenTage: 365, tankTage: 730 };

export type Arbeitszeit = { tage: number[]; von: string; bis: string; toleranzMin: number };
export const ARBEITSZEIT_STANDARD: Arbeitszeit = { tage: [1, 2, 3, 4, 5], von: "06:30", bis: "17:30", toleranzMin: 30 };
export const arbeitszeitLesen = () => lies<Arbeitszeit>("arbeitszeit", ARBEITSZEIT_STANDARD);
export const arbeitszeitSchreiben = (a: Arbeitszeit) => schreib("arbeitszeit", a);

const WOCHENTAG = ["So", "Mo", "Di", "Mi", "Do", "Fr", "Sa"];
export const arbeitszeitText = (a: Arbeitszeit) => `${a.tage.map((t) => WOCHENTAG[t]).join(", ")} · ${a.von}–${a.bis} Uhr (± ${a.toleranzMin} min)`;

function berlin(d: Date) {
  const teile = Object.fromEntries(new Intl.DateTimeFormat("de-DE", { timeZone: "Europe/Berlin", year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit", weekday: "short", hourCycle: "h23" }).formatToParts(d).map((p) => [p.type, p.value]));
  const wt = ["So", "Mo", "Di", "Mi", "Do", "Fr", "Sa"].indexOf(teile.weekday.replace(".", ""));
  return { tag: `${teile.year}-${teile.month}-${teile.day}`, wt, minuten: Number(teile.hour) * 60 + Number(teile.minute), jahr: Number(teile.year) };
}

function ostersonntag(j: number) {
  const a = j % 19, b = Math.floor(j / 100), c = j % 100, d = Math.floor(b / 4), e = b % 4, f = Math.floor((b + 8) / 25), g = Math.floor((b - f + 1) / 3);
  const h = (19 * a + b - d - g + 15) % 30, i = Math.floor(c / 4), k = c % 4, l = (32 + 2 * e + 2 * i - h - k) % 7, m = Math.floor((a + 11 * h + 22 * l) / 451);
  const monat = Math.floor((h + l - 7 * m + 114) / 31), tag = ((h + l - 7 * m + 114) % 31) + 1;
  return Date.UTC(j, monat - 1, tag);
}
/** Bundesweite gesetzliche Feiertage (Landesfeiertage bitte als Arbeitszeit-Ausnahme beachten). */
export function feiertage(j: number): Set<string> {
  const o = ostersonntag(j), T = 86400_000, iso = (t: number) => new Date(t).toISOString().slice(0, 10);
  return new Set([`${j}-01-01`, iso(o - 2 * T), iso(o + T), `${j}-05-01`, iso(o + 39 * T), iso(o + 50 * T), `${j}-10-03`, `${j}-12-25`, `${j}-12-26`]);
}

const hm = (s: string) => { const [h, m] = s.split(":").map(Number); return h * 60 + (m || 0); };

export function istArbeitszeit(d: Date, a: Arbeitszeit) {
  const b = berlin(d);
  if (!a.tage.includes(b.wt) || feiertage(b.jahr).has(b.tag)) return false;
  return b.minuten >= hm(a.von) - a.toleranzMin && b.minuten <= hm(a.bis) + a.toleranzMin;
}

export function entfernungKm(lat1: number, lon1: number, lat2: number, lon2: number) {
  const r = Math.PI / 180, x = Math.sin(((lat2 - lat1) * r) / 2) ** 2 + Math.cos(lat1 * r) * Math.cos(lat2 * r) * Math.sin(((lon2 - lon1) * r) / 2) ** 2;
  return 12742 * Math.asin(Math.sqrt(x));
}

export type Position = { zeit: Date; lat: number; lon: number; zuendung?: boolean | null; kmh?: number | null; kmGesamt?: number | null };

const PAUSE_MIN = 10; // ohne Zündungs-Info: Fahrt endet nach 10 min ohne neue Position bzw. Stillstand

/** Fahrt bewerten: außerhalb der Arbeitszeit? Gibt es einen passenden Einsatz (z. B. Notdienst) mit diesem Fahrzeug? */
async function fahrtPruefen(fahrzeugId: string, beginn: Date, ende: Date) {
  const a = await arbeitszeitLesen();
  const ausserhalb = !istArbeitszeit(beginn, a) || !istArbeitszeit(ende, a);
  if (!ausserhalb) return { ausserhalb, pruefung: "OK" as const };
  const einsatz = await db.einsatz.findFirst({ where: { fahrzeugId, beginn: { lt: new Date(ende.getTime() + 2 * 3600_000) }, ende: { gt: new Date(beginn.getTime() - 2 * 3600_000) } }, select: { id: true } });
  return { ausserhalb, pruefung: einsatz ? ("DIENSTLICH" as const) : ("OFFEN" as const), grundAuto: einsatz ? "passender Einsatz in der Plantafel" : null };
}

async function fahrtBeenden(fahrtId: string, fahrzeugId: string, beginn: Date, letzte: Position) {
  const punkte = await db.fahrzeugPosition.findMany({ where: { fahrzeugId, zeit: { gte: beginn, lte: letzte.zeit } }, orderBy: { zeit: "asc" } });
  let km = 0;
  const ersterKm = punkte.find((p) => p.kmGesamt != null)?.kmGesamt, letzterKm = [...punkte].reverse().find((p) => p.kmGesamt != null)?.kmGesamt;
  if (ersterKm != null && letzterKm != null && letzterKm - ersterKm > 0 && letzterKm - ersterKm < 2000) km = letzterKm - ersterKm; // kmGesamt immer in km
  if (!km) for (let i = 1; i < punkte.length; i++) km += entfernungKm(punkte[i - 1].lat, punkte[i - 1].lon, punkte[i].lat, punkte[i].lon);
  const p = await fahrtPruefen(fahrzeugId, beginn, letzte.zeit);
  await db.fahrt.update({ where: { id: fahrtId }, data: { ende: letzte.zeit, zielLat: letzte.lat, zielLon: letzte.lon, km: Math.round(km * 10) / 10, ausserhalb: p.ausserhalb, pruefung: p.pruefung } });
}

/** Neue GPS-Position eines Fahrzeugs verarbeiten und Fahrten bilden. */
export async function positionVerarbeiten(fahrzeugId: string, pos: Position) {
  const offen = await db.fahrt.findFirst({ where: { fahrzeugId, ende: null }, orderBy: { beginn: "desc" } });
  const vorher = await db.fahrzeugPosition.findFirst({ where: { fahrzeugId }, orderBy: { zeit: "desc" } });
  if (vorher && pos.zeit <= vorher.zeit) return { doppelt: true }; // alte oder doppelte Meldung
  await db.fahrzeugPosition.create({ data: { fahrzeugId, zeit: pos.zeit, lat: pos.lat, lon: pos.lon, zuendung: pos.zuendung ?? null, kmh: pos.kmh ?? null, kmGesamt: pos.kmGesamt ?? null } });

  const faehrt = pos.zuendung ?? ((pos.kmh ?? 0) > 3 || (vorher ? entfernungKm(vorher.lat, vorher.lon, pos.lat, pos.lon) > 0.2 : false));
  // Lücke ohne Zündungs-Info: offene Fahrt an der letzten Position beenden
  if (offen && vorher && pos.zuendung == null && pos.zeit.getTime() - vorher.zeit.getTime() > PAUSE_MIN * 60_000) {
    await fahrtBeenden(offen.id, fahrzeugId, offen.beginn, vorher);
    if (faehrt) await db.fahrt.create({ data: { fahrzeugId, beginn: pos.zeit, startLat: pos.lat, startLon: pos.lon } });
    return { ok: true };
  }
  if (!offen && faehrt) await db.fahrt.create({ data: { fahrzeugId, beginn: vorher && pos.zuendung == null ? vorher.zeit : pos.zeit, startLat: vorher && pos.zuendung == null ? vorher.lat : pos.lat, startLon: vorher && pos.zuendung == null ? vorher.lon : pos.lon } });
  if (offen && pos.zuendung === false) await fahrtBeenden(offen.id, fahrzeugId, offen.beginn, pos);
  return { ok: true };
}

/** Fertige Fahrt direkt übernehmen (Tracker-Portale, die Fahrten statt Positionen liefern). */
export async function fahrtUebernehmen(fahrzeugId: string, f: { id?: string; beginn: Date; ende: Date; km?: number | null; start?: [number, number]; ziel?: [number, number] }) {
  const p = await fahrtPruefen(fahrzeugId, f.beginn, f.ende);
  const daten = { fahrzeugId, beginn: f.beginn, ende: f.ende, km: f.km ?? null, startLat: f.start?.[0], startLon: f.start?.[1], zielLat: f.ziel?.[0], zielLon: f.ziel?.[1], ausserhalb: p.ausserhalb, pruefung: p.pruefung };
  if (f.id) await db.fahrt.upsert({ where: { externeId: f.id }, create: { ...daten, externeId: f.id }, update: {} });
  else await db.fahrt.create({ data: daten });
}

/** Löschfristen anwenden (läuft bei jeder Meldung und beim Öffnen der Seite – billig dank Index). */
export async function aufraeumen(jetzt = Date.now()) {
  const tag = 86400_000;
  await db.$transaction([
    db.fahrzeugPosition.deleteMany({ where: { zeit: { lt: new Date(jetzt - LOESCHFRIST.positionenTage * tag) } } }),
    db.fahrt.deleteMany({ where: { beginn: { lt: new Date(jetzt - LOESCHFRIST.fahrtenTage * tag) }, pruefung: { not: "OFFEN" } } }),
    db.tankvorgang.deleteMany({ where: { zeit: { lt: new Date(jetzt - LOESCHFRIST.tankTage * tag) }, pruefung: { not: "AUFFAELLIG" } } }),
  ]);
}
