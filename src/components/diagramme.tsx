// Einfache, ruhige Diagramme (Server-Komponenten, ohne Bibliothek).
// Regeln: dünne Balken mit runden Enden, zurückhaltende Achsen, Werte beim Überfahren, Text in Textfarben.

export type Wert = { label: string; wert: number; text?: string; href?: string; farbe?: string };

const BLAU = "#257de0";

/** Senkrechte Balken (z. B. Umsatz je Monat). */
export function Saeulen({ daten, hoehe = 140, format = (n: number) => String(n), farbe = BLAU, titel }: { daten: Wert[]; hoehe?: number; format?: (n: number) => string; farbe?: string; titel: string }) {
  const max = Math.max(1, ...daten.map((d) => d.wert));
  return (
    <figure>
      <div className="flex items-end gap-2" style={{ height: hoehe }} role="img" aria-label={`${titel}: ${daten.map((d) => `${d.label} ${format(d.wert)}`).join(", ")}`}>
        {daten.map((d) => (
          <div key={d.label} className="group relative flex h-full flex-1 flex-col justify-end">
            <div className="pointer-events-none absolute -top-1 left-1/2 z-10 hidden -translate-x-1/2 -translate-y-full whitespace-nowrap rounded-md bg-slate-900 px-2 py-1 text-xs text-slate-50 shadow group-hover:block">{d.label}: {d.text ?? format(d.wert)}</div>
            <div className="mx-auto w-full max-w-10 rounded-t-[4px] transition-opacity group-hover:opacity-80" style={{ height: `${Math.max(d.wert > 0 ? 2 : 0, (d.wert / max) * 100)}%`, background: d.farbe ?? farbe }} />
          </div>
        ))}
      </div>
      <div className="mt-1.5 flex gap-2 border-t border-slate-200 pt-1.5">
        {daten.map((d) => <div key={d.label} className="flex-1 truncate text-center text-xs text-slate-500">{d.label}</div>)}
      </div>
    </figure>
  );
}

/** Waagerechte Balken mit Beschriftung (z. B. Aufträge je Status). */
export function Balken({ daten, format = (n: number) => String(n), farbe = BLAU, titel }: { daten: Wert[]; format?: (n: number) => string; farbe?: string; titel: string }) {
  const max = Math.max(1, ...daten.map((d) => d.wert));
  return (
    <div className="space-y-2" role="img" aria-label={`${titel}: ${daten.map((d) => `${d.label} ${d.text ?? format(d.wert)}`).join(", ")}`}>
      {daten.map((d) => {
        const zeile = (
          <div className="grid grid-cols-[7.5rem_1fr_auto] items-center gap-3 text-sm">
            <span className="truncate text-slate-600">{d.label}</span>
            <div className="h-2.5 rounded-full bg-slate-100"><div className="h-2.5 rounded-full" style={{ width: `${(d.wert / max) * 100}%`, background: d.farbe ?? farbe }} /></div>
            <span className="text-right tabular-nums text-slate-700">{d.text ?? format(d.wert)}</span>
          </div>
        );
        return d.href ? <a key={d.label} href={d.href} className="block rounded hover:bg-slate-50">{zeile}</a> : <div key={d.label}>{zeile}</div>;
      })}
    </div>
  );
}

/** Ring (Anteil, z. B. bezahlt vs. offen). */
export function Ring({ teile, mitte, unter }: { teile: { label: string; wert: number; farbe: string }[]; mitte: string; unter?: string }) {
  const summe = teile.reduce((s, t) => s + t.wert, 0) || 1;
  let start = 0;
  const r = 42, u = 2 * Math.PI * r;
  return (
    <div className="flex items-center gap-4">
      <svg viewBox="0 0 100 100" className="h-28 w-28 shrink-0 -rotate-90" role="img" aria-label={teile.map((t) => `${t.label} ${Math.round((t.wert / summe) * 100)} %`).join(", ")}>
        <circle cx="50" cy="50" r={r} fill="none" stroke="var(--color-slate-100)" strokeWidth="12" />
        {teile.map((t) => {
          const len = (t.wert / summe) * u;
          const el = <circle key={t.label} cx="50" cy="50" r={r} fill="none" stroke={t.farbe} strokeWidth="12" strokeDasharray={`${Math.max(0, len - 1.5)} ${u}`} strokeDashoffset={-start}><title>{t.label}</title></circle>;
          start += len;
          return el;
        })}
      </svg>
      <div>
        <div className="text-2xl font-semibold tabular-nums">{mitte}</div>
        {unter && <div className="text-xs text-slate-500">{unter}</div>}
        <ul className="mt-2 space-y-1 text-xs">
          {teile.map((t) => <li key={t.label} className="flex items-center gap-1.5"><span className="h-2.5 w-2.5 rounded-sm" style={{ background: t.farbe }} aria-hidden />{t.label}</li>)}
        </ul>
      </div>
    </div>
  );
}
