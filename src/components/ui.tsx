// Wiederverwendbare Bausteine des Design-Systems. Alle Seiten benutzen diese statt eigener Varianten.
import Link from "next/link";
import type { Status } from "@/lib/fgas";
import { Zeichen, type ZeichenName } from "./symbole";

export { Zurueck } from "./verlauf";

/** Seitenkopf: Titel (Archivo), optional eine Zeile darunter, rechts die Aktionen (höchstens eine Hauptaktion). */
export function Kopf({ titel, unter, children }: { titel: React.ReactNode; unter?: React.ReactNode; children?: React.ReactNode }) {
  return (
    <div className="mb-6 flex flex-wrap items-end justify-between gap-x-4 gap-y-3">
      <div className="min-w-0">
        <h1 className="break-words text-[26px] font-bold leading-tight text-slate-900">{titel}</h1>
        {unter && <div className="mt-1 text-[15px] text-slate-600">{unter}</div>}
      </div>
      {children && <div className="flex flex-wrap items-center gap-2">{children}</div>}
    </div>
  );
}

/** Abschnitt mit Überschrift. "flach" = ohne Fläche (für ruhige Seiten), sonst schlichte Fläche. */
export function Abschnitt({ titel, aktion, children, flach, className = "" }: { titel?: React.ReactNode; aktion?: React.ReactNode; children: React.ReactNode; flach?: boolean; className?: string }) {
  return (
    <section className={`${flach ? "" : "karte"} min-w-0 ${className}`}>
      {(titel || aktion) && (
        <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
          {titel && <h2 className="text-lg font-bold text-slate-900">{titel}</h2>}
          {aktion}
        </div>
      )}
      {children}
    </section>
  );
}

const STATUS_STIL: Record<Status, string> = { ueberfaellig: "chip-gefahr", bald: "chip-warnung", ok: "chip-ok", keine: "chip-neutral" };
const STATUS_TEXT: Record<Status, string> = { ueberfaellig: "Überfällig", bald: "Bald fällig", ok: "OK", keine: "–" };

export function StatusPunkt({ status, text }: { status: Status; text?: string }) {
  return <span className={STATUS_STIL[status]}>{text ?? STATUS_TEXT[status]}</span>;
}

export type Ton = "neutral" | "info" | "ok" | "warnung" | "gefahr" | "akzent";
const TON: Record<Ton, string> = { neutral: "chip-neutral", info: "chip-info", ok: "chip-ok", warnung: "chip-warnung", gefahr: "chip-gefahr", akzent: "chip-akzent" };

export function Chip({ ton = "neutral", children }: { ton?: Ton; children: React.ReactNode }) {
  return <span className={TON[ton]}>{children}</span>;
}

export function Info({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div className="min-w-0">
      <div className="text-xs font-semibold uppercase tracking-wide text-slate-500">{label}</div>
      <div className="mt-0.5 whitespace-pre-line break-words">{children || "–"}</div>
    </div>
  );
}

export function Leer({ children }: { children: React.ReactNode }) {
  return <div className="rounded-[var(--radius-gross)] border border-dashed border-slate-300 px-6 py-8 text-center text-slate-600">{children}</div>;
}

/** Anklickbare Kennzahl (Startseite). Immer ein Link auf die passende gefilterte Liste. */
export function Kennzahl({ zahl, text, href, zeichen, ton = "neutral", unter }: { zahl: number | string; text: string; href: string; zeichen: ZeichenName; ton?: "neutral" | "warnung" | "gefahr"; unter?: string }) {
  const farbe = ton === "gefahr" ? "text-red-700" : ton === "warnung" ? "text-amber-800" : "text-slate-900";
  return (
    <Link href={href} className={`group flex min-w-0 flex-col gap-2 rounded-[var(--radius-gross)] border bg-flaeche p-4 hover:border-oz-600 ${ton === "gefahr" ? "border-red-300" : "border-slate-200"}`}>
      <span className="flex items-center justify-between gap-2 text-sm font-semibold text-slate-600">
        <span className="min-w-0">{text}</span>
        <Zeichen name={zeichen} className={`h-5 w-5 shrink-0 ${ton === "gefahr" ? "text-red-600" : "text-slate-500 group-hover:text-oz-600"}`} />
      </span>
      <span className={`font-titel text-[34px] font-bold leading-none tabular-nums ${farbe}`}>{zahl}</span>
      {unter && <span className="truncate text-sm text-slate-500">{unter}</span>}
    </Link>
  );
}

// ───────── Listen: Adressen mit Suche/Filter/Sortierung/Seite (Zustand steht in der URL) ─────────

export type Parameter = Record<string, string | undefined>;

/** Adresse aus Basis + Parametern; leere Werte fallen weg. */
export function adresse(basis: string, p: Parameter, aenderung: Parameter = {}) {
  const q = new URLSearchParams();
  for (const [k, v] of Object.entries({ ...p, ...aenderung })) if (v) q.set(k, v);
  const s = q.toString();
  return s ? `${basis}?${s}` : basis;
}

/** Reiter innerhalb einer Seite (z. B. Kundenakte). Jeder Reiter hat eine eigene Adresse. */
/** Reiter einer Detailseite. standard = Reiter ohne Parameter in der Adresse (sonst der erste). */
export function SeitenReiter({ basis, p, schluessel = "tab", reiter, aktiv, label, standard }: { basis: string; p: Parameter; schluessel?: string; reiter: { id: string; text: string; anzahl?: number }[]; aktiv: string; label: string; standard?: string }) {
  const ohne = standard ?? reiter[0]?.id;
  return (
    <nav aria-label={label} className="reiter mb-6">
      {reiter.map((r) => (
        <Link key={r.id} href={adresse(basis, p, { [schluessel]: r.id === ohne ? undefined : r.id })} scroll={false} aria-current={aktiv === r.id ? "page" : undefined}>
          {r.text}{r.anzahl ? <span className="ml-1.5 rounded bg-slate-100 px-1.5 text-xs font-semibold text-slate-600">{r.anzahl}</span> : null}
        </Link>
      ))}
    </nav>
  );
}

/** Filter-Chips. wert undefined = "Alle". */
export function Filter({ basis, p, schluessel, optionen, label }: { basis: string; p: Parameter; schluessel: string; optionen: { wert?: string; text: string; anzahl?: number }[]; label: string }) {
  return (
    <nav aria-label={label} className="filter">
      {optionen.map((o) => (
        <Link key={o.wert ?? "_standard"} href={adresse(basis, p, { [schluessel]: o.wert, seite: undefined })} aria-current={(p[schluessel] ?? undefined) === o.wert ? "true" : undefined}>
          {o.text}{o.anzahl !== undefined && <span className="tabular-nums font-normal">{o.anzahl}</span>}
        </Link>
      ))}
    </nav>
  );
}

/** Sortierbarer Tabellenkopf: Klick wechselt auf-/absteigend. */
export function SortKopf({ basis, p, feld, children, className = "" }: { basis: string; p: Parameter; feld: string; children: React.ReactNode; className?: string }) {
  const [akt, richtung] = (p.sort ?? "").split("-");
  const an = akt === feld;
  const neu = an && richtung !== "ab" ? `${feld}-ab` : `${feld}-auf`;
  return (
    <th className={className} aria-sort={an ? (richtung === "ab" ? "descending" : "ascending") : undefined}>
      <Link href={adresse(basis, p, { sort: neu, seite: undefined })} scroll={false} className="inline-flex items-center gap-1 hover:text-slate-800">
        {children}<Zeichen name={an ? (richtung === "ab" ? "ab" : "auf") : "sortierung"} className={`h-3.5 w-3.5 ${an ? "" : "opacity-50"}`} />
      </Link>
    </th>
  );
}

/** Seitenumschaltung unter Listen. */
export function Seiten({ basis, p, seite, seiten, gesamt }: { basis: string; p: Parameter; seite: number; seiten: number; gesamt: number }) {
  if (seiten <= 1) return null;
  return (
    <nav aria-label="Seiten" className="mt-4 flex flex-wrap items-center justify-between gap-2 text-sm text-slate-600">
      <span>Seite {seite} von {seiten} · {gesamt} Einträge</span>
      <span className="flex gap-2">
        {seite > 1 ? <Link className="btn-zweit btn-klein" href={adresse(basis, p, { seite: seite - 1 > 1 ? String(seite - 1) : undefined })}>Zurück</Link> : <span className="btn-zweit btn-klein opacity-40" aria-disabled="true">Zurück</span>}
        {seite < seiten ? <Link className="btn-zweit btn-klein" href={adresse(basis, p, { seite: String(seite + 1) })}>Weiter</Link> : <span className="btn-zweit btn-klein opacity-40" aria-disabled="true">Weiter</span>}
      </span>
    </nav>
  );
}

/** Seite aus der Adresse lesen (1 … max). */
export function seiteAus(p: Parameter, gesamt: number, proSeite: number) {
  const seiten = Math.max(1, Math.ceil(gesamt / proSeite));
  const seite = Math.min(seiten, Math.max(1, Number.parseInt(p.seite ?? "1", 10) || 1));
  return { seite, seiten, skip: (seite - 1) * proSeite };
}

/** Suchfeld für Listen (GET, Zustand in der Adresse). Versteckte Felder halten die übrigen Filter. */
export function Suche({ basis, p, platzhalter, behalten = [] }: { basis: string; p: Parameter; platzhalter: string; behalten?: string[] }) {
  return (
    <form action={basis} role="search" className="relative min-w-0 flex-1">
      {behalten.map((k) => p[k] ? <input key={k} type="hidden" name={k} value={p[k]} /> : null)}
      <Zeichen name="suche" className="pointer-events-none absolute left-3 top-1/2 h-5 w-5 -translate-y-1/2 text-slate-500" />
      <input name="q" type="search" defaultValue={p.q ?? ""} placeholder={platzhalter} aria-label={platzhalter} className="feld pl-10" />
    </form>
  );
}
