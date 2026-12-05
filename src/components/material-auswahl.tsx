"use client";
import { useMemo, useState } from "react";

export type KatalogEintrag = { bezeichnung: string; einheit: string; kategorie: string };
type Zeile = { bez: string; menge: string; einheit: string };

/** Material per Suche/Tippen auswählen, Menge mit + / − anpassen. */
export function MaterialAuswahl({ name, katalog }: { name: string; katalog: KatalogEintrag[] }) {
  const [zeilen, setZeilen] = useState<Zeile[]>([]);
  const [suche, setSuche] = useState("");
  const [offen, setOffen] = useState(false);

  const treffer = useMemo(() => {
    const q = suche.trim().toLowerCase();
    const liste = q ? katalog.filter((k) => k.bezeichnung.toLowerCase().includes(q) || k.kategorie.toLowerCase().includes(q)) : katalog;
    return liste.slice(0, q ? 12 : 60);
  }, [suche, katalog]);

  const hinzu = (bez: string, einheit: string) => {
    setZeilen((z) => {
      const i = z.findIndex((x) => x.bez === bez);
      if (i >= 0) return z.map((x, j) => (j === i ? { ...x, menge: String((Number(x.menge.replace(",", ".")) || 0) + 1).replace(".", ",") } : x));
      return [...z, { bez, menge: "1", einheit }];
    });
    setSuche("");
    setOffen(false);
  };
  const aendern = (i: number, teil: Partial<Zeile>) => setZeilen((z) => z.map((x, j) => (j === i ? { ...x, ...teil } : x)));
  const schritt = (i: number, d: number) => {
    const n = Math.max(0, (Number(zeilen[i].menge.replace(",", ".")) || 0) + d);
    aendern(i, { menge: String(Math.round(n * 100) / 100).replace(".", ",") });
  };

  const kategorien = [...new Set(treffer.map((t) => t.kategorie))];

  return (
    <div className="min-w-0 space-y-3 sm:col-span-2">
      {zeilen.map((z, i) => (
        <div key={i} className="flex items-center gap-2 rounded-lg border border-slate-200 p-2">
          <input type="hidden" name={`${name}_bez`} value={z.bez} />
          <input type="hidden" name={`${name}_einheit`} value={z.einheit} />
          <div className="min-w-0 flex-1 truncate">{z.bez}</div>
          <button type="button" onClick={() => schritt(i, -1)} className="h-9 w-9 rounded-lg border border-slate-300 text-lg">−</button>
          <input name={`${name}_menge`} value={z.menge} onChange={(e) => aendern(i, { menge: e.target.value })} inputMode="decimal" className="feld w-16 px-1 text-center" />
          <button type="button" onClick={() => schritt(i, 1)} className="h-9 w-9 rounded-lg border border-slate-300 text-lg">+</button>
          <span className="w-14 text-sm text-slate-500">{z.einheit}</span>
          <button type="button" onClick={() => setZeilen(zeilen.filter((_, j) => j !== i))} className="text-slate-400 hover:text-red-600" aria-label="Entfernen">✕</button>
        </div>
      ))}

      <div className="relative">
        <input
          value={suche}
          onChange={(e) => { setSuche(e.target.value); setOffen(true); }}
          onFocus={() => setOffen(true)}
          placeholder="+ Material suchen oder antippen …"
          className="feld"
        />
        {offen && (
          <div className="absolute z-20 mt-1 max-h-72 w-full overflow-y-auto rounded-lg border border-slate-200 bg-flaeche shadow-lg">
            {kategorien.map((k) => (
              <div key={k}>
                <div className="sticky top-0 bg-slate-50 px-3 py-1 text-xs font-medium uppercase tracking-wide text-slate-500">{k}</div>
                {treffer.filter((t) => t.kategorie === k).map((t) => (
                  <button type="button" key={t.bezeichnung} onClick={() => hinzu(t.bezeichnung, t.einheit)} className="flex w-full justify-between px-3 py-2.5 text-left hover:bg-oz-50">
                    <span>{t.bezeichnung}</span><span className="text-sm text-slate-400">{t.einheit}</span>
                  </button>
                ))}
              </div>
            ))}
            {suche.trim() && !katalog.some((k) => k.bezeichnung.toLowerCase() === suche.trim().toLowerCase()) && (
              <button type="button" onClick={() => hinzu(suche.trim(), "Stk.")} className="w-full border-t border-slate-100 px-3 py-2.5 text-left text-oz-700 hover:bg-oz-50">
                „{suche.trim()}“ als eigenes Material hinzufügen
              </button>
            )}
            <button type="button" onClick={() => setOffen(false)} className="w-full border-t border-slate-100 px-3 py-2 text-center text-sm text-slate-500">Schließen</button>
          </div>
        )}
      </div>
    </div>
  );
}
