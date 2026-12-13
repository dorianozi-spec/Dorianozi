"use client";
import { useMemo, useState, useTransition } from "react";
import { kiPositionen } from "@/lib/aktionen/ki";
import { belegSummen, auswertung, positionGesamt, katalogVk, type Position, type KatalogPreis } from "@/lib/kalkulation";
import { Formular, Absenden, type FormZustand } from "./formular";

const eur = (n: number) => n.toLocaleString("de-DE", { style: "currency", currency: "EUR" });
const zahlText = (n: number | null | undefined) => (n === null || n === undefined ? "" : String(n).replace(".", ","));
const zahl = (s: string) => { const n = Number(s.replace(/\./g, "").replace(",", ".")); return Number.isFinite(n) ? n : 0; };

type Zeile = Position & { _k: number; _offen?: boolean };
type Kopf = { betreff: string; datum: string; leistungVon: string; leistungBis: string; gueltigBis: string; einleitung: string; schluss: string; mwstSatz: number; rabattProzent: number };

const ART_ICON: Record<Position["art"], string> = { MATERIAL: "Mat", LOHN: "Lohn", PAUSCHAL: "Psch", TEXT: "Text" };
const ART_NAME: Record<Position["art"], string> = { MATERIAL: "Material", LOHN: "Arbeit", PAUSCHAL: "Pauschale", TEXT: "Text" };

export function BelegEditor({ art, kopf, positionen, katalog, satz, selbstkosten, aufschlag, abzugNetto, action, ki = false, intern = true }: {
  art: string;
  kopf: Kopf;
  positionen: Position[];
  katalog: KatalogPreis[];
  satz: number;
  selbstkosten: number;
  aufschlag: number;
  abzugNetto: number;
  action: (p: FormZustand, fd: FormData) => Promise<FormZustand>;
  ki?: boolean;
  /** Einkaufspreise, Margen und interne Kalkulation zeigen (nur mit Recht; ohne Recht schickt der Server sie gar nicht) */
  intern?: boolean;
}) {
  const [kiText, setKiText] = useState("");
  const [kiInfo, setKiInfo] = useState<{ hinweis?: string; fehler?: string } | null>(null);
  const [kiLaeuft, starteKi] = useTransition();
  const kiFragen = () => starteKi(async () => {
    setKiInfo(null);
    const r = await kiPositionen(kiText);
    if (r.positionen) setZeilen((z) => { let k = Math.max(0, ...z.map((x) => x._k)); return [...z, ...r.positionen!.map((p) => ({ ...p, _k: ++k }))]; });
    setKiInfo({ hinweis: r.hinweis, fehler: r.fehler });
  });
  let schluessel = 0;
  const [zeilen, setZeilen] = useState<Zeile[]>(() => positionen.map((p) => ({ ...p, _k: schluessel++ })));
  const [mwst, setMwst] = useState(kopf.mwstSatz);
  const [rabatt, setRabatt] = useState(kopf.rabattProzent);
  const [suche, setSuche] = useState("");
  const [offen, setOffen] = useState(false);
  const naechster = () => Math.max(0, ...zeilen.map((z) => z._k)) + 1;

  const s = belegSummen(zeilen, mwst, rabatt, abzugNetto);
  const a = auswertung(zeilen, rabatt, selbstkosten);
  const treffer = useMemo(() => {
    const q = suche.trim().toLowerCase();
    return (q ? katalog.filter((k) => `${k.bezeichnung} ${k.kategorie}`.toLowerCase().includes(q)) : katalog).slice(0, 40);
  }, [suche, katalog]);

  const neu = (p: Position) => setZeilen((z) => [...z, { ...p, _k: naechster() }]);
  const aendern = (k: number, teil: Partial<Position>) => setZeilen((z) => z.map((x) => (x._k === k ? { ...x, ...teil } : x)));
  const schieben = (i: number, d: number) => setZeilen((z) => { const n = [...z]; const j = i + d; if (j < 0 || j >= n.length) return z; [n[i], n[j]] = [n[j], n[i]]; return n; });

  const ausKatalog = (k: KatalogPreis) => {
    neu({ art: "MATERIAL", bezeichnung: k.bezeichnung, menge: 1, einheit: k.einheit, ekPreis: k.ekPreis, einzelpreis: katalogVk(k, aufschlag), materialId: k.id });
    setSuche(""); setOffen(false);
  };

  const json = JSON.stringify(zeilen.map(({ _k, _offen, ...p }) => p));
  let posNr = 0;

  return (
    <Formular action={action} className="space-y-6">
      <input type="hidden" name="positionen" value={json} />
      <input type="hidden" name="mwstSatz" value={mwst} />
      <input type="hidden" name="rabattProzent" value={rabatt} />
      <div className="min-w-0 space-y-6">
        <section className="karte">
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4 [&>*]:min-w-0">
            <label className="sm:col-span-2 lg:col-span-4"><span className="label">Betreff</span><input name="betreff" defaultValue={kopf.betreff} className="feld text-lg font-medium" /></label>
            {art === "ANGEBOT" ? (
              <label><span className="label">Gültig bis</span><input type="date" name="gueltigBis" defaultValue={kopf.gueltigBis} className="feld" /></label>
            ) : (
              <>
                <label><span className="label">Leistung vom</span><input type="date" name="leistungVon" defaultValue={kopf.leistungVon} className="feld" /></label>
                <label><span className="label">bis (optional)</span><input type="date" name="leistungBis" defaultValue={kopf.leistungBis} className="feld" /></label>
              </>
            )}
            <label><span className="label">MwSt.</span>
              <select value={mwst} onChange={(e) => setMwst(Number(e.target.value))} className="feld">
                <option value={19}>19 %</option><option value={7}>7 %</option><option value={0}>0 % (§ 13b / steuerfrei)</option>
              </select>
            </label>
            <label><span className="label">Rabatt %</span><input inputMode="decimal" defaultValue={zahlText(rabatt)} onChange={(e) => setRabatt(Math.min(100, Math.max(0, zahl(e.target.value))))} className="feld text-right" /></label>
            <label className="sm:col-span-2 lg:col-span-4"><span className="label">Einleitung</span><textarea name="einleitung" rows={2} defaultValue={kopf.einleitung} className="feld" /></label>
          </div>
        </section>

        {ki && (
          <section className="karte border-violet-200 bg-gradient-to-br from-violet-50 to-white">
            <h2 className="font-semibold">Positionen von der KI vorschlagen lassen</h2>
            <p className="mb-3 text-sm text-slate-500">Beschreiben Sie in eigenen Worten (oder diktieren Sie am Handy), was gemacht werden soll. Die KI nutzt Ihren Materialkatalog und Ihren Stundensatz. Sie prüfen und ändern danach alles.</p>
            <textarea value={kiText} onChange={(e) => setKiText(e.target.value)} rows={3} placeholder="z. B. Split-Klimaanlage 3,5 kW fürs Schlafzimmer im 1. OG, Außengerät auf Wandkonsole, 6 m Leitung, Kondensatpumpe, Wanddurchbruch" className="feld" />
            <div className="mt-2 flex flex-wrap items-center gap-3">
              <button type="button" onClick={kiFragen} disabled={kiLaeuft || kiText.trim().length < 10} className="btn-primaer bg-violet-600 hover:bg-violet-500 disabled:opacity-50">{kiLaeuft ? "KI denkt nach …" : "Vorschlag einfügen"}</button>
              {kiInfo?.fehler && <span className="text-sm text-red-700">{kiInfo.fehler}</span>}
              {kiInfo?.hinweis && <span className="text-sm text-violet-800">{kiInfo.hinweis}</span>}
            </div>
          </section>
        )}

        <section className="karte p-0">
          <div className="hidden grid-cols-[28px_1fr_80px_70px_96px_96px_104px_64px] gap-2 border-b border-slate-200 px-4 py-2 text-xs font-medium uppercase tracking-wide text-slate-500 lg:grid">
            <span>Pos</span><span>Bezeichnung</span><span className="text-right">Menge</span><span>Einheit</span><span className="text-right">{intern ? "EK intern" : ""}</span><span className="text-right">EP netto</span><span className="text-right">Gesamt</span><span />
          </div>
          {zeilen.length === 0 && <div className="p-6 text-center text-slate-500">Noch keine Positionen – unten Material, Arbeitszeit oder Pauschale hinzufügen.</div>}
          {zeilen.map((z, i) => {
            const nr = z.art === "TEXT" ? "" : String(++posNr);
            const marge = intern && z.ekPreis && z.einzelpreis ? Math.round(((z.einzelpreis - z.ekPreis) / z.einzelpreis) * 100) : null;
            return (
              <div key={z._k} className={`border-b border-slate-100 px-4 py-3 ${z.alternativ ? "bg-amber-50/50" : ""}`}>
                <div className="grid grid-cols-[28px_1fr] gap-2 lg:grid-cols-[28px_1fr_80px_70px_96px_96px_104px_64px] lg:items-start">
                  <span className="pt-2.5 text-sm text-slate-500" title={ART_NAME[z.art]}>{nr || "–"}</span>
                  <div className="min-w-0">
                    <div className="flex gap-2">
                      <span className="mt-2.5 h-fit shrink-0 rounded bg-slate-100 px-1.5 text-[11px] font-semibold uppercase text-slate-600" title={ART_NAME[z.art]}>{ART_ICON[z.art]}</span>
                      <input value={z.bezeichnung} onChange={(e) => aendern(z._k, { bezeichnung: e.target.value })} placeholder={z.art === "TEXT" ? "Überschrift / Hinweistext" : "Bezeichnung"} className={`feld ${z.art === "TEXT" ? "font-semibold" : ""}`} />
                    </div>
                    {(z._offen || z.beschreibung) ? (
                      <textarea value={z.beschreibung ?? ""} onChange={(e) => aendern(z._k, { beschreibung: e.target.value })} rows={2} placeholder="Langtext (erscheint klein unter der Position)" className="feld mt-2 text-sm" />
                    ) : (
                      <button type="button" onClick={() => setZeilen((x) => x.map((y) => (y._k === z._k ? { ...y, _offen: true } : y)))} className="mt-1 text-xs text-oz-600 hover:underline">+ Langtext</button>
                    )}
                    {z.art !== "TEXT" && (
                      <label className="ml-3 mt-1 inline-flex items-center gap-1 text-xs text-slate-500"><input type="checkbox" checked={!!z.alternativ} onChange={(e) => aendern(z._k, { alternativ: e.target.checked })} /> Alternativ-/Bedarfsposition</label>
                    )}
                  </div>
                  {z.art !== "TEXT" ? (
                    <div className="col-span-2 grid grid-cols-[1fr_1fr_1fr_1fr] gap-2 lg:col-span-5 lg:grid-cols-[80px_70px_96px_96px_104px]">
                      <label><span className="label lg:hidden">Menge</span><input inputMode="decimal" defaultValue={zahlText(z.menge)} onChange={(e) => aendern(z._k, { menge: zahl(e.target.value) })} className="feld px-2 text-right tabular-nums" /></label>
                      <label><span className="label lg:hidden">Einheit</span><input value={z.einheit} onChange={(e) => aendern(z._k, { einheit: e.target.value })} className="feld px-2" /></label>
                      {intern ? <label title="Einkaufspreis – nur intern für die Kalkulation"><span className="label lg:hidden">EK</span><input inputMode="decimal" defaultValue={zahlText(z.ekPreis)} onChange={(e) => aendern(z._k, { ekPreis: e.target.value.trim() ? zahl(e.target.value) : null })} placeholder="–" className="feld bg-slate-50 px-2 text-right text-sm tabular-nums text-slate-600" /></label> : <span aria-hidden="true" />}
                      <label><span className="label lg:hidden">EP</span><input inputMode="decimal" defaultValue={zahlText(z.einzelpreis)} onChange={(e) => aendern(z._k, { einzelpreis: zahl(e.target.value) })} className="feld px-2 text-right tabular-nums" /></label>
                      <div className="col-span-4 flex items-center justify-between lg:col-span-1 lg:block lg:pt-2.5 lg:text-right">
                        <span className="text-xs text-slate-500 lg:hidden">{marge !== null ? `Marge ${marge} %` : ""}</span>
                        <span className={`font-medium tabular-nums ${z.alternativ ? "text-slate-500 line-through" : ""}`}>{eur(positionGesamt(z))}</span>
                        {marge !== null && <div className="hidden text-xs text-slate-500 lg:block">Marge {marge} %</div>}
                      </div>
                    </div>
                  ) : <div className="hidden lg:col-span-5 lg:block" />}
                  <div className="col-span-2 flex justify-end gap-1 lg:col-span-1 lg:pt-1.5">
                    <button type="button" onClick={() => schieben(i, -1)} className="h-8 w-7 rounded text-slate-500 hover:bg-slate-100" aria-label="nach oben">↑</button>
                    <button type="button" onClick={() => schieben(i, 1)} className="h-8 w-7 rounded text-slate-500 hover:bg-slate-100" aria-label="nach unten">↓</button>
                    <button type="button" onClick={() => setZeilen((x) => x.filter((y) => y._k !== z._k))} className="h-8 w-7 rounded text-slate-500 hover:bg-red-50 hover:text-red-600" aria-label="löschen">✕</button>
                  </div>
                </div>
              </div>
            );
          })}
          <div className="flex flex-wrap items-start gap-2 p-4">
            <div className="relative min-w-0 flex-1 basis-64">
              <input value={suche} onChange={(e) => { setSuche(e.target.value); setOffen(true); }} onFocus={() => setOffen(true)} onBlur={() => setTimeout(() => setOffen(false), 200)}
                placeholder="Material aus Katalog suchen …" className="feld" />
              {offen && (
                <div className="absolute z-20 mt-1 max-h-72 w-full overflow-y-auto rounded-lg border border-slate-200 bg-flaeche shadow-lg">
                  {treffer.map((k) => (
                    <button key={k.id} type="button" onMouseDown={(e) => e.preventDefault()} onClick={() => ausKatalog(k)} className="flex w-full items-center justify-between gap-2 px-3 py-2 text-left hover:bg-oz-50">
                      <span className="min-w-0 truncate">{k.bezeichnung}<span className="ml-2 text-xs text-slate-500">{k.kategorie}</span></span>
                      <span className="whitespace-nowrap text-sm tabular-nums text-slate-500">{katalogVk(k, aufschlag) ? `${eur(katalogVk(k, aufschlag))} / ${k.einheit}` : k.einheit}</span>
                    </button>
                  ))}
                  {suche.trim() && (
                    <button type="button" onMouseDown={(e) => e.preventDefault()} onClick={() => { neu({ art: "MATERIAL", bezeichnung: suche.trim(), menge: 1, einheit: "Stk.", einzelpreis: 0 }); setSuche(""); setOffen(false); }} className="w-full border-t border-slate-100 px-3 py-2 text-left text-oz-700 hover:bg-oz-50">
                      + „{suche.trim()}“ als freie Position
                    </button>
                  )}
                </div>
              )}
            </div>
            <button type="button" onClick={() => neu({ art: "LOHN", bezeichnung: "Arbeitszeit Monteur", menge: 1, einheit: "Std.", einzelpreis: satz })} className="btn-zweit">+ Arbeitszeit</button>
            <button type="button" onClick={() => neu({ art: "PAUSCHAL", bezeichnung: "Anfahrtspauschale", menge: 1, einheit: "psch.", einzelpreis: 0 })} className="btn-zweit">+ Pauschale</button>
            <button type="button" onClick={() => neu({ art: "TEXT", bezeichnung: "", menge: 0, einheit: "", einzelpreis: 0 })} className="btn-zweit">+ Text</button>
          </div>
        </section>

        <section className="karte">
          <label><span className="label">Schlusstext</span><textarea name="schluss" rows={2} defaultValue={kopf.schluss} className="feld" /></label>
        </section>
      </div>

      <div className="grid gap-6 lg:grid-cols-2">
        <section className="karte">
          <h2 className="mb-3 font-semibold">Summe</h2>
          <div className="space-y-1.5 text-sm tabular-nums">
            {rabatt > 0 && <><Z t="Zwischensumme" w={eur(s.zwischen)} /><Z t={`− Rabatt ${rabatt} %`} w={eur(-s.rabatt)} /></>}
            {abzugNetto > 0 && <><Z t="Gesamtleistung netto" w={eur(s.gesamtNetto)} /><Z t="− bereits berechnete Abschläge" w={eur(-abzugNetto)} /></>}
            <Z t="Netto" w={eur(s.netto)} />
            <Z t={`MwSt. ${mwst} %`} w={eur(s.mwst)} />
            <div className="flex justify-between border-t border-slate-200 pt-2 text-lg font-semibold"><span>Gesamt</span><span>{eur(s.brutto)}</span></div>
            {s.lohnBrutto > 0 && <div className="pt-1 text-xs text-slate-500">davon Arbeitskosten {eur(s.lohnBrutto)} (§ 35a EStG, für Privatkunden)</div>}
          </div>
        </section>
        {intern && <section className="karte bg-slate-50">
          <h2 className="mb-1 font-semibold">Kalkulation <span className="text-xs font-normal text-slate-500">(nur intern)</span></h2>
          <div className="space-y-1.5 text-sm tabular-nums">
            <Z t="Material EK" w={eur(a.materialEk)} />
            <Z t={`Material VK${a.materialAufschlag !== null ? ` (+${a.materialAufschlag.toLocaleString("de-DE")} %)` : ""}`} w={eur(a.materialVk)} />
            <Z t={`Arbeit ${a.stunden.toLocaleString("de-DE")} Std.`} w={eur(a.lohnVk)} />
            <Z t="Lohn-Selbstkosten" w={eur(a.lohnKosten)} />
            <div className={`flex justify-between border-t border-slate-200 pt-2 font-semibold ${a.deckungsbeitrag < 0 ? "text-red-700" : "text-emerald-700"}`}>
              <span>Deckungsbeitrag</span><span>{eur(a.deckungsbeitrag)}</span>
            </div>
            <div className="h-2 overflow-hidden rounded-full bg-slate-200"><div className={`h-full ${a.marge < 10 ? "bg-red-500" : a.marge < 25 ? "bg-amber-500" : "bg-emerald-500"}`} style={{ width: `${Math.max(0, Math.min(100, a.marge))}%` }} /></div>
            <div className="text-xs text-slate-500">Marge {a.marge.toLocaleString("de-DE")} % · Stundensatz {eur(satz)}, Selbstkosten {eur(selbstkosten)}/Std.</div>
            {zeilen.some((z) => z.art === "MATERIAL" && !z.ekPreis) && <div className="text-xs text-amber-700">Tipp: Für Positionen ohne EK ist die Marge zu hoch dargestellt.</div>}
          </div>
        </section>}
      </div>
      <div className="sticky bottom-20 z-[5] flex flex-wrap items-center justify-between gap-3 rounded-xl bg-flaeche/95 p-3 shadow-lg ring-1 ring-slate-200 backdrop-blur md:bottom-4">
        <div className="flex flex-wrap items-baseline gap-x-5 gap-y-1 tabular-nums">
          <span className="text-sm text-slate-500">Netto <b className="text-slate-900">{eur(s.netto)}</b></span>
          <span className="text-lg font-semibold">Gesamt {eur(s.brutto)}</span>
          {intern && <span className={`text-sm font-medium ${a.marge < 10 ? "text-red-700" : a.marge < 25 ? "text-amber-700" : "text-emerald-700"}`}>Marge {a.marge.toLocaleString("de-DE")} %</span>}
        </div>
        <Absenden className="btn-primaer px-8">Speichern</Absenden>
      </div>
    </Formular>
  );
}

function Z({ t, w }: { t: string; w: string }) {
  return <div className="flex justify-between gap-3"><span className="text-slate-600">{t}</span><span>{w}</span></div>;
}
