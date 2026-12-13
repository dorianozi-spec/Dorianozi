import { NextResponse } from "next/server";
import { DARF_BEARBEITEN } from "@/lib/auth";
import { apiBestaetigung } from "@/lib/bestaetigung";
import { db } from "@/lib/db";
import { stundenVon, berlinTag, berlinZeit } from "@/lib/team";
import { csvText as esc } from "@/lib/csv";
import { protokoll } from "@/lib/protokoll";

/** Monatsliste der Arbeitszeiten als CSV (Excel-tauglich, Semikolon, UTF-8 mit BOM). */
export async function GET(req: Request) {
  // Datenexport: nur mit frischer Bestätigung (Code), sonst erst zur Bestätigungsseite
  const pruefung = await apiBestaetigung(req, DARF_BEARBEITEN);
  if (pruefung.antwort) return pruefung.antwort;
  const b = pruefung.benutzer;
  const monat = new URL(req.url).searchParams.get("monat") ?? new Date().toISOString().slice(0, 7);
  if (!/^\d{4}-\d{2}$/.test(monat)) return new NextResponse("Ungültiger Monat", { status: 400 });
  const start = new Date(`${monat}-01T00:00:00Z`);
  const ende = new Date(Date.UTC(start.getUTCFullYear(), start.getUTCMonth() + 1, 1));
  const z = await db.zeiteintrag.findMany({ where: { beginn: { gte: start, lt: ende }, ende: { not: null } }, include: { mitarbeiter: true, projekt: true }, orderBy: [{ mitarbeiter: { nachname: "asc" } }, { beginn: "asc" }] });
  const zeilen = [["Mitarbeiter", "Datum", "Beginn", "Ende", "Pause (Min.)", "Stunden", "Art", "Projekt", "Notiz"].join(";")];
  for (const e of z)
    zeilen.push([esc(`${e.mitarbeiter.nachname}, ${e.mitarbeiter.vorname}`), berlinTag(e.beginn).split("-").reverse().join("."), berlinZeit(e.beginn), berlinZeit(e.ende!), String(e.pauseMin), stundenVon(e).toFixed(2).replace(".", ","), esc(e.art), esc(e.projekt ? `${e.projekt.nummer} ${e.projekt.titel}` : ""), esc(e.notiz ?? "")].join(";"));
  await protokoll(b.id, "Arbeitszeiten exportiert", "Zeiten", undefined, `Monat ${monat}, ${z.length} Einträge`, { kategorie: "export" });
  return new NextResponse("﻿" + zeilen.join("\r\n"), { headers: { "Content-Type": "text/csv; charset=utf-8", "Content-Disposition": `attachment; filename="Arbeitszeiten-${monat}.csv"`, "Cache-Control": "no-store" } });
}
