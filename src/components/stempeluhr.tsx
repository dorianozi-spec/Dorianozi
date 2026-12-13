// Stempeluhr für Monteure: ein Blick, ein Fingertipp. Arbeit/Fahrt beginnen, Pause, weiter, Feierabend.
import Link from "next/link";
import { stempelStart, stempelWechsel, stempelPause, stempelWeiter, stempelEnde } from "@/lib/aktionen/stempel";
import type { StempelStand } from "@/lib/stempel";
import { berlinZeit } from "@/lib/team";
import { minutenText } from "@/lib/zeit";
import { Laufzeit } from "./laufzeit";
import { StempelKnopf } from "./stempel-knopf";
import { Zeichen } from "./symbole";

const ART_TEXT: Record<string, string> = { ARBEIT: "Arbeit", FAHRT: "Fahrt", BUERO: "Büro/Lager" };
const GROSS = "inline-flex min-h-14 w-full items-center justify-center gap-2 rounded-xl px-4 text-[17px] font-semibold shadow-sm";
const HAUPT = `${GROSS} bg-gruen text-white hover:bg-gruen-tief`;
const NEBEN = `${GROSS} border border-slate-300 bg-flaeche text-slate-900 hover:bg-slate-50`;
const AUF_GRUEN = `${GROSS} bg-white text-gruen-tief hover:bg-white/90`;
const AUF_GRUEN_RAND = `${GROSS} border border-white/70 text-white hover:bg-white/10`;

type Auswahl = { id: string; text: string };

/**
 * stand = null → Login ist keinem Mitarbeiter zugeordnet.
 * einsatz = Seite eines Einsatzes: Start bucht direkt auf diesen Auftrag.
 * auswahl = heutige Einsätze zum Auswählen (Startseite).
 */
export function Stempeluhr({ stand, einsatz, auswahl = [], vorschlag, mitLink = true }: { stand: StempelStand | null; einsatz?: Auswahl; auswahl?: Auswahl[]; vorschlag?: string; mitLink?: boolean }) {
  if (!stand) {
    return <div className="hinweis-warnung">Ihre Arbeitszeit kann noch nicht erfasst werden: Ihr Login ist keinem Mitarbeiter zugeordnet. Bitte den Chef, das unter Planung › Team zu verknüpfen.</div>;
  }
  const { laeuft, stand: tag } = stand;
  const fuss = (
    <div className="mt-4 flex flex-wrap items-center justify-between gap-2 text-[15px]">
      <span>Heute: <b className="tabular-nums">{minutenText(tag.arbeitMin)}</b> gearbeitet{tag.pauseMin ? <> · <span className="tabular-nums">{tag.pauseMin}</span> Min. Pause</> : null}</span>
      {mitLink && <Link href="/zeiten" className="font-semibold underline underline-offset-2">Alle Zeiten</Link>}
    </div>
  );
  const hinweis = tag.hinweis && <p role="status" className="hinweis-warnung mt-3 text-[15px]">{tag.hinweis}</p>;

  // Nichts läuft: beginnen
  if (!laeuft) {
    return (
      <section aria-labelledby="stempel-titel" className="karte">
        <h2 id="stempel-titel" className="flex items-center gap-2 text-lg font-bold"><Zeichen name="uhr" className="h-5 w-5 text-oz-700" />Arbeitszeit</h2>
        <form action={stempelStart} className="mt-3 space-y-3">
          {einsatz ? <input type="hidden" name="einsatzId" value={einsatz.id} /> : auswahl.length > 0 && (
            <label className="block">
              <span className="label">Für welchen Auftrag?</span>
              <select name="einsatzId" className="feld" defaultValue={vorschlag ?? ""}>
                <option value="">Ohne Auftrag (Lager, Büro, Werkstatt)</option>
                {auswahl.map((a) => <option key={a.id} value={a.id}>{a.text}</option>)}
              </select>
            </label>
          )}
          <div className="grid gap-2 sm:grid-cols-2">
            <StempelKnopf name="art" value="ARBEIT" className={HAUPT}><Zeichen name="start" className="h-5 w-5" />{einsatz ? "Arbeit hier beginnen" : "Arbeit beginnen"}</StempelKnopf>
            <StempelKnopf name="art" value="FAHRT" className={NEBEN}><Zeichen name="auto" className="h-5 w-5" />{einsatz ? "Anfahrt beginnen" : "Fahrt beginnen"}</StempelKnopf>
          </div>
        </form>
        {(tag.arbeitMin > 0 || tag.pauseMin > 0) && fuss}
        {hinweis}
      </section>
    );
  }

  const anderer = einsatz && laeuft.einsatzId !== einsatz.id;

  // Pause läuft
  if (laeuft.pauseSeit) {
    return (
      <section aria-labelledby="stempel-titel" className="rounded-[var(--radius-gross)] border-2 border-amber-400 bg-amber-50 p-5 text-amber-900">
        <h2 id="stempel-titel" className="flex items-center gap-2 text-lg font-bold"><Zeichen name="pause" className="h-5 w-5" />Pause seit {berlinZeit(laeuft.pauseSeit)} Uhr</h2>
        <div className="my-2 text-5xl font-semibold" aria-hidden><Laufzeit seit={laeuft.pauseSeit.toISOString()} ohneSekunden /></div>
        <div className="grid gap-2 sm:grid-cols-2">
          <form action={stempelWeiter}><StempelKnopf className={HAUPT}><Zeichen name="start" className="h-5 w-5" />Weiter arbeiten</StempelKnopf></form>
          <form action={stempelEnde}><StempelKnopf className={NEBEN}><Zeichen name="stopp" className="h-5 w-5" />Feierabend</StempelKnopf></form>
        </div>
        {fuss}
        {hinweis}
      </section>
    );
  }

  // Auf der Akte eines anderen Auftrags: schmale Leiste, damit die Akte sichtbar bleibt
  if (anderer) {
    return (
      <section aria-labelledby="stempel-titel" className="rounded-[var(--radius-gross)] bg-gruen p-4 text-white shadow-sm">
        <h2 id="stempel-titel" className="text-[15px] font-semibold">{ART_TEXT[laeuft.art]} läuft seit {berlinZeit(laeuft.beginn)} Uhr{stand.einsatz ? <> für <Link href={`/plantafel/${stand.einsatz.id}`} className="underline underline-offset-2">{stand.einsatz.titel}</Link></> : " (ohne Auftrag)"}</h2>
        <div className="mt-3 grid grid-cols-2 gap-2">
          <form action={stempelWechsel}>
            <input type="hidden" name="einsatzId" value={einsatz.id} />
            <StempelKnopf name="art" value="ARBEIT" className={`${AUF_GRUEN} min-h-12 text-[15px]`}><Zeichen name="start" className="h-5 w-5" />Hier arbeiten</StempelKnopf>
          </form>
          <form action={stempelWechsel}>
            <input type="hidden" name="einsatzId" value={einsatz.id} />
            <StempelKnopf name="art" value="FAHRT" className={`${AUF_GRUEN_RAND} min-h-12 text-[15px]`}><Zeichen name="auto" className="h-5 w-5" />Anfahrt hierher</StempelKnopf>
          </form>
        </div>
      </section>
    );
  }

  // Arbeit oder Fahrt läuft
  const gegen = laeuft.art === "FAHRT" ? "ARBEIT" : "FAHRT";
  return (
    <section aria-labelledby="stempel-titel" className="rounded-[var(--radius-gross)] bg-gruen p-5 text-white shadow-sm">
      <h2 id="stempel-titel" className="text-lg font-bold">{ART_TEXT[laeuft.art]} läuft seit {berlinZeit(laeuft.beginn)} Uhr</h2>
      {stand.einsatz && <p className="mt-0.5 text-[15px] text-white/90">Auftrag: <Link href={`/plantafel/${stand.einsatz.id}`} className="font-semibold underline underline-offset-2">{stand.einsatz.titel}</Link></p>}
      <div className="my-2 text-5xl font-semibold" aria-hidden><Laufzeit seit={laeuft.beginn.toISOString()} abzugMin={laeuft.pauseMin} /></div>
      <div className="grid gap-2 sm:grid-cols-3">
        <form action={stempelPause}><StempelKnopf className={AUF_GRUEN}><Zeichen name="pause" className="h-5 w-5" />Pause</StempelKnopf></form>
        <form action={stempelWechsel}>
          <StempelKnopf name="art" value={gegen} className={AUF_GRUEN_RAND}><Zeichen name={gegen === "FAHRT" ? "auto" : "start"} className="h-5 w-5" />{gegen === "FAHRT" ? "Jetzt Fahrt" : "Angekommen, Arbeit"}</StempelKnopf>
        </form>
        <form action={stempelEnde}><StempelKnopf className={AUF_GRUEN_RAND}><Zeichen name="stopp" className="h-5 w-5" />Feierabend</StempelKnopf></form>
      </div>
      {fuss}
      {hinweis}
    </section>
  );
}
