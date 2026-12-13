import { db } from "@/lib/db";
import { requireBenutzer, DARF_BEARBEITEN } from "@/lib/auth";
import { materialAnlegen, materialUmschalten } from "@/lib/aktionen/material";
import { materialPreis } from "@/lib/aktionen/belege";
import { kalkulationsBasis } from "@/lib/einstellungen";
import { vkAusEk } from "@/lib/kalkulation";
import { Formular, Absenden } from "@/components/formular";
import { Feld } from "@/components/feld";
import { Kopf } from "@/components/ui";
import { darfEinkauf } from "@/lib/rechte";

export const dynamic = "force-dynamic";

export default async function MaterialSeite() {
  const ich = await requireBenutzer(DARF_BEARBEITEN);
  // Einkaufspreise nur für Berechtigte: ohne Recht wird der EK nicht ausgegeben (verlässt den Server nicht)
  const intern = darfEinkauf(ich);
  const alle = await db.material.findMany({ orderBy: [{ kategorie: "asc" }, { bezeichnung: "asc" }] });
  const kategorien = [...new Set(alle.map((m) => m.kategorie))];
  const aufschlag = (await kalkulationsBasis()).gespeichert.materialAufschlagProzent;
  const t = (n: number | null) => (n === null ? "" : String(n).replace(".", ","));
  return (
    <>
      <Kopf titel="Material & Preise" unter={intern
        ? `Monteure wählen diese Materialien im Arbeitsbericht aus; im Angebot werden die Preise übernommen. VK leer = EK + ${aufschlag} % Aufschlag (einstellbar unter Kalkulation).`
        : "Monteure wählen diese Materialien im Arbeitsbericht aus; im Angebot werden die Verkaufspreise übernommen. Einkaufspreise sieht nur, wer dafür freigeschaltet ist."} />
      <div className="grid gap-6 lg:grid-cols-3">
        <div className="space-y-4 lg:col-span-2">
          {kategorien.map((k) => (
            <section key={k} className="karte">
              <h2 className="mb-2 font-semibold">{k}</h2>
              <ul className="divide-y divide-slate-100">
                {alle.filter((m) => m.kategorie === k).map((m) => (
                  <li key={m.id} className={`flex flex-wrap items-center justify-between gap-2 py-2 ${m.aktiv ? "" : "text-slate-500 line-through"}`}>
                    <span className="min-w-0 flex-1">{m.bezeichnung} <span className="text-sm text-slate-500">({m.einheit})</span></span>
                    <Formular action={materialPreis.bind(null, m.id)} className="flex items-center gap-1.5">
                      {intern && <input name="ekPreis" defaultValue={t(m.ekPreis)} inputMode="decimal" placeholder="EK €" aria-label="Einkaufspreis" className="feld w-20 px-2 py-1 text-right text-sm" />}
                      <input name="vkPreis" defaultValue={t(m.vkPreis)} inputMode="decimal" placeholder={m.ekPreis !== null ? t(vkAusEk(m.ekPreis, aufschlag)) : "VK €"} aria-label="Verkaufspreis" className="feld w-20 px-2 py-1 text-right text-sm" />
                      <input type="hidden" name="artikelNr" value={m.artikelNr ?? ""} />
                      <Absenden className="rounded-lg px-2 py-1 text-sm text-oz-600 hover:bg-oz-50">✓</Absenden>
                    </Formular>
                    <form action={materialUmschalten.bind(null, m.id)}>
                      <button className="text-sm text-slate-500 hover:text-oz-600" title={m.aktiv ? "Ausblenden" : "Wieder anzeigen"}>{m.aktiv ? "👁" : "↺"}</button>
                    </form>
                  </li>
                ))}
              </ul>
            </section>
          ))}
        </div>
        <section className="karte h-fit">
          <h2 className="mb-3 font-semibold">Material hinzufügen</h2>
          <Formular action={materialAnlegen}>
            <Feld name="bezeichnung" label="Bezeichnung" pflicht />
            <Feld name="einheit" label="Einheit" wert="Stk." hinweis="z. B. Stk., m, kg, Satz" />
            <Feld name="kategorie" label="Kategorie" liste="kat-liste" wert="Sonstiges" />
            <datalist id="kat-liste">{kategorien.map((k) => <option key={k} value={k} />)}</datalist>
            <Absenden>Hinzufügen</Absenden>
          </Formular>
        </section>
      </div>
    </>
  );
}
