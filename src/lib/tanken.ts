// UTA-Tankkarte: Tankvorgänge importieren (CSV-Export aus dem UTA-Portal/der App oder JSON) und auf Auffälligkeiten prüfen.
import "server-only";
import { createHash } from "node:crypto";
import type { Fahrzeug } from "@prisma/client";
import { db } from "./db";
import { arbeitszeitLesen, istArbeitszeit, type Arbeitszeit } from "./telematik";

export type TankRoh = { zeit: Date; karte?: string | null; kennzeichen?: string | null; station?: string | null; ort?: string | null; produkt?: string | null; liter?: number | null; betrag?: number | null; kmStand?: number | null };

const norm = (s: string) => s.toLowerCase().normalize("NFD").replace(/[̀-ͯ]/g, "").replace(/[^a-z0-9]/g, "");
const kennz = (s?: string | null) => (s ? s.toUpperCase().replace(/[^A-Z0-9]/g, "") : "");
const ziffern = (s?: string | null) => (s ? s.replace(/\D/g, "") : "");

const SPALTEN: Record<keyof Omit<TankRoh, "zeit"> | "datum" | "uhrzeit", string[]> = {
  datum: ["datum", "transaktionsdatum", "belegdatum", "lieferdatum", "date", "datumuhrzeit", "zeitpunkt"],
  uhrzeit: ["uhrzeit", "zeit", "time", "transaktionszeit"],
  karte: ["karte", "kartennummer", "kartennr", "card", "cardnumber", "karten"],
  kennzeichen: ["kennzeichen", "kfzkennzeichen", "amtlkennzeichen", "fahrzeug", "kfz", "licenseplate"],
  station: ["station", "tankstelle", "akzeptanzstelle", "stationsname", "servicestation", "partner", "lieferant"],
  ort: ["ort", "stationsort", "standort", "city", "stadt", "land"],
  produkt: ["produkt", "warenart", "artikel", "produktbezeichnung", "ware", "leistung", "product"],
  liter: ["menge", "liter", "anzahl", "quantity", "mengel"],
  betrag: ["betrag", "brutto", "bruttobetrag", "umsatz", "gesamtbrutto", "betragbrutto", "bruttowert", "amount", "summe"],
  kmStand: ["km", "kmstand", "kilometerstand", "tachostand", "mileage", "odometer"],
};

function zahlDe(s?: string): number | null {
  if (!s) return null;
  let t = s.replace(/[^\d,.\-]/g, "");
  if (t.includes(",") && t.includes(".")) t = t.lastIndexOf(",") > t.lastIndexOf(".") ? t.replace(/\./g, "").replace(",", ".") : t.replace(/,/g, "");
  else t = t.replace(",", ".");
  const n = Number(t);
  return Number.isFinite(n) && t !== "" ? n : null;
}

function zeitDe(d?: string, u?: string): Date | null {
  if (!d) return null;
  const m = d.match(/(\d{1,2})\.(\d{1,2})\.(\d{2,4})(?:\s+(\d{1,2}):(\d{2}))?/) ?? null;
  const iso = d.match(/(\d{4})-(\d{2})-(\d{2})(?:[T\s](\d{2}):(\d{2}))?/);
  let j: number, mo: number, t: number, h = 12, mi = 0;
  if (m) { t = +m[1]; mo = +m[2]; j = +m[3] < 100 ? 2000 + +m[3] : +m[3]; if (m[4]) { h = +m[4]; mi = +m[5]; } }
  else if (iso) { j = +iso[1]; mo = +iso[2]; t = +iso[3]; if (iso[4]) { h = +iso[4]; mi = +iso[5]; } }
  else return null;
  const um = u?.match(/(\d{1,2}):(\d{2})/);
  if (um) { h = +um[1]; mi = +um[2]; }
  // Ortszeit Berlin → UTC (Sommerzeit grob über Offset ermitteln)
  const probe = new Date(Date.UTC(j, mo - 1, t, h, mi));
  const off = Number(new Intl.DateTimeFormat("en-US", { timeZone: "Europe/Berlin", hour: "2-digit", hourCycle: "h23" }).format(probe)) - probe.getUTCHours();
  return new Date(probe.getTime() - (((off + 24) % 24) || 0) * 3600_000);
}

function zeilen(text: string, trenner: string) {
  const out: string[][] = []; let feld = "", zeile: string[] = [], q = false;
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (q) { if (c === '"' && text[i + 1] === '"') { feld += '"'; i++; } else if (c === '"') q = false; else feld += c; }
    else if (c === '"') q = true;
    else if (c === trenner) { zeile.push(feld); feld = ""; }
    else if (c === "\n" || c === "\r") { if (c === "\r" && text[i + 1] === "\n") i++; zeile.push(feld); if (zeile.some((x) => x.trim())) out.push(zeile); zeile = []; feld = ""; }
    else feld += c;
  }
  zeile.push(feld); if (zeile.some((x) => x.trim())) out.push(zeile);
  return out;
}

/** CSV aus dem UTA-Portal lesen. Spalten werden anhand üblicher Überschriften erkannt. */
export function tankCsvLesen(text: string): { daten: TankRoh[]; fehler?: string } {
  text = text.replace(/^﻿/, "");
  const erste = text.split(/\r?\n/)[0] ?? "";
  const trenner = [";", "\t", ","].sort((a, b) => erste.split(b).length - erste.split(a).length)[0];
  const z = zeilen(text, trenner);
  // Kopfzeile = erste Zeile mit einer Datums- und einer Betrags-/Mengenspalte
  const kopfIdx = z.findIndex((r) => { const n = r.map(norm); return n.some((x) => SPALTEN.datum.includes(x)) && n.some((x) => SPALTEN.betrag.includes(x) || SPALTEN.liter.includes(x)); });
  if (kopfIdx < 0) return { daten: [], fehler: "Keine Kopfzeile mit „Datum“ und „Betrag“/„Menge“ gefunden. Bitte den Transaktions-Export als CSV nehmen." };
  const kopf = z[kopfIdx].map(norm);
  const idx = Object.fromEntries(Object.entries(SPALTEN).map(([k, namen]) => [k, kopf.findIndex((h) => namen.includes(h))])) as Record<keyof typeof SPALTEN, number>;
  const v = (r: string[], k: keyof typeof SPALTEN) => (idx[k] >= 0 ? r[idx[k]]?.trim() || undefined : undefined);
  const daten: TankRoh[] = [];
  for (const r of z.slice(kopfIdx + 1)) {
    const zeit = zeitDe(v(r, "datum"), v(r, "uhrzeit"));
    if (!zeit) continue;
    daten.push({ zeit, karte: v(r, "karte") ?? null, kennzeichen: v(r, "kennzeichen") ?? null, station: v(r, "station") ?? null, ort: v(r, "ort") ?? null, produkt: v(r, "produkt") ?? null, liter: zahlDe(v(r, "liter")), betrag: zahlDe(v(r, "betrag")), kmStand: zahlDe(v(r, "kmStand")) ? Math.round(zahlDe(v(r, "kmStand"))!) : null });
  }
  return { daten };
}

function fahrzeugFinden(t: TankRoh, alle: Fahrzeug[]) {
  const k = kennz(t.kennzeichen);
  if (k) { const f = alle.find((x) => kennz(x.kennzeichen) === k); if (f) return f; }
  const karte = ziffern(t.karte);
  if (karte.length >= 4) return alle.find((x) => { const z = ziffern(x.tankkarte); return z.length >= 4 && (karte.endsWith(z) || z.endsWith(karte)); }) ?? null;
  return null;
}

const KRAFTSTOFF = { DIESEL: /diesel|gasoil|hvo/i, BENZIN: /super|benzin|e10|e5|ottokraft|95|98|v-power|ultimate/i };
const KEIN_KRAFTSTOFF = /shop|waren|lebensmittel|tabak|zigarett|getr[aä]nk|snack|kaffee|zeitung/i;
const ERLAUBT_SONST = /adblue|harnstoff|w[aä]sche|waschanlage|maut|park|[oö]l|scheiben|frostschutz|vignette|laden|strom|kwh/i;

/** Auffälligkeiten finden – Ziel: privates Tanken mit der Firmenkarte ausschließen. */
export async function tankPruefen(t: TankRoh, f: Fahrzeug | null, a: Arbeitszeit): Promise<string[]> {
  const h: string[] = [];
  if (!f) h.push("Karte/Kennzeichen keinem Fahrzeug zugeordnet");
  if (!istArbeitszeit(t.zeit, a)) {
    const einsatz = f ? await db.einsatz.findFirst({ where: { fahrzeugId: f.id, beginn: { lt: new Date(t.zeit.getTime() + 3 * 3600_000) }, ende: { gt: new Date(t.zeit.getTime() - 3 * 3600_000) } } }) : null;
    if (!einsatz) h.push("außerhalb der Arbeitszeit");
  }
  const p = t.produkt ?? "";
  if (p && KEIN_KRAFTSTOFF.test(p) && !ERLAUBT_SONST.test(p)) h.push(`Shop-Einkauf: ${p}`);
  if (f?.kraftstoff && p) {
    const soll = f.kraftstoff === "HYBRID" ? "BENZIN" : f.kraftstoff;
    if (soll === "DIESEL" && KRAFTSTOFF.BENZIN.test(p) && !KRAFTSTOFF.DIESEL.test(p)) h.push(`Benzin getankt, Fahrzeug fährt Diesel (${p})`);
    if (soll === "BENZIN" && KRAFTSTOFF.DIESEL.test(p)) h.push(`Diesel getankt, Fahrzeug fährt Benzin (${p})`);
    if (soll === "ELEKTRO" && (KRAFTSTOFF.DIESEL.test(p) || KRAFTSTOFF.BENZIN.test(p))) h.push(`Kraftstoff getankt, Fahrzeug ist elektrisch (${p})`);
  }
  if (f?.tankLiter && t.liter && t.liter > f.tankLiter * 1.05 && !ERLAUBT_SONST.test(p)) h.push(`${t.liter.toLocaleString("de-DE")} l – mehr als der Tank fasst (${f.tankLiter} l)`);
  if (f) {
    const vorher = await db.tankvorgang.findFirst({ where: { fahrzeugId: f.id, zeit: { lt: t.zeit, gt: new Date(t.zeit.getTime() - 6 * 3600_000) }, NOT: { produkt: { contains: "AdBlue", mode: "insensitive" } } } });
    if (vorher && !ERLAUBT_SONST.test(p)) h.push("zweimal getankt innerhalb von 6 Stunden");
    const letzterKm = await db.tankvorgang.findFirst({ where: { fahrzeugId: f.id, zeit: { lt: t.zeit }, kmStand: { not: null } }, orderBy: { zeit: "desc" } });
    if (t.kmStand && letzterKm?.kmStand && t.kmStand < letzterKm.kmStand) h.push(`km-Stand ${t.kmStand} kleiner als beim letzten Tanken (${letzterKm.kmStand})`);
    // GPS-Abgleich: war das Fahrzeug um die Tankzeit überhaupt unterwegs?
    const um = { gte: new Date(t.zeit.getTime() - 2 * 3600_000), lte: new Date(t.zeit.getTime() + 2 * 3600_000) };
    if (f.gpsGeraet && (await db.fahrzeugPosition.count({ where: { fahrzeugId: f.id, zeit: um } })) > 0) {
      const fahrt = await db.fahrt.findFirst({ where: { fahrzeugId: f.id, beginn: { lte: new Date(t.zeit.getTime() + 45 * 60_000) }, OR: [{ ende: null }, { ende: { gte: new Date(t.zeit.getTime() - 45 * 60_000) } }] } });
      if (!fahrt) h.push("laut GPS war das Fahrzeug zur Tankzeit nicht unterwegs");
    }
  }
  return h;
}

/** Tankvorgänge speichern (doppelte werden erkannt) und prüfen. */
export async function tankImportieren(daten: TankRoh[]) {
  const [alle, a] = await Promise.all([db.fahrzeug.findMany(), arbeitszeitLesen()]);
  let neu = 0, doppelt = 0, auffaellig = 0;
  for (const t of [...daten].sort((x, y) => x.zeit.getTime() - y.zeit.getTime())) {
    const schluessel = createHash("sha256").update([t.zeit.toISOString(), ziffern(t.karte), t.betrag, t.liter, t.produkt].join("|")).digest("hex").slice(0, 32);
    if (await db.tankvorgang.findUnique({ where: { schluessel } })) { doppelt++; continue; }
    const f = fahrzeugFinden(t, alle);
    const hinweise = await tankPruefen(t, f, a);
    const karte = ziffern(t.karte);
    await db.tankvorgang.create({ data: { schluessel, fahrzeugId: f?.id ?? null, karte: karte ? `…${karte.slice(-6)}` : null, zeit: t.zeit, station: t.station?.slice(0, 120) ?? null, ort: t.ort?.slice(0, 80) ?? null, produkt: t.produkt?.slice(0, 80) ?? null, liter: t.liter ?? null, betrag: t.betrag ?? null, kmStand: t.kmStand ?? null, hinweise, pruefung: hinweise.length ? "AUFFAELLIG" : "OK" } });
    if (f && t.kmStand && (!f.kmStand || t.kmStand > f.kmStand)) await db.fahrzeug.update({ where: { id: f.id }, data: { kmStand: t.kmStand, kmStandAm: t.zeit } });
    neu++; if (hinweise.length) auffaellig++;
  }
  return { neu, doppelt, auffaellig };
}
