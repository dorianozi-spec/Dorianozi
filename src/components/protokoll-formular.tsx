"use client";
import { useActionState, useRef } from "react";
import { useFormStatus } from "react-dom";
import type { Definition, Feld } from "@/lib/protokolle";
import { CHECK_WERTE } from "@/lib/protokolle";
import type { FormZustand } from "./formular";
import { Unterschrift } from "./unterschrift";
import { MaterialAuswahl, type KatalogEintrag } from "./material-auswahl";

function FeldEingabe({ f, katalog }: { f: Feld; katalog: KatalogEintrag[] }) {
  const name = `f_${f.key}`;
  switch (f.typ) {
    case "check":
      return (
        <div className="flex flex-col gap-2 border-b border-slate-100 py-2 sm:flex-row sm:items-center sm:justify-between">
          <span>{f.label}</span>
          <div className="flex gap-1">
            {Object.entries(CHECK_WERTE).map(([v, t]) => (
              <label key={v} className="cursor-pointer">
                <input type="radio" name={name} value={v} className="peer sr-only" />
                <span className={`inline-block rounded-lg border px-3 py-2 text-sm peer-checked:text-white ${
                  v === "ok" ? "peer-checked:border-emerald-600 peer-checked:bg-emerald-600" : v === "mangel" ? "peer-checked:border-red-600 peer-checked:bg-red-600" : "peer-checked:border-slate-500 peer-checked:bg-slate-500"
                } border-slate-300 bg-flaeche`}>{t}</span>
              </label>
            ))}
          </div>
        </div>
      );
    case "zahl":
      return (
        <label className="block">
          <span className="label">{f.label}{f.einheit ? ` (${f.einheit})` : ""}</span>
          <input name={name} inputMode="decimal" className="feld" placeholder="–" />
        </label>
      );
    case "zeit":
      return (
        <label className="block">
          <span className="label">{f.label}</span>
          <input name={name} type="time" className="feld" />
        </label>
      );
    case "auswahl":
      return (
        <label className="block">
          <span className="label">{f.label}{f.pflicht && <span className="text-red-600"> *</span>}</span>
          <select name={name} className="feld" defaultValue="" required={f.pflicht}>
            <option value="">– bitte wählen –</option>
            {f.optionen.map((o) => <option key={o} value={o}>{o}</option>)}
          </select>
        </label>
      );
    case "text":
      return (
        <label className="block sm:col-span-2">
          <span className="label">{f.label}{f.pflicht && <span className="text-red-600"> *</span>}</span>
          {f.mehrzeilig ? <textarea name={name} rows={3} className="feld" required={f.pflicht} /> : <input name={name} className="feld" required={f.pflicht} />}
        </label>
      );
    case "material":
      return <MaterialAuswahl name={f.key} katalog={katalog} />;
  }
}

function AbschnittBox({ ab, katalog }: { ab: Definition["abschnitte"][number]; katalog: KatalogEintrag[] }) {
  const ref = useRef<HTMLElement>(null);
  const hatChecks = ab.felder.some((f) => f.typ === "check");
  const nurChecks = ab.felder.every((f) => f.typ === "check" || f.typ === "auswahl");
  const inhalt = (
    <div className={nurChecks ? "space-y-1" : "grid grid-cols-1 gap-4 sm:grid-cols-2 [&>*]:min-w-0"}>
      {ab.felder.map((f) => <FeldEingabe key={f.key} f={f} katalog={katalog} />)}
    </div>
  );
  return (
    <section ref={ref} className="karte">
      {ab.optional ? (
        <details>
          <summary className="cursor-pointer text-lg font-semibold">{ab.titel} <span className="text-sm font-normal text-slate-500">(optional, antippen)</span></summary>
          <div className="mt-3">{inhalt}</div>
        </details>
      ) : (
        <>
          <div className="mb-1 flex items-center justify-between gap-2">
            <h2 className="text-lg font-semibold">{ab.titel}</h2>
            {hatChecks && (
              <button
                type="button"
                className="rounded-lg border border-emerald-600 px-3 py-1.5 text-sm font-medium text-emerald-700 hover:bg-emerald-50"
                onClick={() => ref.current?.querySelectorAll<HTMLInputElement>('input[type=radio][value=ok]').forEach((r) => (r.checked = true))}
              >
                ✓ Alle OK
              </button>
            )}
          </div>
          {ab.hinweis && <p className="mb-2 text-sm text-slate-500">{ab.hinweis}</p>}
          {inhalt}
        </>
      )}
    </section>
  );
}

function Speichern({ sammel }: { sammel?: boolean }) {
  const { pending } = useFormStatus();
  return <button type="submit" disabled={pending} className="btn-primaer w-full py-3 text-lg">{pending ? "Wird gespeichert …" : sammel ? "Speichern & zurück zur Auftragsmappe" : "Protokoll abschließen"}</button>;
}

export function ProtokollFormular({
  def, action, heute, monteurName, sachkundeNr, katalog = [], sammel,
}: {
  katalog?: KatalogEintrag[];
  /** Teil einer Auftragsmappe: keine Unterschrift hier, der Kunde unterschreibt am Ende einmal für alles. */
  sammel?: boolean;
  def: Definition;
  action: (p: FormZustand, fd: FormData) => Promise<FormZustand>;
  heute: string;
  monteurName: string;
  sachkundeNr: string | null;
}) {
  const [zustand, formAction] = useActionState(action, undefined);
  return (
    <form action={formAction} className="space-y-4">
      <div className="karte grid gap-4 sm:grid-cols-2">
        <label className="block">
          <span className="label">Datum</span>
          <input type="date" name="datum" defaultValue={heute} required className="feld" />
        </label>
        <div className="text-sm text-slate-600 sm:pt-7">
          Monteur: <strong>{monteurName}</strong>{sachkundeNr ? ` · Sachkunde-Nr. ${sachkundeNr}` : ""}
        </div>
      </div>

      {def.abschnitte.map((ab) => <AbschnittBox key={ab.titel} ab={ab} katalog={katalog} />)}

      {sammel ? (
        <div className="rounded-lg bg-oz-50 p-3 text-sm text-oz-900">✍ Unterschrieben wird am Ende <b>einmal für alle Protokolle</b> dieses Einsatzes – vom Kunden und von dir.</div>
      ) : (
      <section className="karte space-y-4">
        <h2 className="text-lg font-semibold">Unterschriften</h2>
        <label className="block">
          <span className="label">Name des Kunden / Unterzeichners</span>
          <input name="unterzeichner" className="feld" />
        </label>
        <Unterschrift name="unterschriftKunde" label="Unterschrift Kunde" />
        <Unterschrift name="unterschriftMonteur" label="Unterschrift Monteur" />
      </section>
      )}

      {zustand?.fehler && <div className="rounded-lg bg-red-50 p-3 text-red-800">{zustand.fehler}</div>}
      <Speichern sammel={sammel} />
    </form>
  );
}
