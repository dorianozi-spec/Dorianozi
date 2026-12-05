"use client";
// Stundenverrechnungssatz Schritt für Schritt – mit Erklärung je Posten, Grafiken und Branchenvergleich.
import { useState } from "react";
import { stundensatz, type StundensatzEingabe } from "@/lib/kalkulation";
import { BRANCHE_STUNDENSATZ, BRANCHE_WERTE, OHNE_BRANCHENWERT } from "@/lib/branche";
import { Formular, Absenden, type FormZustand } from "./formular";

const eur = (n: number) => n.toLocaleString("de-DE", { style: "currency", currency: "EUR" });
const eur0 = (n: number) => n.toLocaleString("de-DE", { style: "currency", currency: "EUR", maximumFractionDigits: 0 });
const zahl = (n: number) => n.toLocaleString("de-DE", { maximumFractionDigits: 0 });

// Feste Farbreihenfolge (geprüfte Kategorie-Palette): Lohn, Lohnnebenkosten, Gemeinkosten, Gewinn
const FARBEN = { lohn: "#257de0", neben: "#f47230", gemein: "#00b894", gewinn: "#f2a600" };

type Gespeichert = StundensatzEingabe & { fahrzeugeAuto?: boolean; versicherungenAuto?: boolean; verrechnungssatzEigen?: number };

export function StundensatzRechner({ start, auto, action }: { start: Gespeichert; auto: { fahrzeuge: number; versicherungen: number }; action: (p: FormZustand, fd: FormData) => Promise<FormZustand> }) {
  const [e, setE] = useState<Gespeichert>(start);
  const set = (k: keyof Gespeichert) => (ev: React.ChangeEvent<HTMLInputElement>) =>
    setE({ ...e, [k]: ev.target.type === "checkbox" ? ev.target.checked : Number(ev.target.value.replace(",", ".")) || 0 });
  const mitAuto = (x: StundensatzEingabe) => ({ ...x, fahrzeuge: (e.fahrzeugeAuto ? auto.fahrzeuge : 0) + x.fahrzeuge, versicherungen: (e.versicherungenAuto ? auto.versicherungen : 0) + x.versicherungen });
  const eingabe = mitAuto(e);
  const r = stundensatz(eingabe);
  const eigen = e.verrechnungssatzEigen ?? 0;
  const angebot = eigen > 0 ? eigen : Math.ceil(r.verrechnungssatz);

  // Stellschrauben: Was bewirkt eine Änderung?
  const delta = (x: Partial<StundensatzEingabe>) => rundD(stundensatz({ ...eingabe, ...x }).verrechnungssatz - r.verrechnungssatz);
  const hebel = [
    { t: "Produktivquote +5 Prozentpunkte", d: delta({ produktivquote: Math.min(100, e.produktivquote + 5) }), tipp: "weniger Leerfahrten, Material vorab gepackt, Tourenplanung" },
    { t: "3 Krankheitstage weniger je Monteur", d: delta({ krankheitstage: Math.max(0, e.krankheitstage - 3) }), tipp: "Arbeitsschutz, gute Ausrüstung" },
    { t: "Gemeinkosten −10 %", d: delta({ miete: e.miete * 0.9, fahrzeuge: eingabe.fahrzeuge * 0.9, versicherungen: eingabe.versicherungen * 0.9, buero: e.buero * 0.9, werkzeug: e.werkzeug * 0.9, unternehmerlohn: e.unternehmerlohn * 0.9, sonstiges: e.sonstiges * 0.9 }) },
    { t: "Ein Monteur mehr (gleiche Gemeinkosten)", d: delta({ monteure: e.monteure + 1 }), tipp: "Gemeinkosten verteilen sich auf mehr Stunden" },
    { t: "Lohn +1 €/h", d: delta({ lohnStunde: e.lohnStunde + 1 }) },
  ];

  const feld = (k: keyof StundensatzEingabe, label: string, einheit: string, info?: React.ReactNode) => (
    <label className="block min-w-0">
      <span className="label">{label}</span>
      <div className="relative">
        <input name={k} inputMode="decimal" defaultValue={String(start[k] ?? "").replace(".", ",")} onChange={set(k)} className="feld pr-14 text-right tabular-nums" />
        <span className="pointer-events-none absolute inset-y-0 right-3 flex items-center text-sm text-slate-400">{einheit}</span>
      </div>
      {info && <span className="mt-1 block text-xs leading-relaxed text-slate-500">{info}</span>}
    </label>
  );

  const teile = [
    { k: "lohn", t: "Lohn", w: r.direktlohn, f: FARBEN.lohn, info: "Der Bruttostundenlohn, den der Monteur bekommt." },
    { k: "neben", t: "Lohnnebenkosten", w: r.lohnnebenkosten, f: FARBEN.neben, info: "Arbeitgeberanteile, Sonderzahlungen und alle bezahlten Stunden, die nicht verkauft werden (Urlaub, Feiertage, Krankheit, Fahrt, Lager)." },
    { k: "gemein", t: "Gemeinkosten", w: r.gemeinkosten, f: FARBEN.gemein, info: "Ihr Anteil an Miete, Fahrzeugen, Büro, Werkzeug, Versicherungen und Unternehmerlohn – je verkaufter Stunde." },
    { k: "gewinn", t: "Wagnis & Gewinn", w: r.gewinn, f: FARBEN.gewinn, info: "Reserve für Ausfälle, Gewährleistung, Investitionen – und Ihr Gewinn." },
  ];
  const summe = teile.reduce((s, x) => s + x.w, 0) || 1;

  const gemein = [
    { t: "Miete, Lager", w: eingabe.miete }, { t: "Fahrzeuge", w: eingabe.fahrzeuge }, { t: "Versicherungen", w: eingabe.versicherungen },
    { t: "Büro, Software, Steuerberater", w: eingabe.buero }, { t: "Werkzeug, Messgeräte", w: eingabe.werkzeug }, { t: "Unternehmerlohn", w: eingabe.unternehmerlohn }, { t: "Sonstiges", w: eingabe.sonstiges },
  ].sort((a, b) => b.w - a.w);
  const gemeinMax = Math.max(1, ...gemein.map((g) => g.w));

  const stufen = [
    { t: "Bezahlte Stunden", w: r.bezahlteStunden, info: `${e.wochenstunden} h × 52 Wochen` },
    { t: "− Urlaub, Feiertage, Krankheit", w: -r.ausfallStunden, info: `${e.urlaubstage + e.feiertage + e.krankheitstage} Tage × ${zahl(e.wochenstunden / 5)} h` },
    { t: "= Anwesend", w: r.anwesend },
    { t: `× ${e.produktivquote} % verrechenbar`, w: -(r.anwesend - r.produktiveStunden), info: "Fahrt, Lager, Werkstatt, Schulung, Aufräumen" },
    { t: "= Verkaufbare Stunden je Monteur", w: r.produktiveStunden },
  ];

  // Branchenvergleich: Skala 40–110 €
  const sMin = 40, sMax = 110, pos = (x: number) => `${Math.min(100, Math.max(0, ((x - sMin) / (sMax - sMin)) * 100))}%`;

  return (
    <Formular action={action} className="grid gap-6 lg:grid-cols-3 [&>*]:min-w-0">
      <div className="space-y-6 lg:col-span-2">
        <section className="karte">
          <Titel n={1} t="Lohn und Mitarbeiter" />
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            {feld("lohnStunde", "Ø Bruttostundenlohn Monteur", "€/h", "Durchschnitt aller Monteure laut Lohnabrechnung (ohne Zuschläge).")}
            {feld("monteure", "Produktive Monteure", "Pers.", "Nur wer beim Kunden abrechenbar arbeitet. Arbeiten Sie selbst voll mit, zählen Sie sich mit – dann aber Unternehmerlohn anpassen.")}
            {feld("sonderzahlungenProzent", "Sonderzahlungen", "%", "Urlaubs- und Weihnachtsgeld, Vermögenswirksame Leistungen, Prämien – in % vom Jahreslohn.")}
          </div>
        </section>

        <section className="karte">
          <Titel n={2} t="Wie viele Stunden kann ein Monteur verkaufen?" />
          <p className="-mt-2 mb-4 text-sm text-slate-500">Der wichtigste Hebel: Sie bezahlen jede Stunde – verkaufen können Sie aber nur einen Teil davon.</p>
          <div className="grid grid-cols-2 gap-4 sm:grid-cols-5">
            {feld("wochenstunden", "Wochenstunden", "h")}
            {feld("urlaubstage", "Urlaub", "Tage")}
            {feld("feiertage", "Feiertage", "Tage", "Bayern: bis 13")}
            {feld("krankheitstage", "Krankheit", "Tage", "aus Ihrer Lohnabrechnung")}
            {feld("produktivquote", "Verrechenbar", "%", "Anteil der Anwesenheit beim Kunden")}
          </div>
          <div className="mt-5 space-y-1.5" role="img" aria-label={`Von ${r.bezahlteStunden} bezahlten Stunden sind ${r.produktiveStunden} verkaufbar`}>
            {stufen.map((s) => (
              <div key={s.t} className="grid grid-cols-[minmax(0,13rem)_1fr_4.5rem] items-center gap-3 text-sm">
                <span className={s.t.startsWith("=") ? "font-semibold" : "text-slate-600"}>{s.t}{s.info && <span className="block text-xs text-slate-400">{s.info}</span>}</span>
                <div className="h-3 rounded-full bg-slate-100">
                  <div className="h-3 rounded-full" style={{ width: `${(Math.abs(s.w) / r.bezahlteStunden) * 100}%`, background: s.w < 0 ? "#cbd5e1" : FARBEN.lohn, opacity: s.t.startsWith("=") || s.t.startsWith("Bez") ? 1 : 0.6 }} />
                </div>
                <span className="text-right tabular-nums">{zahl(s.w)} h</span>
              </div>
            ))}
          </div>
          <p className="mt-3 text-sm text-slate-600">Nur <b>{zahl((r.produktiveStunden / r.bezahlteStunden) * 100)} %</b> der bezahlten Zeit wird verkauft. Die übrige Zeit steckt in den Lohnnebenkosten.</p>
        </section>

        <section className="karte">
          <Titel n={3} t="Arbeitgeberkosten" />
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
            {feld("svAgProzent", "Sozialversicherung (AG)", "%", "Rente, Kranken- inkl. halber Zusatzbeitrag, Pflege, Arbeitslosen – rund die Hälfte der Gesamtbeiträge.")}
            {feld("bgProzent", "Berufsgenossenschaft", "%", "Beitrag BG ETEM bzw. BG BAU – steht im Beitragsbescheid.")}
            {feld("umlagenProzent", "Umlagen", "%", "U1 (Krankheit), U2 (Mutterschaft), Insolvenzgeld – laut Krankenkasse.")}
          </div>
          <div className="mt-4 grid grid-cols-1 gap-2 rounded-lg bg-slate-50 p-4 text-sm sm:grid-cols-3">
            <Kennzahl t="Jahreslohn je Monteur" w={eur0(r.jahreslohn)} />
            <Kennzahl t="+ Arbeitgeberkosten" w={eur0(r.agKosten)} />
            <Kennzahl t="= Personalkosten / Jahr" w={eur0(r.personalJahr)} fett />
          </div>
          <p className="mt-3 text-sm text-slate-600">Je verkaufter Stunde kostet ein Monteur <b>{eur(r.lohnkosten)}</b> – das sind <b>{zahl(r.lohnnebenkostenProzent)} %</b> mehr als sein Stundenlohn.</p>
        </section>

        <section className="karte">
          <Titel n={4} t="Gemeinkosten pro Jahr" />
          <p className="-mt-2 mb-4 text-sm text-slate-500">Alles, was der Betrieb kostet, aber keinem Auftrag direkt zugeordnet ist. Die Zahlen stehen in Ihrer BWA bzw. beim Steuerberater.</p>
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            {feld("miete", "Miete, Lager, Nebenkosten", "€")}
            <div>
              {feld("fahrzeuge", e.fahrzeugeAuto ? "Fahrzeuge – zusätzlich (Sprit, Reparatur)" : "Fahrzeuge gesamt", "€")}
              <label className="mt-1 flex items-center gap-2 text-xs text-slate-600"><input type="checkbox" name="fahrzeugeAuto" defaultChecked={start.fahrzeugeAuto} onChange={set("fahrzeugeAuto")} /> Leasingraten aus „Fahrzeuge“ übernehmen ({eur0(auto.fahrzeuge)})</label>
            </div>
            <div>
              {feld("versicherungen", e.versicherungenAuto ? "Versicherungen – zusätzlich" : "Versicherungen gesamt", "€")}
              <label className="mt-1 flex items-center gap-2 text-xs text-slate-600"><input type="checkbox" name="versicherungenAuto" defaultChecked={start.versicherungenAuto} onChange={set("versicherungenAuto")} /> Beiträge aus „Versicherungen“ übernehmen ({eur0(auto.versicherungen)})</label>
            </div>
            {feld("buero", "Büro, Telefon, Software, Steuerberater", "€")}
            {feld("werkzeug", "Werkzeug, Messgeräte, Abschreibung", "€", "Vakuumpumpe, Lecksuchgerät, Recyclinggerät, Waage …")}
            {feld("unternehmerlohn", "Unternehmerlohn (Chef)", "€", "Ihr eigenes Gehalt für Büro, Angebote, Kundenpflege – als GmbH-GF Ihr Geschäftsführergehalt inkl. Nebenkosten.")}
            {feld("sonstiges", "Sonstiges (Werbung, Kammer, Bank, Zertifizierung)", "€", "z. B. F-Gase-Zertifizierung, Innung, Webseite")}
          </div>
          <div className="mt-5 space-y-1.5">
            {gemein.map((g) => (
              <div key={g.t} className="grid grid-cols-[minmax(0,13rem)_1fr_5.5rem] items-center gap-3 text-sm">
                <span className="truncate text-slate-600">{g.t}</span>
                <div className="h-3 rounded-full bg-slate-100"><div className="h-3 rounded-full" style={{ width: `${(g.w / gemeinMax) * 100}%`, background: FARBEN.gemein }} /></div>
                <span className="text-right tabular-nums">{eur0(g.w)}</span>
              </div>
            ))}
          </div>
          <p className="mt-3 text-sm text-slate-600">{eur0(r.gemeinkostenJahr)} im Jahr ÷ {zahl(r.stundenGesamt)} verkaufbare Stunden = <b>{eur(r.gemeinkosten)} je Stunde</b>.</p>
        </section>

        <section className="karte">
          <Titel n={5} t="Wagnis, Gewinn und Material" />
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            {feld("wagnisGewinnProzent", "Wagnis & Gewinn", "%", "Auf die Selbstkosten. Deckt Gewährleistung, Forderungsausfälle, schlechte Monate und Investitionen.")}
            {feld("materialAufschlagProzent", "Aufschlag auf Material-EK", "%", "Für Material ohne eigenen VK. Deckt Beschaffung, Lager, Transport, Gewährleistung.")}
          </div>
        </section>

        <section className="karte">
          <h2 className="mb-1 text-lg font-semibold">Branchenvergleich</h2>
          <p className="mb-5 text-sm text-slate-500">Orientierung aus veröffentlichten Quellen – Ihre eigenen Zahlen gehen immer vor.</p>
          <div className="mb-2 text-sm font-medium">{BRANCHE_STUNDENSATZ.text}</div>
          <div className="relative mb-9 mt-8 h-4 rounded-full bg-slate-100" role="img" aria-label={`Branchenspanne ${BRANCHE_STUNDENSATZ.von} bis ${BRANCHE_STUNDENSATZ.bis} Euro, Ihr Mindestsatz ${eur(r.verrechnungssatz)}, Ihr Angebotssatz ${eur(angebot)}`}>
            <div className="absolute inset-y-0 flex items-center justify-between rounded-full bg-slate-300 px-1.5 text-[10px] font-medium text-slate-700" style={{ left: pos(BRANCHE_STUNDENSATZ.von), width: `calc(${pos(BRANCHE_STUNDENSATZ.bis)} - ${pos(BRANCHE_STUNDENSATZ.von)})` }}><span>{BRANCHE_STUNDENSATZ.von} €</span><span>Branche</span><span>{BRANCHE_STUNDENSATZ.bis} €</span></div>
            <Marke x={pos(r.verrechnungssatz)} farbe={FARBEN.neben} text={`Mindestsatz ${eur0(r.verrechnungssatz)}`} oben />
            <Marke x={pos(angebot)} farbe={FARBEN.lohn} text={`Angebot ${eur0(angebot)}`} />
          </div>
          <p className="mb-5 text-sm text-slate-600">
            {r.verrechnungssatz > BRANCHE_STUNDENSATZ.bis ? "Ihr berechneter Mindestsatz liegt über dem üblichen Marktbereich – prüfen Sie Produktivquote und Gemeinkosten." :
              r.verrechnungssatz < BRANCHE_STUNDENSATZ.von ? "Ihr Mindestsatz liegt unter dem Marktbereich – Sie haben Spielraum nach oben." :
              "Ihr Mindestsatz liegt im üblichen Marktbereich."}{" "}
            <a href={BRANCHE_STUNDENSATZ.url} target="_blank" rel="noreferrer" className="text-xs text-slate-400 hover:underline">Quelle: {BRANCHE_STUNDENSATZ.quelle}</a>
          </p>
          <div className="overflow-x-auto">
            <table className="tabelle">
              <thead><tr><th>Kennzahl</th><th>Orientierung</th><th>Ihr Wert</th></tr></thead>
              <tbody>
                {BRANCHE_WERTE.map((v, i) => (
                  <tr key={v.thema}>
                    <td className="align-top"><div className="font-medium">{v.thema}</div>{v.hinweis && <div className="text-xs text-slate-500">{v.hinweis}</div>}<a href={v.url} target="_blank" rel="noreferrer" className="text-xs text-slate-400 hover:underline">{v.quelle}</a></td>
                    <td className="whitespace-nowrap align-top">{v.wert}</td>
                    <td className="whitespace-nowrap align-top tabular-nums">{[`${eur(e.lohnStunde)}/h`, `${e.urlaubstage} Tage, ${e.wochenstunden} h`, `${zahl(e.svAgProzent)} % AG`, "–"][i]}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <p className="mt-3 rounded-lg bg-slate-50 p-3 text-xs text-slate-500">{OHNE_BRANCHENWERT}</p>
        </section>

        <section className="karte">
          <h2 className="mb-1 text-lg font-semibold">Stellschrauben</h2>
          <p className="mb-4 text-sm text-slate-500">So verändert sich Ihr Mindest-Stundensatz:</p>
          <ul className="divide-y divide-slate-100">
            {hebel.map((h) => (
              <li key={h.t} className="flex items-center justify-between gap-3 py-2 text-sm">
                <span>{h.t}{h.tipp && <span className="block text-xs text-slate-400">{h.tipp}</span>}</span>
                <span className={`whitespace-nowrap font-semibold tabular-nums ${h.d < 0 ? "text-emerald-700" : "text-red-700"}`}>{h.d > 0 ? "+" : "−"}{eur(Math.abs(h.d))}/h</span>
              </li>
            ))}
          </ul>
        </section>
      </div>

      <aside className="lg:sticky lg:top-6 lg:self-start">
        <section className="karte border-oz-100 bg-gradient-to-b from-oz-50 to-white">
          <h2 className="text-lg font-semibold">Ihr Stundenverrechnungssatz</h2>
          <div className="mt-3 text-sm text-slate-500">mindestens netto</div>
          <div className="text-4xl font-semibold tracking-tight text-oz-700">{eur(r.verrechnungssatz)}</div>
          <div className="text-xs text-slate-500">{zahl(r.zuschlagProzent)} % Zuschlag auf den Bruttolohn</div>

          <div className="mt-5 flex h-7 w-full gap-0.5 overflow-hidden rounded" role="img" aria-label="Zusammensetzung des Stundensatzes">
            {teile.map((x) => <div key={x.k} title={`${x.t}: ${eur(x.w)}`} style={{ width: `${(x.w / summe) * 100}%`, background: x.f }} className="first:rounded-l last:rounded-r" />)}
          </div>
          <ul className="mt-3 space-y-2 text-sm">
            {teile.map((x) => (
              <li key={x.k}>
                <div className="flex items-center justify-between gap-2 tabular-nums">
                  <span className="flex items-center gap-2"><span className="h-3 w-3 shrink-0 rounded-sm" style={{ background: x.f }} aria-hidden />{x.t}</span>
                  <span>{eur(x.w)} <span className="text-xs text-slate-400">{zahl((x.w / summe) * 100)} %</span></span>
                </div>
                <div className="ml-5 text-xs text-slate-500">{x.info}</div>
              </li>
            ))}
          </ul>
          <div className="mt-4 space-y-1 border-t border-oz-100 pt-3 text-sm tabular-nums">
            <div className="flex justify-between"><span className="text-slate-600">Selbstkosten je Stunde</span><b>{eur(r.selbstkosten)}</b></div>
            <div className="flex justify-between"><span className="text-slate-600">Nötiger Lohnumsatz / Jahr</span><span>{eur0(r.umsatzZiel)}</span></div>
            <div className="flex justify-between"><span className="text-slate-600">Verkaufbare Stunden gesamt</span><span>{zahl(r.stundenGesamt)} h</span></div>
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

const rundD = (n: number) => Math.round(n * 100) / 100;

function Titel({ n, t }: { n: number; t: string }) {
  return <h2 className="mb-4 flex items-center gap-2 text-lg font-semibold"><span className="flex h-7 w-7 items-center justify-center rounded-full bg-oz-600 text-sm text-white">{n}</span>{t}</h2>;
}

function Kennzahl({ t, w, fett }: { t: string; w: string; fett?: boolean }) {
  return <div><div className="text-xs text-slate-500">{t}</div><div className={`tabular-nums ${fett ? "font-semibold" : ""}`}>{w}</div></div>;
}

function Marke({ x, farbe, text, oben }: { x: string; farbe: string; text: string; oben?: boolean }) {
  return (
    <div className="absolute inset-y-[-6px] -translate-x-1/2" style={{ left: x }}>
      <div className="h-7 w-1 rounded-full ring-2 ring-white" style={{ background: farbe }} />
      <span className={`absolute left-1/2 -translate-x-1/2 whitespace-nowrap text-xs font-medium text-slate-700 ${oben ? "-top-6" : "top-8"}`}>{text}</span>
    </div>
  );
}
