import Link from "next/link";
import { db } from "@/lib/db";
import { requireBenutzer, NUR_ADMIN } from "@/lib/auth";
import { protokoll } from "@/lib/protokoll";
import { aufraeumen, arbeitszeitLesen, arbeitszeitText, LOESCHFRIST } from "@/lib/telematik";
import { tankCsvHochladen, arbeitszeitSpeichern } from "@/lib/aktionen/telematik";
import { Formular, Absenden } from "@/components/formular";
import { FahrtenListe, TankListe } from "@/components/telematik";
import { Saeulen } from "@/components/diagramme";
import { Kopf, Zurueck } from "@/components/ui";

export const dynamic = "force-dynamic";
const TAGE = [[1, "Mo"], [2, "Di"], [3, "Mi"], [4, "Do"], [5, "Fr"], [6, "Sa"], [0, "So"]] as const;

export default async function FahrtenUndTanken() {
  const b = await requireBenutzer(NUR_ADMIN);
  await aufraeumen();
  await protokoll(b.id, "angesehen", "Telematik", "-", "Fahrten & Tanken", { kategorie: "zugriff" }); // Zugriffe auf Ortungsdaten werden protokolliert
  const seit = new Date(Date.now() - 180 * 86400_000);
  const [offen, geprueft, auffaellig, letzteTank, alleTank, fahrzeuge, az] = await Promise.all([
    db.fahrt.findMany({ where: { pruefung: "OFFEN" }, orderBy: { beginn: "desc" }, include: { fahrzeug: { select: { id: true, kennzeichen: true } } }, take: 50 }),
    db.fahrt.findMany({ where: { ausserhalb: true, pruefung: { in: ["PRIVAT", "DIENSTLICH"] } }, orderBy: { beginn: "desc" }, include: { fahrzeug: { select: { id: true, kennzeichen: true } } }, take: 10 }),
    db.tankvorgang.findMany({ where: { pruefung: "AUFFAELLIG" }, orderBy: { zeit: "desc" }, include: { fahrzeug: { select: { id: true, kennzeichen: true } } }, take: 50 }),
    db.tankvorgang.findMany({ where: { pruefung: { not: "AUFFAELLIG" } }, orderBy: { zeit: "desc" }, include: { fahrzeug: { select: { id: true, kennzeichen: true } } }, take: 10 }),
    db.tankvorgang.findMany({ where: { zeit: { gte: seit } }, select: { zeit: true, betrag: true } }),
    db.fahrzeug.findMany({ where: { aktiv: true }, select: { id: true, kennzeichen: true, gpsGeraet: true, tankkarte: true, positionen: { orderBy: { zeit: "desc" }, take: 1, select: { zeit: true } } } }),
    arbeitszeitLesen(),
  ]);
  const monate = Array.from({ length: 6 }, (_, i) => { const d = new Date(); d.setUTCDate(1); d.setUTCMonth(d.getUTCMonth() - 5 + i); return { key: d.toISOString().slice(0, 7), label: d.toLocaleDateString("de-DE", { month: "short" }) }; });
  const kosten = monate.map((m) => ({ label: m.label, wert: Math.round(alleTank.filter((t) => t.zeit.toISOString().slice(0, 7) === m.key).reduce((s, t) => s + (t.betrag ?? 0), 0)) }));
  const basis = `https://${process.env.DOMAIN || "crm.oz-kaelte.de"}`;
  return (
    <>
      <Zurueck href="/fahrzeuge" text="Fahrzeuge" />
      <Kopf titel="Fahrten & Tanken" unter={`Arbeitszeit: ${arbeitszeitText(az)} · nur für dich als Chef sichtbar`}>
        <Link href="/fahrzeuge/datenschutz" className="btn-zweit">Mitarbeiter-Info (DSGVO)</Link>
      </Kopf>
      <div className="mb-6 grid grid-cols-2 gap-3 lg:grid-cols-4">
        <div className={`karte ${offen.length ? "border-amber-300 bg-amber-50" : ""}`}><div className="text-3xl font-semibold">{offen.length}</div><div className="text-sm text-slate-500">Fahrten ungeklärt</div></div>
        <div className={`karte ${auffaellig.length ? "border-red-200 bg-red-50" : ""}`}><div className={`text-3xl font-semibold ${auffaellig.length ? "text-red-700" : ""}`}>{auffaellig.length}</div><div className="text-sm text-slate-500">Tankvorgänge auffällig</div></div>
        <div className="karte"><div className="text-3xl font-semibold">{fahrzeuge.filter((f) => f.gpsGeraet).length}/{fahrzeuge.length}</div><div className="text-sm text-slate-500">Fahrzeuge mit GPS</div></div>
        <div className="karte"><div className="text-3xl font-semibold">{fahrzeuge.filter((f) => f.tankkarte).length}/{fahrzeuge.length}</div><div className="text-sm text-slate-500">Fahrzeuge mit Tankkarte</div></div>
      </div>
      <div className="grid gap-6 [&>*]:min-w-0 lg:grid-cols-3">
        <div className="space-y-6 lg:col-span-2">
          <section className="karte">
            <h2 className="mb-1 text-lg font-semibold">Ungeklärte Fahrten außerhalb der Arbeitszeit</h2>
            <p className="mb-3 text-sm text-slate-500">Bitte kurz einstufen. Fahrten mit passendem Einsatz (z. B. Notdienst) sind automatisch dienstlich.</p>
            <FahrtenListe fahrten={offen} kennzeichen />
            {geprueft.length > 0 && <details className="mt-3"><summary className="cursor-pointer text-sm text-slate-500">zuletzt eingestuft ({geprueft.length})</summary><FahrtenListe fahrten={geprueft} kennzeichen /></details>}
          </section>
          <section className="karte">
            <h2 className="mb-1 text-lg font-semibold">Auffällige Tankvorgänge</h2>
            <p className="mb-3 text-sm text-slate-500">Geprüft wird: Arbeitszeit, falscher Kraftstoff, Shop-Einkäufe, mehr Liter als der Tank fasst, Doppel-Tanken, km-Stand und – mit GPS – ob das Fahrzeug zur Tankzeit überhaupt unterwegs war.</p>
            <TankListe liste={auffaellig} kennzeichen />
          </section>
          <section className="karte">
            <h2 className="mb-3 text-lg font-semibold">Letzte Tankvorgänge</h2>
            <TankListe liste={letzteTank} kennzeichen />
          </section>
        </div>
        <div className="space-y-6">
          <section className="karte">
            <h2 className="mb-1 text-lg font-semibold">UTA-Tankdaten importieren</h2>
            <p className="mb-3 text-sm text-slate-500">Im UTA-Portal bzw. der UTA-App die <b>Transaktionen als CSV</b> exportieren und hier hochladen. Doppelte werden erkannt. Zuordnung über Kennzeichen oder Kartennummer am Fahrzeug.</p>
            <Formular action={tankCsvHochladen} className="space-y-3">
              <input type="file" name="datei" accept=".csv,.txt,text/csv" required className="block w-full text-sm" />
              <Absenden className="btn-primaer w-full">Importieren & prüfen</Absenden>
            </Formular>
          </section>
          <section className="karte">
            <div className="mb-3 flex items-baseline justify-between"><h2 className="font-semibold">Tankkosten</h2><span className="text-xs text-slate-500">6 Monate</span></div>
            <Saeulen daten={kosten} titel="Tankkosten je Monat" format={(n) => n.toLocaleString("de-DE", { style: "currency", currency: "EUR", maximumFractionDigits: 0 })} hoehe={100} />
          </section>
          <section className="karte">
            <h2 className="mb-3 text-lg font-semibold">Arbeitszeit</h2>
            <Formular action={arbeitszeitSpeichern} className="space-y-3">
              <div className="flex flex-wrap gap-1.5">{TAGE.map(([n, t]) => <label key={n} className="cursor-pointer"><input type="checkbox" name="tage" value={n} defaultChecked={az.tage.includes(n)} className="peer sr-only" /><span className="inline-block rounded-md border border-slate-300 px-2.5 py-1 text-sm peer-checked:border-oz-600 peer-checked:bg-oz-600 peer-checked:text-white">{t}</span></label>)}</div>
              <div className="grid grid-cols-2 gap-2 [&>*]:min-w-0">
                <label><span className="label">von</span><input type="time" name="von" defaultValue={az.von} className="feld" /></label>
                <label><span className="label">bis</span><input type="time" name="bis" defaultValue={az.bis} className="feld" /></label>
                <label className="col-span-2"><span className="label">Toleranz (Minuten)</span><input type="number" name="toleranzMin" min={0} max={120} defaultValue={az.toleranzMin} className="feld" /></label>
              </div>
              <p className="text-xs text-slate-500">Bundesweite Feiertage zählen automatisch als arbeitsfrei.</p>
              <Absenden className="btn-zweit w-full">Speichern</Absenden>
            </Formular>
          </section>
          <section className="karte text-sm">
            <h2 className="mb-2 text-lg font-semibold">GPS-Tracker anbinden</h2>
            <ol className="list-decimal space-y-1 pl-5 text-slate-600">
              <li>Tracker mit Zündungs-Erkennung einbauen (z. B. Teltonika FMB/FMC, über Traccar oder ein Tracker-Portal mit Weiterleitung).</li>
              <li>Im Portal die Weiterleitung („Forward URL“) auf diese Adresse stellen:<code className="mt-1 block break-all rounded bg-slate-100 p-1.5 text-xs">{basis}/api/telematik/&lt;TELEMATIK_WEBHOOK_SECRET&gt;</code></li>
              <li>Geräte-ID (IMEI) beim Fahrzeug unter Bearbeiten eintragen.</li>
            </ol>
            <ul className="mt-3 space-y-1 border-t border-slate-100 pt-3 text-xs text-slate-500">
              {fahrzeuge.map((f) => <li key={f.id}><Link href={`/fahrzeuge/${f.id}`} className="font-medium text-slate-700 hover:underline">{f.kennzeichen}</Link>: {f.gpsGeraet ? (f.positionen[0] ? `letzte Meldung ${f.positionen[0].zeit.toLocaleString("de-DE", { timeZone: "Europe/Berlin", day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit" })}` : "noch keine Meldung") : "kein Tracker"}</li>)}
            </ul>
          </section>
          <section className="karte text-sm text-slate-600">
            <h2 className="mb-2 text-lg font-semibold">Datenschutz</h2>
            <ul className="list-disc space-y-1 pl-5">
              <li>Zweck: Schutz vor Missbrauch der Firmenfahrzeuge und Tankkarten, Einsatzplanung.</li>
              <li>Löschung automatisch: Positionen nach {LOESCHFRIST.positionenTage} Tagen, Fahrten nach {Math.round(LOESCHFRIST.fahrtenTage / 30.4)} Monaten, Tankdaten nach {LOESCHFRIST.tankTage / 365} Jahren (ungeklärte Fälle bleiben bis zur Klärung).</li>
              <li>Keine Live-Ortung von Personen, keine Auswertung von Fahrverhalten. Zugriff nur Chef, jeder Aufruf wird protokolliert.</li>
              <li>Mitarbeiter vorher schriftlich informieren: <Link href="/fahrzeuge/datenschutz" className="text-oz-600 hover:underline">Vorlage drucken</Link>.</li>
            </ul>
          </section>
        </div>
      </div>
    </>
  );
}
