"use client";
import { useState } from "react";
import { stundensatz, type StundensatzEingabe } from "@/lib/kalkulation";
import { Formular, Absenden, type FormZustand } from "./formular";

const eur = (n: number) => n.toLocaleString("de-DE", { style: "currency", currency: "EUR" });

type Gespeichert = StundensatzEingabe & { fahrzeugeAuto?: boolean; versicherungenAuto?: boolean; verrechnungssatzEigen?: number };

export function StundensatzRechner({ start, auto, action }: { start: Gespeichert; auto: { fahrzeuge: number; versicherungen: number }; action: (p: FormZustand, fd: FormData) => Promise<FormZustand> }) {
  const [e, setE] = useState<Gespeichert>(start);
  const set = (k: keyof Gespeichert) => (ev: React.ChangeEvent<HTMLInputElement>) =>
    setE({ ...e, [k]: ev.target.type === "checkbox" ? ev.target.checked : Number(ev.target.value.replace(",", ".")) || 0 });
  const eingabe = { ...e, fahrzeuge: (e.fahrzeugeAuto ? auto.fahrzeuge : 0) + e.fahrzeuge, versicherungen: (e.versicherungenAuto ? auto.versicherungen : 0) + e.versicherungen };
  const r = stundensatz(eingabe);
  const eigen = e.verrechnungssatzEigen ?? 0;
  const feld = (k: keyof StundensatzEingabe, label: string, einheit: string, hinweis?: string) => (
    <label className="block min-w-0">
      <span className="label">{label}</span>
      <div className="relative">
        <input name={k} inputMode="decimal" defaultValue={String(start[k]).replace(".", ",")} onChange={set(k)} className="feld pr-14 text-right tabular-nums" />
        <span className="pointer-events-none absolute inset-y-0 right-3 flex items-center text-sm text-slate-400">{einheit}</span>
      </div>
      {hinweis && <span className="mt-1 block text-xs text-slate-500">{hinweis}</span>}
    </label>
  );
  return (
    <Formular action={action} className="grid gap-6 lg:grid-cols-3">
      <div className="space-y-6 lg:col-span-2">
        <section className="karte">
          <h2 className="mb-4 text-lg font-semibold">1 · Lohn</h2>
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            {feld("lohnStunde", "Ø Stundenlohn Monteur (brutto)", "€/h")}
            {feld("lohnnebenkostenProzent", "Lohnnebenkosten", "%", "AG-Anteil SV, BG, Urlaub, Krankheit, Feiertage – im Handwerk meist 70–100 %")}
            {feld("monteure", "Anzahl produktive Monteure", "")}
            {feld("produktiveStundenJahr", "Verrechenbare Stunden je Monteur", "h/Jahr", "Nach Urlaub, Krankheit, Fahrt- und Rüstzeit meist 1.300–1.500 h")}
          </div>
        </section>
        <section className="karte">
          <h2 className="mb-4 text-lg font-semibold">2 · Gemeinkosten pro Jahr</h2>
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            {feld("miete", "Miete, Lager, Nebenkosten", "€")}
            <div>
              {feld("fahrzeuge", e.fahrzeugeAuto ? "Fahrzeuge – zusätzlich (Sprit, Reparatur)" : "Fahrzeuge gesamt", "€")}
              <label className="mt-1 flex items-center gap-2 text-xs text-slate-600"><input type="checkbox" name="fahrzeugeAuto" defaultChecked={start.fahrzeugeAuto} onChange={set("fahrzeugeAuto")} /> Leasingraten aus „Fahrzeuge“ übernehmen ({eur(auto.fahrzeuge)})</label>
            </div>
            <div>
              {feld("versicherungen", e.versicherungenAuto ? "Versicherungen – zusätzlich" : "Versicherungen gesamt", "€")}
              <label className="mt-1 flex items-center gap-2 text-xs text-slate-600"><input type="checkbox" name="versicherungenAuto" defaultChecked={start.versicherungenAuto} onChange={set("versicherungenAuto")} /> Beiträge aus „Versicherungen“ übernehmen ({eur(auto.versicherungen)})</label>
            </div>
            {feld("buero", "Büro, Telefon, Software, Steuerberater", "€")}
            {feld("werkzeug", "Werkzeug, Messgeräte, Abschreibung", "€")}
            {feld("unternehmerlohn", "Unternehmerlohn (Chef, nicht verrechnet)", "€")}
            {feld("sonstiges", "Sonstiges (Werbung, Kammer, Bank …)", "€")}
          </div>
        </section>
        <section className="karte">
          <h2 className="mb-4 text-lg font-semibold">3 · Gewinn & Material</h2>
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            {feld("wagnisGewinnProzent", "Wagnis & Gewinn", "%")}
            {feld("materialAufschlagProzent", "Standard-Aufschlag auf Material-EK", "%", "Wird verwendet, wenn beim Material kein eigener VK hinterlegt ist")}
          </div>
        </section>
      </div>

      <aside className="lg:sticky lg:top-6 lg:self-start">
        <section className="karte border-oz-100 bg-gradient-to-b from-oz-50 to-white">
          <h2 className="text-lg font-semibold">Ihr Stundenverrechnungssatz</h2>
          <div className="mt-4 space-y-2 text-sm tabular-nums">
            <Zeile t="Lohnkosten je Stunde" w={eur(r.lohnkosten)} />
            <Zeile t={`Gemeinkosten je Stunde (${eur(r.gemeinkostenJahr)} / Jahr)`} w={eur(r.gemeinkosten)} />
            <Zeile t="Selbstkosten je Stunde" w={eur(r.selbstkosten)} fett />
            <Zeile t={`+ Wagnis & Gewinn ${e.wagnisGewinnProzent} %`} w={eur(r.gewinn)} />
          </div>
          <div className="mt-4 border-t border-oz-100 pt-4">
            <div className="text-sm text-slate-500">mindestens netto</div>
            <div className="text-4xl font-semibold tracking-tight text-oz-700">{eur(r.verrechnungssatz)}</div>
            <div className="text-xs text-slate-500">= {r.zuschlagProzent} % Zuschlag auf den Bruttolohn</div>
          </div>
          <label className="mt-5 block">
            <span className="label">Satz für Angebote (leer = berechneter)</span>
            <input name="verrechnungssatzEigen" inputMode="decimal" defaultValue={eigen ? String(eigen).replace(".", ",") : ""} onChange={set("verrechnungssatzEigen")} placeholder={String(Math.ceil(r.verrechnungssatz))} className="feld text-right" />
            {eigen > 0 && eigen < r.selbstkosten && <span className="mt-1 block text-xs font-medium text-red-700">⚠ Unter Ihren Selbstkosten – jede Stunde kostet Sie Geld.</span>}
            {eigen > 0 && eigen >= r.selbstkosten && eigen < r.verrechnungssatz && <span className="mt-1 block text-xs text-amber-700">Deckt die Kosten, aber weniger Gewinn als geplant.</span>}
          </label>
          <Absenden className="btn-primaer mt-4 w-full">Kalkulation speichern</Absenden>
        </section>
      </aside>
    </Formular>
  );
}

function Zeile({ t, w, fett }: { t: string; w: string; fett?: boolean }) {
  return <div className={`flex justify-between gap-3 ${fett ? "border-t border-oz-100 pt-2 font-semibold" : ""}`}><span className="text-slate-600">{t}</span><span>{w}</span></div>;
}
