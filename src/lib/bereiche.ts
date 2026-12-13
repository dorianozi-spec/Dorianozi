// Zentrale Navigation des CRM: genau neun Hauptbereiche, darin flache Reiter.
// Jede Seite gehört über ihren Pfad zu genau einem Bereich. Menü, Handy-Leiste, Reiterleiste,
// Brotkrumen und die erlaubten Rücksprungziele werden alle aus dieser einen Liste erzeugt.
// Sichtbarkeit je Rolle muss zu den requireBenutzer(...)-Prüfungen der Seiten passen (Test: tests/navigation.test.ts).
import type { Rolle } from "@prisma/client";
import type { ZeichenName } from "@/components/symbole";

export type Reiter = { href: string; text: string; rollen?: Rolle[] };
export type Bereich = {
  id: string;
  text: string;
  zeichen: ZeichenName;
  /** Pfad-Anfänge, die zu diesem Bereich gehören (auch Detailseiten) */
  pfade: string[];
  reiter: Reiter[];
};

const BUERO: Rolle[] = ["ADMIN", "BUERO"];
const CHEF: Rolle[] = ["ADMIN"];
const DRAUSSEN: Rolle[] = ["ADMIN", "MONTEUR"]; // wer selbst zu Kunden fährt

export const BEREICHE: Bereich[] = [
  { id: "uebersicht", text: "Übersicht", zeichen: "uebersicht", pfade: ["/aufgaben"], reiter: [
    { href: "/", text: "Heute" },
    { href: "/aufgaben", text: "Aufgaben" },
  ] },
  { id: "anfragen", text: "Anfragen", zeichen: "anfragen", pfade: ["/anfragen", "/posteingang", "/anrufe"], reiter: [
    { href: "/anfragen", text: "Anfragen", rollen: BUERO },
    { href: "/anrufe", text: "Anrufe" },
  ] },
  { id: "kunden", text: "Kunden", zeichen: "kunden", pfade: ["/kunden", "/standorte"], reiter: [
    { href: "/kunden", text: "Kunden" },
  ] },
  { id: "auftraege", text: "Aufträge", zeichen: "auftraege", pfade: ["/auftraege", "/projekte", "/belege"], reiter: [
    { href: "/auftraege", text: "Aufträge", rollen: BUERO },
    { href: "/belege", text: "Angebote & Rechnungen", rollen: BUERO },
    { href: "/auftraege/meine", text: "Meine Aufträge", rollen: DRAUSSEN },
  ] },
  { id: "planung", text: "Planung", zeichen: "planung", pfade: ["/plantafel", "/zeiten", "/fahrzeuge", "/personal"], reiter: [
    { href: "/plantafel", text: "Plantafel" },
    { href: "/zeiten", text: "Zeiten" },
    { href: "/fahrzeuge", text: "Fahrzeuge" },
    { href: "/personal", text: "Team", rollen: CHEF },
    { href: "/personal/bewerbungen", text: "Bewerbungen", rollen: CHEF },
  ] },
  { id: "anlagen", text: "Anlagen", zeichen: "anlagen", pfade: ["/anlagen"], reiter: [
    { href: "/anlagen", text: "Anlagen" },
  ] },
  { id: "dokumente", text: "Dokumente", zeichen: "dokumente", pfade: ["/protokolle", "/finanzen", "/versicherungen"], reiter: [
    { href: "/protokolle", text: "Protokolle" },
    { href: "/finanzen/ausgaben", text: "Eingangsrechnungen", rollen: BUERO },
    { href: "/finanzen", text: "Finanzen", rollen: CHEF },
    { href: "/versicherungen", text: "Versicherungen", rollen: CHEF },
  ] },
  { id: "einstellungen", text: "Einstellungen", zeichen: "einstellungen", pfade: ["/einstellungen", "/material", "/kalkulation", "/integrationen", "/mehr"], reiter: [
    { href: "/einstellungen", text: "Mein Konto" },
    { href: "/material", text: "Material & Preise", rollen: BUERO },
    { href: "/kalkulation", text: "Firma & Kalkulation", rollen: CHEF },
    { href: "/integrationen", text: "Integrationen", rollen: CHEF },
  ] },
  { id: "sicherheit", text: "Sicherheit", zeichen: "sicherheit", pfade: ["/sicherheit", "/benutzer", "/datenschutz"], reiter: [
    { href: "/sicherheit", text: "Mein Zugang" },
    { href: "/benutzer", text: "Benutzer & Rollen", rollen: CHEF },
    { href: "/sicherheit/lage", text: "Sicherheitslage", rollen: CHEF },
    { href: "/sicherheit/protokoll", text: "Änderungsprotokoll", rollen: CHEF },
    { href: "/datenschutz", text: "Datenschutz", rollen: CHEF },
    { href: "/sicherheit/webseite", text: "Webseiten-Annahme", rollen: CHEF },
  ] },
];

const darf = (r: Reiter, rolle: Rolle) => !r.rollen || r.rollen.includes(rolle);

export type SichtbarerBereich = Omit<Bereich, "reiter"> & { reiter: Reiter[]; href: string };

/** Bereiche mit den Reitern, die diese Rolle sehen darf. Bereiche ohne erlaubten Reiter fallen weg. */
export function bereicheFuer(rolle: Rolle): SichtbarerBereich[] {
  return BEREICHE.map((b) => ({ ...b, reiter: b.reiter.filter((r) => darf(r, rolle)) }))
    .filter((b) => b.reiter.length > 0)
    .map((b) => ({ ...b, href: b.reiter[0].href }));
}

/** Untere Leiste am Handy (Büro): vier Bereiche + "Mehr". */
export function handyBereiche(rolle: Rolle): string[] {
  return rolle === "MONTEUR" ? [] : ["uebersicht", "anfragen", "kunden", "planung"];
}

/**
 * Ein Knopf der unteren Handy-Leiste. "muster" bestimmt, wann er aktiv ist:
 * "/pfad" = der Pfad und alles darunter, "/pfad/*" = nur Unterseiten (z. B. ein einzelner Einsatz).
 */
export type HandyPunkt = { href: string; text: string; zeichen: ZeichenName; muster: string[]; bereich?: string };

/** Monteure draußen: vier direkte Ziele statt Bereiche. Heute · Aufträge · Woche · Zeiten (+ Mehr). */
const MONTEUR_LEISTE: HandyPunkt[] = [
  { href: "/", text: "Heute", zeichen: "uebersicht", muster: ["/", "/aufgaben"] },
  { href: "/auftraege/meine", text: "Aufträge", zeichen: "auftraege", muster: ["/auftraege/meine", "/plantafel/*", "/anlagen/*/protokoll", "/standorte/*/arbeitsbericht"] },
  { href: "/plantafel", text: "Woche", zeichen: "planung", muster: ["/plantafel"] },
  { href: "/zeiten", text: "Zeiten", zeichen: "uhr", muster: ["/zeiten"] },
];

export function handyLeiste(rolle: Rolle, bereiche: SichtbarerBereich[]): HandyPunkt[] {
  if (rolle === "MONTEUR") return MONTEUR_LEISTE;
  return handyBereiche(rolle)
    .map((id) => bereiche.find((b) => b.id === id))
    .filter((b): b is SichtbarerBereich => !!b)
    .map((b) => ({ href: b.href, text: b.text, zeichen: b.zeichen, muster: [...b.pfade, ...b.reiter.map((r) => r.href)], bereich: b.id }));
}

function musterPasst(pfad: string, m: string) {
  if (!m.includes("*")) return passt(pfad, m);
  const teile = m.split("/"), p = pfad.split("/");
  if (m.endsWith("/*")) return p.length >= teile.length && teile.slice(0, -1).every((t, i) => t === "*" ? !!p[i] : t === p[i]) && !!p[teile.length - 1];
  return p.length === teile.length && teile.every((t, i) => t === "*" ? !!p[i] : t === p[i]);
}

/** Welcher Knopf der Handy-Leiste ist aktiv? (genauestes Muster gewinnt; keiner = "Mehr") */
export function handyAktiv(pfad: string, punkte: HandyPunkt[]): HandyPunkt | undefined {
  let best: { p: HandyPunkt; l: number } | null = null;
  for (const p of punkte) for (const m of p.muster) {
    if (musterPasst(pfad, m) && (!best || m.length > best.l)) best = { p, l: m.length };
  }
  return best?.p;
}

const passt = (pfad: string, anfang: string) => anfang === "/" ? pfad === "/" : pfad === anfang || pfad.startsWith(anfang + "/");

/** Zu welchem Bereich gehört ein Pfad? (längster passender Anfang gewinnt) */
export function bereichVon<T extends { id: string; pfade: string[]; reiter: Reiter[] } = Bereich>(pfad: string, bereiche: T[] = BEREICHE as unknown as T[]): T | undefined {
  let best: { b: T; l: number } | null = null;
  for (const b of bereiche) {
    for (const a of [...b.pfade, ...b.reiter.map((r) => r.href)]) {
      if (passt(pfad, a) && (!best || a.length > best.l)) best = { b, l: a.length };
    }
  }
  return best?.b;
}

/** Welcher Reiter ist auf diesem Pfad aktiv? */
export function reiterVon(pfad: string, reiter: Reiter[]) {
  let best: Reiter | undefined;
  for (const r of reiter) if (passt(pfad, r.href) && (!best || r.href.length > best.href.length)) best = r;
  return best;
}

/** Alle Listen-Seiten (Reiter-Ziele). Nur deren Such-/Filterzustand wird für "Zurück" gemerkt. */
export const LISTEN = new Set(BEREICHE.flatMap((b) => b.reiter.map((r) => r.href)));

/**
 * Sicheres internes Rücksprungziel: nur Pfade dieses CRM, kein fremder Server, kein "//", keine API,
 * keine Steuerzeichen. Alles andere → Ersatzziel. Schutz gegen offene Weiterleitungen.
 */
export function sicheresZiel(ziel: unknown, ersatz = "/"): string {
  if (typeof ziel !== "string" || ziel.length > 2000) return ersatz;
  if (!ziel.startsWith("/") || ziel.startsWith("//") || ziel.startsWith("/\\") || /[\u0000-\u001f\u007f\\]/.test(ziel)) return ersatz;
  let url: URL;
  try { url = new URL(ziel, "http://crm.invalid"); } catch { return ersatz; }
  if (url.origin !== "http://crm.invalid") return ersatz;
  const pfad = url.pathname;
  if (pfad.startsWith("/api") || pfad.startsWith("/login") || pfad.startsWith("/_next")) return ersatz;
  if (!bereichVon(pfad)) return ersatz;
  return pfad + url.search + url.hash;
}
