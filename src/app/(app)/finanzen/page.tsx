import Link from "next/link";
import { db } from "@/lib/db";
import { requireBenutzer, NUR_ADMIN } from "@/lib/auth";
import { datum, kundenName } from "@/lib/format";
import { automatischeKosten } from "@/lib/einstellungen";
import { euro } from "@/lib/stamm";
import { rund } from "@/lib/kalkulation";
import { Kopf, Leer } from "@/components/ui";

export const dynamic = "force-dynamic";

const MONATE = ["Jan", "Feb", "Mär", "Apr", "Mai", "Jun", "Jul", "Aug", "Sep", "Okt", "Nov", "Dez"];
const FARBE_UMSATZ = "#0077d6", FARBE_AUSGABEN = "#f59e0b";

export default async function Finanzen({ searchParams }: { searchParams: Promise<{ jahr?: string }> }) {
  await requireBenutzer(NUR_ADMIN);
  const jetzt = new Date();
  const jahr = Number((await searchParams).jahr) || jetzt.getFullYear();
  const start = new Date(Date.UTC(jahr, 0, 1)), ende = new Date(Date.UTC(jahr + 1, 0, 1));
  const [rechnungen, ausgaben, offen, angebote, fix] = await Promise.all([
    db.beleg.findMany({ where: { art: { not: "ANGEBOT" }, status: { in: ["OFFEN", "BEZAHLT"] }, datum: { gte: start, lt: ende } }, include: { kunde: true } }),
    db.ausgabe.findMany({ where: { datum: { gte: start, lt: ende } } }),
    db.beleg.findMany({ where: { art: { not: "ANGEBOT" }, status: "OFFEN" }, include: { kunde: true }, orderBy: { faelligAm: "asc" } }),
    db.beleg.findMany({ where: { art: "ANGEBOT", status: { in: ["OFFEN", "ANGENOMMEN", "ABGELEHNT"] }, datum: { gte: start, lt: ende } } }),
    automatischeKosten(),
  ]);
  const umsatz = rund(rechnungen.reduce((s, r) => s + r.netto, 0));
  const eingang = rund(rechnungen.filter((r) => r.status === "BEZAHLT").reduce((s, r) => s + (r.bezahltBetrag ?? r.brutto), 0));
  const ausgabenNetto = rund(ausgaben.reduce((s, a) => s + a.netto, 0));
  const offenSumme = rund(offen.reduce((s, r) => s + r.brutto, 0));
  const ueberfaellig = offen.filter((r) => r.faelligAm && r.faelligAm < jetzt);
  const entschieden = angebote.filter((a) => a.status !== "OFFEN");
  const quote = entschieden.length ? Math.round((entschieden.filter((a) => a.status === "ANGENOMMEN").length / entschieden.length) * 100) : null;
  const angeboteOffen = angebote.filter((a) => a.status === "OFFEN");

  const monate = MONATE.map((name, i) => ({
    name,
    umsatz: rund(rechnungen.filter((r) => r.datum.getUTCMonth() === i).reduce((s, r) => s + r.netto, 0)),
    ausgaben: rund(ausgaben.filter((a) => a.datum.getUTCMonth() === i).reduce((s, a) => s + a.netto, 0)),
  }));
  const max = Math.max(1, ...monate.flatMap((m) => [m.umsatz, m.ausgaben]));
  const skala = (() => { const roh = max / 4; const p = 10 ** Math.floor(Math.log10(roh)); const schritt = [1, 2, 2.5, 5, 10].map((f) => f * p).find((s) => s >= roh)!; return [0, 1, 2, 3, 4].map((i) => i * schritt); })();
  const oben = skala[4];
  const kunden = Object.values(rechnungen.reduce<Record<string, { name: string; id: string; n: number }>>((acc, r) => { acc[r.kundeId] ??= { name: kundenName(r.kunde), id: r.kundeId, n: 0 }; acc[r.kundeId].n += r.netto; return acc; }, {})).sort((a, b) => b.n - a.n).slice(0, 5);

  return (
    <>
      <Kopf titel={`Finanzen ${jahr}`} unter="Alle Beträge netto, sofern nicht anders angegeben. Grundlage: festgeschriebene Rechnungen und erfasste Ausgaben.">
        <Link href={`/finanzen?jahr=${jahr - 1}`} className="btn-zweit">‹ {jahr - 1}</Link>
        {jahr < jetzt.getFullYear() && <Link href={`/finanzen?jahr=${jahr + 1}`} className="btn-zweit">{jahr + 1} ›</Link>}
        <Link href="/finanzen/ausgaben" className="btn-primaer">Ausgaben erfassen</Link>
      </Kopf>

      <div className="mb-6 grid grid-cols-2 gap-3 lg:grid-cols-5">
        <Kz t="Umsatz" w={euro(umsatz)} u={`${rechnungen.length} Rechnungen`} />
        <Kz t="Zahlungseingang (brutto)" w={euro(eingang)} />
        <Kz t="Ausgaben" w={euro(ausgabenNetto)} u={`${ausgaben.length} Belege erfasst`} />
        <Kz t="Rohergebnis" w={euro(umsatz - ausgabenNetto)} farbe={umsatz - ausgabenNetto >= 0 ? "text-emerald-700" : "text-red-700"} u="Umsatz − erfasste Ausgaben" />
        <Kz t="Offene Forderungen (brutto)" w={euro(offenSumme)} farbe={ueberfaellig.length ? "text-red-700" : ""} u={ueberfaellig.length ? `${ueberfaellig.length} überfällig` : `${offen.length} offen`} />
      </div>

      <div className="grid gap-6 lg:grid-cols-3">
        <section className="karte lg:col-span-2">
          <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
            <h2 className="text-lg font-semibold">Umsatz und Ausgaben je Monat</h2>
            <div className="flex gap-4 text-sm text-slate-600">
              <span className="flex items-center gap-1.5"><span className="h-3 w-3 rounded-sm" style={{ background: FARBE_UMSATZ }} />Umsatz</span>
              <span className="flex items-center gap-1.5"><span className="h-3 w-3 rounded-sm" style={{ background: FARBE_AUSGABEN }} />Ausgaben</span>
            </div>
          </div>
          <div className="relative mt-6 h-56 pl-14">
            {skala.map((v) => (
              <div key={v} className="absolute left-0 right-0 flex items-center" style={{ bottom: `${(v / oben) * 100}%` }}>
                <span className="w-12 -translate-y-1/2 pr-2 text-right text-[11px] tabular-nums text-slate-500">{v >= 1000 ? `${(v / 1000).toLocaleString("de-DE")}k` : v}</span>
                <span className={`h-px flex-1 ${v === 0 ? "bg-slate-300" : "bg-slate-100"}`} />
              </div>
            ))}
            <div className="relative flex h-full items-end gap-1">
              {monate.map((m) => (
                <div key={m.name} className="group relative flex h-full flex-1 items-end justify-center gap-[2px]" title={`${m.name} ${jahr}: Umsatz ${euro(m.umsatz)} · Ausgaben ${euro(m.ausgaben)}`}>
                  <div className="w-[38%] max-w-5 rounded-t" style={{ height: `${(m.umsatz / oben) * 100}%`, background: FARBE_UMSATZ, minHeight: m.umsatz ? 2 : 0 }} />
                  <div className="w-[38%] max-w-5 rounded-t" style={{ height: `${(m.ausgaben / oben) * 100}%`, background: FARBE_AUSGABEN, minHeight: m.ausgaben ? 2 : 0 }} />
                  <div className="pointer-events-none absolute bottom-full z-10 mb-1 hidden whitespace-nowrap rounded-lg bg-slate-900 px-2.5 py-1.5 text-xs text-slate-50 shadow group-hover:block">
                    <b>{m.name}</b><br />Umsatz {euro(m.umsatz)}<br />Ausgaben {euro(m.ausgaben)}
                  </div>
                </div>
              ))}
            </div>
          </div>
          <div className="flex gap-1 pl-14 pt-1">{monate.map((m) => <span key={m.name} className="flex-1 text-center text-[11px] text-slate-500">{m.name}</span>)}</div>
          <details className="mt-3">
            <summary className="cursor-pointer text-sm text-oz-600">Als Tabelle anzeigen</summary>
            <div className="mt-2 overflow-x-auto"><table className="tabelle"><thead><tr><th>Monat</th><th className="text-right">Umsatz</th><th className="text-right">Ausgaben</th><th className="text-right">Differenz</th></tr></thead>
              <tbody>{monate.map((m) => <tr key={m.name}><td>{m.name}</td><td className="text-right tabular-nums">{euro(m.umsatz)}</td><td className="text-right tabular-nums">{euro(m.ausgaben)}</td><td className="text-right tabular-nums">{euro(m.umsatz - m.ausgaben)}</td></tr>)}</tbody>
            </table></div>
          </details>
        </section>

        <div className="space-y-6">
          <section className="karte">
            <h2 className="mb-3 font-semibold">Angebote {jahr}</h2>
            <div className="text-3xl font-semibold">{quote !== null ? `${quote} %` : "–"}</div>
            <div className="text-sm text-slate-500">Auftragsquote ({entschieden.length} entschieden)</div>
            <div className="mt-3 text-sm">{angeboteOffen.length} offen über {euro(angeboteOffen.reduce((s, a) => s + a.netto, 0))}</div>
          </section>
          <section className="karte">
            <h2 className="mb-2 font-semibold">Feste Kosten (aus Stammdaten)</h2>
            <div className="flex justify-between text-sm"><span>Fahrzeuge (Raten)</span><span className="tabular-nums">{euro(fix.fahrzeuge / 12)} / Monat</span></div>
            <div className="flex justify-between text-sm"><span>Versicherungen</span><span className="tabular-nums">{euro(fix.versicherungen / 12)} / Monat</span></div>
          </section>
          <section className="karte">
            <h2 className="mb-2 font-semibold">Top-Kunden {jahr}</h2>
            {kunden.length === 0 ? <p className="text-sm text-slate-500">–</p> : <ul className="space-y-1 text-sm">{kunden.map((k) => <li key={k.id} className="flex justify-between gap-2"><Link href={`/kunden/${k.id}`} className="truncate hover:underline">{k.name}</Link><span className="tabular-nums">{euro(k.n)}</span></li>)}</ul>}
          </section>
        </div>

        <section className="karte lg:col-span-3">
          <h2 className="mb-3 text-lg font-semibold">Offene Posten</h2>
          {offen.length === 0 ? <Leer>Alle Rechnungen bezahlt.</Leer> : (
            <div className="overflow-x-auto">
            <table className="tabelle">
              <thead><tr><th>Rechnung</th><th>Kunde</th><th>Fällig</th><th className="text-right">Betrag</th><th></th></tr></thead>
              <tbody>
                {offen.map((r) => {
                  const tage = r.faelligAm ? Math.floor((jetzt.getTime() - r.faelligAm.getTime()) / 86400_000) : 0;
                  return (
                    <tr key={r.id}>
                      <td><Link href={`/belege/${r.id}`} className="font-medium text-oz-700 hover:underline">{r.nummer}</Link></td>
                      <td>{kundenName(r.kunde)}</td>
                      <td>{datum(r.faelligAm)}{tage > 0 && <span className="ml-2 rounded-full bg-red-100 px-2 text-xs text-red-800">{tage} Tage überfällig</span>}</td>
                      <td className="text-right tabular-nums">{euro(r.brutto)}</td>
                      <td className="text-right">{r.mahnstufe > 0 ? <span className="text-xs text-red-700">{r.mahnstufe}. Mahnstufe</span> : null}</td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
            </div>
          )}
        </section>
      </div>
    </>
  );
}

function Kz({ t, w, u, farbe = "" }: { t: string; w: string; u?: string; farbe?: string }) {
  return <div className="karte"><div className="text-sm text-slate-500">{t}</div><div className={`mt-1 text-2xl font-semibold tabular-nums ${farbe}`}>{w}</div>{u && <div className="text-xs text-slate-500">{u}</div>}</div>;
}
