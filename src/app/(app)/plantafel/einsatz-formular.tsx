import { db } from "@/lib/db";
import { decrypt } from "@/lib/crypto";
import { kundenName } from "@/lib/format";
import { EINSATZ_TEXT, berlinTag, berlinZeit } from "@/lib/team";
import { einsatzSpeichern } from "@/lib/aktionen/team";
import { Formular, Absenden } from "@/components/formular";
import type { Einsatz } from "@prisma/client";
import { DEFINITIONEN, TYP_REIHENFOLGE } from "@/lib/protokolle";
import { standardProtokolle } from "@/lib/mappe";

type Vorgabe = { tag?: string; mitarbeiter?: string[]; anlageId?: string; standortId?: string; art?: string; projektId?: string };

export async function EinsatzFormular({ einsatz, vorgabe = {} }: { einsatz?: Einsatz & { mitarbeiter: { id: string }[] }; vorgabe?: Vorgabe }) {
  const [ma, standorte, fahrzeuge] = await Promise.all([
    db.mitarbeiter.findMany({ where: { aktiv: true }, orderBy: { nachname: "asc" }, select: { id: true, vorname: true, nachname: true, farbe: true } }),
    db.standort.findMany({ include: { kunde: true, anlagen: { orderBy: { bezeichnung: "asc" } } }, orderBy: { kunde: { kundennummer: "asc" } } }),
    db.fahrzeug.findMany({ where: { aktiv: true }, orderBy: { kennzeichen: "asc" } }),
  ]);
  const projekte = await db.projekt.findMany({ where: { status: { in: ["AUFTRAG", "IN_ARBEIT", "ANGEBOT", "ANFRAGE"] } }, orderBy: { nummer: "desc" }, select: { id: true, nummer: true, titel: true } });
  const gewaehlt = new Set(einsatz ? einsatz.mitarbeiter.map((m) => m.id) : vorgabe.mitarbeiter ?? []);
  const tag = einsatz ? berlinTag(einsatz.beginn) : vorgabe.tag ?? berlinTag(new Date());
  const bisTag = einsatz ? berlinTag(einsatz.ende) : "";
  const anlageId = einsatz?.anlageId ?? vorgabe.anlageId ?? "";
  const standortId = einsatz?.standortId ?? vorgabe.standortId ?? "";
  const vorProjekt = vorgabe.projektId ? await db.projekt.findUnique({ where: { id: vorgabe.projektId }, select: { pflichtProtokolle: true } }) : null;
  const vorAnlage = anlageId ? standorte.flatMap((s) => s.anlagen).find((a) => a.id === anlageId) : null;
  const protokolle = new Set(einsatz ? einsatz.protokolle : standardProtokolle(vorgabe.art ?? "WARTUNG", vorAnlage?.art, vorProjekt?.pflichtProtokolle));

  if (ma.length === 0)
    return <div className="rounded-lg bg-amber-50 p-4 text-amber-800">Bitte zuerst unter <a href="/personal/neu" className="underline">Personal</a> Mitarbeiter anlegen (auch sich selbst) – dann können Sie Einsätze planen.</div>;

  return (
    <Formular action={einsatzSpeichern.bind(null, einsatz?.id ?? null)} className="space-y-6">
      <section className="karte space-y-4">
        <h2 className="text-lg font-semibold">Wer?</h2>
        <div className="flex flex-wrap gap-2">
          {ma.map((m) => (
            <label key={m.id} className="cursor-pointer">
              <input type="checkbox" name="mitarbeiter" value={m.id} defaultChecked={gewaehlt.has(m.id)} className="peer sr-only" />
              <span className="flex items-center gap-2 rounded-full border border-slate-300 px-4 py-2 peer-checked:border-oz-600 peer-checked:bg-oz-50 peer-checked:font-medium peer-checked:text-oz-700">
                <span className="h-3 w-3 rounded-full" style={{ background: m.farbe }} />{m.vorname} {m.nachname}
              </span>
            </label>
          ))}
        </div>
      </section>

      <section className="karte">
        <h2 className="mb-4 text-lg font-semibold">Wann?</h2>
        <div className="grid grid-cols-2 gap-4 sm:grid-cols-4 [&>*]:min-w-0">
          <label className="col-span-2 sm:col-span-1"><span className="label">Tag *</span><input type="date" name="tag" defaultValue={tag} required className="feld" /></label>
          <label><span className="label">von</span><input type="time" name="von" defaultValue={einsatz ? berlinZeit(einsatz.beginn) : "08:00"} className="feld" /></label>
          <label><span className="label">bis</span><input type="time" name="bis" defaultValue={einsatz ? berlinZeit(einsatz.ende) : "12:00"} className="feld" /></label>
          <label className="col-span-2 sm:col-span-1"><span className="label">bis Tag (mehrtägig)</span><input type="date" name="bisTag" defaultValue={bisTag !== tag ? bisTag : ""} className="feld" /></label>
        </div>
      </section>

      <section className="karte">
        <h2 className="mb-4 text-lg font-semibold">Was & wo?</h2>
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 [&>*]:min-w-0">
          <label><span className="label">Art</span>
            <select name="art" defaultValue={einsatz?.art ?? vorgabe.art ?? "WARTUNG"} className="feld">
              {Object.entries(EINSATZ_TEXT).map(([k, t]) => <option key={k} value={k}>{t}</option>)}
            </select>
          </label>
          <label><span className="label">Anlage</span>
            <select name="anlageId" defaultValue={anlageId} className="feld">
              <option value="">– keine bestimmte Anlage –</option>
              {standorte.filter((s) => s.anlagen.length > 0).map((s) => (
                <optgroup key={s.id} label={`${kundenName(s.kunde)} · ${s.bezeichnung}`}>
                  {s.anlagen.map((a) => <option key={a.id} value={a.id}>{a.bezeichnung}</option>)}
                </optgroup>
              ))}
            </select>
          </label>
          <label><span className="label">… oder nur Standort</span>
            <select name="standortId" defaultValue={standortId} className="feld">
              <option value="">–</option>
              {standorte.map((s) => <option key={s.id} value={s.id}>{kundenName(s.kunde)} · {s.bezeichnung}{s.ort ? ` (${s.ort})` : ""}</option>)}
            </select>
          </label>
          <label><span className="label">Titel</span><input name="titel" defaultValue={einsatz?.titel ?? ""} placeholder="leer = automatisch aus Anlage/Kunde" className="feld" /></label>
          {fahrzeuge.length > 0 && (
            <label><span className="label">Fahrzeug</span>
              <select name="fahrzeugId" defaultValue={einsatz?.fahrzeugId ?? ""} className="feld">
                <option value="">–</option>
                {fahrzeuge.map((f) => <option key={f.id} value={f.id}>{f.kennzeichen} {f.marke} {f.modell}</option>)}
              </select>
            </label>
          )}
          {projekte.length > 0 && (
            <label><span className="label">Projekt</span>
              <select name="projektId" defaultValue={einsatz?.projektId ?? vorgabe.projektId ?? ""} className="feld">
                <option value="">–</option>
                {projekte.map((p) => <option key={p.id} value={p.id}>#{p.nummer} {p.titel}</option>)}
              </select>
            </label>
          )}
          <label className="sm:col-span-2"><span className="label">Notiz für den Monteur 🔒</span><textarea name="notiz" rows={3} defaultValue={decrypt(einsatz?.notiz) ?? ""} placeholder="z. B. Schlüssel beim Hausmeister, Kältemittel R410A mitnehmen" className="feld" /></label>
        </div>
      </section>
      <section className="karte">
        <h2 className="text-lg font-semibold">Welche Protokolle muss der Techniker ausfüllen?</h2>
        <p className="mb-3 text-sm text-slate-500">Der Techniker sieht diese Liste als Auftragsmappe, arbeitet sie ab – und der Kunde unterschreibt am Ende <b>einmal für alles</b>. Pflichtprotokolle des Projekts kommen automatisch dazu.</p>
        <div className="grid gap-2 sm:grid-cols-2">
          {TYP_REIHENFOLGE.map((t) => (
            <label key={t} className="flex cursor-pointer items-start gap-3 rounded-lg border border-slate-200 p-3 has-[:checked]:border-oz-500 has-[:checked]:bg-oz-50">
              <input type="checkbox" name="protokolle" value={t} defaultChecked={protokolle.has(t)} className="mt-0.5 h-5 w-5" />
              <span><span className="font-medium">{DEFINITIONEN[t].kurz}</span>{DEFINITIONEN[t].braucheAnlage && <span className="block text-xs text-slate-500">je Anlage</span>}</span>
            </label>
          ))}
        </div>
      </section>
      <div className="sticky bottom-20 z-[5] md:bottom-4"><Absenden className="btn-primaer w-full shadow-lg sm:w-auto">{einsatz ? "Speichern" : "Einsatz einplanen"}</Absenden></div>
    </Formular>
  );
}
