// Sicherheit › Sicherheitslage: echte Prüfungen mit Status, Zeitpunkt, Nachweis, Risiko und Empfehlung. Nur für den Chef.
// Grün nur, was tatsächlich geprüft wurde und bestanden hat. Keine Prozentwerte, keine Punktzahlen.
import { headers } from "next/headers";
import { requireBenutzer, NUR_ADMIN } from "@/lib/auth";
import { ipAusKopf } from "@/lib/bremse";
import { sicherheitslage } from "@/lib/sicherheitslage";
import { freigabe, STATUS_TEXT, type Pruefung, type Schwere, type Status } from "@/lib/sicherheitslage-regeln";
import { ketteJetztPruefen } from "@/lib/aktionen/sicherheitslage";
import { Formular, Absenden } from "@/components/formular";
import { Abschnitt, Chip, Kopf, type Ton } from "@/components/ui";

export const dynamic = "force-dynamic";

const STATUS_TON: Record<Status, Ton> = { VERIFIED: "ok", FAILED: "gefahr", "NOT VERIFIED": "warnung", "NOT IMPLEMENTED": "warnung", "NOT APPLICABLE": "neutral" };
const RISIKO_TEXT: Record<Schwere, string> = { CRITICAL: "kritisch", HIGH: "hoch", MEDIUM: "mittel", LOW: "niedrig", INFORMATIONAL: "Hinweis" };
const zeit = (iso: string | null) => iso
  ? new Date(iso).toLocaleString("de-DE", { timeZone: "Europe/Berlin", day: "2-digit", month: "2-digit", year: "numeric", hour: "2-digit", minute: "2-digit" })
  : "–";

function Zeile({ x }: { x: Pruefung }) {
  return (
    <li className="border-t border-slate-200 py-4 first:border-t-0">
      <div className="flex flex-wrap items-center gap-2">
        <Chip ton={STATUS_TON[x.status]}>{x.status}</Chip>
        <span className="font-semibold">{x.titel}</span>
      </div>
      <div className="mt-1 text-sm text-slate-600">
        {STATUS_TEXT[x.status]} · Risiko {RISIKO_TEXT[x.risiko]} ({x.risiko}) · {x.bereich} · Quelle: {x.quelle} · geprüft: {zeit(x.zeitpunkt)}
      </div>
      <p className="mt-2 text-sm">{x.nachweis}</p>
      {x.status !== "VERIFIED" && x.status !== "NOT APPLICABLE" && <p className="mt-1 text-sm"><span className="font-semibold">Empfehlung:</span> {x.empfehlung}</p>}
    </li>
  );
}

export default async function Sicherheitslage() {
  await requireBenutzer(NUR_ADMIN);
  const roh = ipAusKopf((await headers()).get("x-forwarded-for"));
  const lage = await sicherheitslage({ ip: roh === "unbekannt" ? null : roh });
  const { blockiert, gruende } = freigabe(lage.pruefungen);
  const offen = lage.pruefungen.filter((x) => x.status !== "VERIFIED" && x.status !== "NOT APPLICABLE");
  const ok = lage.pruefungen.filter((x) => x.status === "VERIFIED" || x.status === "NOT APPLICABLE");
  const anzahl = (s: Status) => lage.pruefungen.filter((x) => x.status === s).length;

  return (
    <div className="max-w-4xl space-y-6">
      <Kopf titel="Sicherheitslage" unter="Was tatsächlich geprüft wurde, wann, mit welchem Ergebnis. Grün ist nur, was geprüft wurde und bestanden hat. Nicht Geprüftes steht ausdrücklich als „nicht geprüft“ da.">
        <Formular action={ketteJetztPruefen} className="flex flex-col items-end gap-2">
          <Absenden className="btn-zweit">Protokoll-Kette jetzt prüfen</Absenden>
        </Formular>
      </Kopf>

      {blockiert ? (
        <div role="alert" className="hinweis-gefahr">
          <div className="font-semibold">Produktionsfreigabe: BLOCKIERT</div>
          <p className="mt-1 text-sm">{gruende.length} Punkt(e) mit hohem Risiko sind nicht nachweislich in Ordnung, oder der Wiederherstellungstest fehlt. Das CRM läuft trotzdem normal weiter; diese Punkte sollten vor dem Echtbetrieb erledigt sein.</p>
          <ul className="mt-2 list-disc pl-5 text-sm">{gruende.map((g) => <li key={g.id}>{g.titel} ({g.status})</li>)}</ul>
        </div>
      ) : (
        <div role="status" className="hinweis-ok">
          <div className="font-semibold">Keine offenen Punkte mit hohem Risiko</div>
          <p className="mt-1 text-sm">Alle Punkte mit hohem Risiko sind geprüft und in Ordnung, und der letzte Wiederherstellungstest war erfolgreich. Offene Punkte mit mittlerem oder niedrigem Risiko stehen unten.</p>
        </div>
      )}

      <p className="text-sm text-slate-600">
        {lage.pruefungen.length} Prüfungen: {anzahl("VERIFIED")} geprüft und in Ordnung, {anzahl("FAILED")} geprüft und nicht in Ordnung, {anzahl("NOT VERIFIED")} nicht geprüft, {anzahl("NOT IMPLEMENTED")} nicht umgesetzt.
      </p>

      <Abschnitt titel={`Offen (${offen.length})`}>
        {offen.length === 0 ? <p className="text-sm text-slate-600">Nichts offen.</p> : <ul>{offen.map((x) => <Zeile key={x.id} x={x} />)}</ul>}
      </Abschnitt>

      <Abschnitt titel="Sicherheitsereignisse, letzte 7 Tage">
        <p className="mb-3 text-sm text-slate-600">
          Aus dem Änderungsprotokoll (Art „Sicherheit“). Anschlüsse werden nur als Fingerabdruck gezählt, nicht als IP-Adresse. Derzeit gesperrte Konten: {lage.gesperrt}.
          Nicht hier erfasst: Anmeldeversuche mit unbekannter E-Mail und Treffer der Anfrage-Bremse am Eingang (stehen nur im Server-Log).
        </p>
        {lage.ereignisse.length === 0 ? <p className="text-sm text-slate-600">Keine Sicherheitsereignisse in den letzten 7 Tagen.</p> : (
          <div className="overflow-x-auto">
            <table className="tabelle">
              <thead><tr><th>Ereignis</th><th className="text-right">24 Std.</th><th className="text-right">7 Tage</th><th className="text-right">Anschlüsse</th><th className="text-right">Konten</th><th>zuletzt</th></tr></thead>
              <tbody>
                {lage.ereignisse.map((e) => (
                  <tr key={e.aktion}>
                    <td>{e.aktion}</td>
                    <td className="text-right tabular-nums">{e.tag}</td>
                    <td className="text-right tabular-nums">{e.woche}</td>
                    <td className="text-right tabular-nums">{e.anschluesse}</td>
                    <td className="text-right tabular-nums">{e.konten}</td>
                    <td className="whitespace-nowrap tabular-nums text-slate-600">{zeit(e.zuletzt.toISOString())}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
        {lage.haeufungen.length > 0 && (
          <div className="mt-4">
            <div className="text-sm font-semibold">Fehlversuche je Anschluss, letzte 24 Stunden</div>
            <ul className="mt-1 space-y-1 text-sm">
              {lage.haeufungen.map((h) => (
                <li key={h.ipHash ?? "ohne"}>
                  Anschluss {h.ipHash ? h.ipHash.slice(0, 8) : "ohne Kennung"}: {h.anzahl} Fehlversuch(e) auf {h.konten} Konto/Konten
                  {h.automatisiert ? <> · <Chip ton="warnung">wahrscheinlich automatisiert</Chip></> : " · wahrscheinlich Vertipper"}
                </li>
              ))}
            </ul>
          </div>
        )}
      </Abschnitt>

      <Abschnitt titel={`In Ordnung (${ok.length})`}>
        {ok.length === 0 ? <p className="text-sm text-slate-600">Noch nichts nachweislich geprüft.</p> : <ul>{ok.map((x) => <Zeile key={x.id} x={x} />)}</ul>}
      </Abschnitt>

      <Abschnitt titel="Bedeutung der Stati">
        <ul className="space-y-1 text-sm">
          {(Object.keys(STATUS_TEXT) as Status[]).map((s) => <li key={s}><Chip ton={STATUS_TON[s]}>{s}</Chip> {STATUS_TEXT[s]}</li>)}
        </ul>
        <p className="mt-3 text-sm text-slate-600">Backup, Wiederherstellung und Server werden von Skripten auf dem Server geprüft (nachts bzw. monatlich); das CRM liest nur deren Ergebnis. Fehlt ein Ergebnis, steht „nicht geprüft“ da, nicht „in Ordnung“.</p>
      </Abschnitt>
    </div>
  );
}
