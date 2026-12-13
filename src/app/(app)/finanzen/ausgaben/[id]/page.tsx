import { notFound } from "next/navigation";
import { db } from "@/lib/db";
import { requireBenutzer, DARF_BEARBEITEN } from "@/lib/auth";
import { datumInput } from "@/lib/format";
import { AUSGABE_KATEGORIEN } from "@/lib/kalkulation";
import { ausgabeSpeichern, ausgabeLoeschen } from "@/lib/aktionen/projekte";
import { Formular, Absenden, LoeschenKnopf } from "@/components/formular";
import { Kopf, Zurueck } from "@/components/ui";

export default async function AusgabeSeite({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ neu?: string }> }) {
  await requireBenutzer(DARF_BEARBEITEN);
  const { id } = await params;
  const { neu } = await searchParams;
  const [a, projekte] = await Promise.all([
    db.ausgabe.findUnique({ where: { id } }),
    db.projekt.findMany({ where: { status: { not: "VERLOREN" } }, orderBy: { nummer: "desc" }, select: { id: true, nummer: true, titel: true } }),
  ]);
  if (!a) notFound();
  const t = (n: number) => String(n).replace(".", ",");
  const istPdf = a.datei?.toLowerCase().endsWith(".pdf");
  return (
    <>
      <Zurueck href="/finanzen/ausgaben" text="Eingangsrechnungen" />
      <Kopf titel={a.lieferant} unter={a.rechnungsNr ?? undefined}>
        <LoeschenKnopf action={ausgabeLoeschen.bind(null, id)} frage="Ausgabe löschen?">Löschen</LoeschenKnopf>
      </Kopf>
      {neu && <div className="mb-4 rounded-lg bg-oz-50 p-3 text-oz-900">Bitte kurz prüfen und speichern. {a.notiz}</div>}
      <div className="grid gap-6 lg:grid-cols-2">
        <Formular action={ausgabeSpeichern.bind(null, id)} className="karte grid h-fit grid-cols-2 gap-3">
          <label className="col-span-2"><span className="label">Lieferant *</span><input name="lieferant" defaultValue={a.lieferant} required className="feld" /></label>
          <label><span className="label">Datum</span><input type="date" name="datum" defaultValue={datumInput(a.datum)} className="feld" /></label>
          <label><span className="label">Rechnungs-Nr.</span><input name="rechnungsNr" defaultValue={a.rechnungsNr ?? ""} className="feld" /></label>
          <label><span className="label">Netto €</span><input name="netto" inputMode="decimal" defaultValue={t(a.netto)} className="feld text-right" /></label>
          <label><span className="label">Brutto €</span><input name="brutto" inputMode="decimal" defaultValue={t(a.brutto)} className="feld text-right" /></label>
          <label><span className="label">MwSt.</span><select name="mwstSatz" defaultValue={String(a.mwstSatz)} className="feld"><option value="19">19 %</option><option value="7">7 %</option><option value="0">0 %</option></select></label>
          <label><span className="label">Kategorie</span><select name="kategorie" defaultValue={a.kategorie} className="feld">{AUSGABE_KATEGORIEN.map((k) => <option key={k}>{k}</option>)}</select></label>
          <label className="col-span-2"><span className="label">Auftrag</span><select name="projektId" defaultValue={a.projektId ?? ""} className="feld"><option value="">–</option>{projekte.map((p) => <option key={p.id} value={p.id}>#{p.nummer} {p.titel}</option>)}</select></label>
          <label className="col-span-2"><span className="label">Notiz</span><input name="notiz" defaultValue={a.notiz ?? ""} className="feld" /></label>
          <label className="col-span-2 flex items-center gap-2"><input type="checkbox" name="bezahlt" defaultChecked={a.bezahlt} className="h-5 w-5" /> bezahlt</label>
          <div className="col-span-2"><Absenden className="btn-primaer w-full">Speichern</Absenden></div>
        </Formular>
        {a.datei && (
          <div className="karte overflow-hidden p-0">
            {istPdf ? <iframe src={`/api/dateien/ausgabe/${id}`} title="Beleg" className="h-[75vh] w-full" /> : (
              // eslint-disable-next-line @next/next/no-img-element
              <img src={`/api/dateien/ausgabe/${id}`} alt="Beleg" className="w-full" />
            )}
          </div>
        )}
      </div>
    </>
  );
}
