"use client";
import type { StammGruppe } from "@/lib/stamm";
import { Absenden, Formular, type FormZustand } from "./formular";

export function StammFormular({ gruppen, werte, action, knopf, children }: {
  gruppen: StammGruppe[];
  werte: Record<string, string | boolean>;
  action: (prev: FormZustand, fd: FormData) => Promise<FormZustand>;
  knopf: string;
  children?: React.ReactNode; // zusätzliche Felder (z. B. Auswahl aus der Datenbank)
}) {
  return (
    <Formular action={action} className="space-y-6">
      {gruppen.map((g) => (
        <section key={g.titel} className="karte">
          <h2 className="text-lg font-semibold">{g.titel}</h2>
          {g.hinweis && <p className="mt-1 text-sm text-slate-500">{g.hinweis}</p>}
          <div className="mt-4 grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3 [&>*]:min-w-0">
            {g.felder.map((f) => {
              const w = werte[f.name];
              const label = (
                <span className="label">
                  {f.label}{f.pflicht && <span className="text-red-600"> *</span>}
                  {f.geheim && <span title="wird verschlüsselt gespeichert" className="ml-1 text-xs text-slate-400">🔒</span>}
                </span>
              );
              const hinweis = f.hinweis && <span className="mt-1 block text-xs text-slate-500">{f.hinweis}</span>;
              if (f.typ === "haken")
                return (
                  <label key={f.name} className="flex items-center gap-3 self-end rounded-lg border border-slate-200 p-3">
                    <input type="checkbox" name={f.name} defaultChecked={Boolean(w)} className="h-5 w-5" />
                    <span className="font-medium">{f.label}</span>
                  </label>
                );
              if (f.typ === "lang")
                return (
                  <label key={f.name} className="block sm:col-span-2 lg:col-span-3">
                    {label}
                    <textarea name={f.name} defaultValue={String(w ?? "")} rows={3} className="feld" required={f.pflicht} />
                    {hinweis}
                  </label>
                );
              if (f.typ === "auswahl")
                return (
                  <label key={f.name} className="block">
                    {label}
                    <select name={f.name} defaultValue={String(w ?? "")} className="feld">
                      {!f.pflicht && <option value="">–</option>}
                      {f.optionen!.map(([k, t]) => <option key={k} value={k}>{t}</option>)}
                    </select>
                    {hinweis}
                  </label>
                );
              const typ = f.typ === "datum" ? "date" : f.typ === "farbe" ? "color" : f.typ && ["zahl", "ganzzahl", "euro"].includes(f.typ) ? "text" : "text";
              return (
                <label key={f.name} className={`block ${f.breit ? "sm:col-span-2" : ""}`}>
                  {label}
                  <input name={f.name} type={typ} defaultValue={String(w ?? (f.typ === "farbe" ? "#0077d6" : ""))} required={f.pflicht}
                    inputMode={f.typ === "zahl" || f.typ === "euro" ? "decimal" : f.typ === "ganzzahl" ? "numeric" : undefined}
                    autoComplete="off" className={f.typ === "farbe" ? "feld h-11 p-1" : "feld"} />
                  {hinweis}
                </label>
              );
            })}
          </div>
        </section>
      ))}
      {children}
      <div className="sticky bottom-20 z-[5] md:bottom-4"><Absenden className="btn-primaer w-full shadow-lg sm:w-auto">{knopf}</Absenden></div>
    </Formular>
  );
}
