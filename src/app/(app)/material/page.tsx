import { db } from "@/lib/db";
import { requireBenutzer, DARF_BEARBEITEN } from "@/lib/auth";
import { materialAnlegen, materialUmschalten } from "@/lib/aktionen/material";
import { Formular, Absenden } from "@/components/formular";
import { Feld } from "@/components/feld";
import { Kopf } from "@/components/ui";

export const dynamic = "force-dynamic";

export default async function MaterialSeite() {
  await requireBenutzer(DARF_BEARBEITEN);
  const alle = await db.material.findMany({ orderBy: [{ kategorie: "asc" }, { bezeichnung: "asc" }] });
  const kategorien = [...new Set(alle.map((m) => m.kategorie))];
  return (
    <>
      <Kopf titel="Material-Katalog" unter="Diese Materialien können Monteure im Arbeitsbericht mit einem Tipp auswählen." />
      <div className="grid gap-6 lg:grid-cols-3">
        <div className="space-y-4 lg:col-span-2">
          {kategorien.map((k) => (
            <section key={k} className="karte">
              <h2 className="mb-2 font-semibold">{k}</h2>
              <ul className="divide-y divide-slate-100">
                {alle.filter((m) => m.kategorie === k).map((m) => (
                  <li key={m.id} className={`flex items-center justify-between py-2 ${m.aktiv ? "" : "text-slate-400 line-through"}`}>
                    <span>{m.bezeichnung} <span className="text-sm text-slate-500">({m.einheit})</span></span>
                    <form action={materialUmschalten.bind(null, m.id)}>
                      <button className="text-sm text-oz-600 hover:underline">{m.aktiv ? "Ausblenden" : "Wieder anzeigen"}</button>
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
