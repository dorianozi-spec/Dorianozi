// Listen für Fahrten außerhalb der Arbeitszeit und Tankvorgänge (nur Chef).
import Link from "next/link";
import type { Fahrt, Tankvorgang } from "@prisma/client";
import { decrypt } from "@/lib/crypto";
import { fahrtEinstufen, tankKlaeren } from "@/lib/aktionen/telematik";

const zeit = (d: Date) => d.toLocaleString("de-DE", { timeZone: "Europe/Berlin", weekday: "short", day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit" });
const uhr = (d: Date) => d.toLocaleTimeString("de-DE", { timeZone: "Europe/Berlin", hour: "2-digit", minute: "2-digit" });
const karte = (lat?: number | null, lon?: number | null) => (lat != null && lon != null ? `https://www.openstreetmap.org/?mlat=${lat}&mlon=${lon}#map=15/${lat}/${lon}` : null);

const PRUEF_STIL: Record<string, string> = { OFFEN: "bg-amber-100 text-amber-900", PRIVAT: "bg-red-100 text-red-800", DIENSTLICH: "bg-emerald-100 text-emerald-800", OK: "bg-slate-100 text-slate-600" };
const PRUEF_TEXT: Record<string, string> = { OFFEN: "ungeklärt", PRIVAT: "privat", DIENSTLICH: "dienstlich", OK: "Arbeitszeit" };

export function FahrtenListe({ fahrten, kennzeichen }: { fahrten: (Fahrt & { fahrzeug?: { kennzeichen: string; id: string } })[]; kennzeichen?: boolean }) {
  if (!fahrten.length) return <p className="text-sm text-slate-500">Keine Fahrten außerhalb der Arbeitszeit. 👍</p>;
  return (
    <ul className="divide-y divide-slate-100">
      {fahrten.map((f) => {
        const grund = decrypt(f.grund);
        const start = karte(f.startLat, f.startLon), ziel = karte(f.zielLat, f.zielLon);
        return (
          <li key={f.id} className="py-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="min-w-0">
                <div className="font-medium">{kennzeichen && f.fahrzeug && <Link href={`/fahrzeuge/${f.fahrzeug.id}`} className="mr-2 text-oz-700 hover:underline">{f.fahrzeug.kennzeichen}</Link>}{zeit(f.beginn)}{f.ende ? `–${uhr(f.ende)}` : " (läuft)"}</div>
                <div className="text-sm text-slate-500">{f.km != null ? `${f.km.toLocaleString("de-DE")} km` : ""}{start && <> · <a href={start} target="_blank" rel="noreferrer" className="hover:underline">Start</a></>}{ziel && <> → <a href={ziel} target="_blank" rel="noreferrer" className="hover:underline">Ziel</a></>}{grund ? ` · ${grund}` : ""}{f.geprueftVon ? ` · geprüft: ${f.geprueftVon}` : ""}</div>
              </div>
              <span className={`rounded-full px-2 py-0.5 text-xs font-medium ${PRUEF_STIL[f.pruefung]}`}>{PRUEF_TEXT[f.pruefung]}</span>
            </div>
            {f.pruefung === "OFFEN" && (
              <form className="mt-2 flex flex-wrap gap-2">
                <input name="grund" placeholder="Grund, z. B. Notdienst Bäckerei Müller" className="feld min-w-0 flex-1 py-1.5 text-sm" />
                <button formAction={fahrtEinstufen.bind(null, f.id, "DIENSTLICH")} className="rounded-md bg-emerald-50 px-3 py-1.5 text-sm font-medium text-emerald-800 hover:bg-emerald-100">dienstlich</button>
                <button formAction={fahrtEinstufen.bind(null, f.id, "PRIVAT")} className="rounded-md bg-red-50 px-3 py-1.5 text-sm font-medium text-red-800 hover:bg-red-100">privat</button>
              </form>
            )}
          </li>
        );
      })}
    </ul>
  );
}

export function TankListe({ liste, kennzeichen }: { liste: (Tankvorgang & { fahrzeug?: { kennzeichen: string; id: string } | null })[]; kennzeichen?: boolean }) {
  if (!liste.length) return <p className="text-sm text-slate-500">Noch keine Tankvorgänge importiert.</p>;
  return (
    <ul className="divide-y divide-slate-100">
      {liste.map((t) => (
        <li key={t.id} className="py-3">
          <div className="flex flex-wrap items-start justify-between gap-2">
            <div className="min-w-0">
              <div className="font-medium">{kennzeichen && (t.fahrzeug ? <Link href={`/fahrzeuge/${t.fahrzeug.id}`} className="mr-2 text-oz-700 hover:underline">{t.fahrzeug.kennzeichen}</Link> : <span className="mr-2 text-red-700">ohne Fahrzeug</span>)}{zeit(t.zeit)} · {t.produkt ?? "?"}{t.liter != null ? ` · ${t.liter.toLocaleString("de-DE")} l` : ""}</div>
              <div className="text-sm text-slate-500">{[t.station, t.ort].filter(Boolean).join(", ")}{t.karte ? ` · Karte ${t.karte}` : ""}{t.kmStand ? ` · ${t.kmStand.toLocaleString("de-DE")} km` : ""}</div>
              {t.hinweise.length > 0 && <ul className="mt-1 space-y-0.5">{t.hinweise.map((h) => <li key={h} className={`text-sm ${t.pruefung === "AUFFAELLIG" ? "text-red-700" : "text-slate-500 line-through"}`}>⚠ {h}</li>)}</ul>}
              {decrypt(t.notiz) && <div className="text-sm text-slate-600">Klärung: {decrypt(t.notiz)}</div>}
            </div>
            <div className="text-right">
              <div className="font-semibold tabular-nums">{t.betrag != null ? t.betrag.toLocaleString("de-DE", { style: "currency", currency: "EUR" }) : "–"}</div>
              {t.pruefung !== "OK" && <span className={`rounded-full px-2 py-0.5 text-xs font-medium ${t.pruefung === "AUFFAELLIG" ? "bg-red-100 text-red-800" : "bg-emerald-100 text-emerald-800"}`}>{t.pruefung === "AUFFAELLIG" ? "auffällig" : "geklärt"}</span>}
            </div>
          </div>
          {t.pruefung === "AUFFAELLIG" && (
            <form action={tankKlaeren.bind(null, t.id)} className="mt-2 flex flex-wrap gap-2">
              <input name="notiz" placeholder="Klärung, z. B. Kanister für Notstromaggregat" className="feld min-w-0 flex-1 py-1.5 text-sm" />
              <button className="rounded-md bg-slate-100 px-3 py-1.5 text-sm font-medium hover:bg-slate-200">als geklärt markieren</button>
            </form>
          )}
        </li>
      ))}
    </ul>
  );
}
