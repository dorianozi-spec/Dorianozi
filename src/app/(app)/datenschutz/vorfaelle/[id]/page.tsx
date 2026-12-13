// Eine Datenpanne: 72-Stunden-Uhr, Risiko, Maßnahmen, Meldung (mit Meldetext-Entwurf), Abschluss.
import { notFound } from "next/navigation";
import { db } from "@/lib/db";
import { requireBenutzer, NUR_ADMIN } from "@/lib/auth";
import { decrypt } from "@/lib/crypto";
import { Abschnitt, Chip, Kopf, Zurueck } from "@/components/ui";
import { Absenden, Formular } from "@/components/formular";
import { vorfallAbschliessen, vorfallSpeichern } from "@/lib/aktionen/datenschutz";
import { meldefristEnde, restStunden } from "@/lib/datenschutz/fristen";
import { meldeEntwurf, zeitText } from "@/lib/datenschutz/texte";
import { FIRMA_STANDARD, type Firmendaten } from "@/lib/kalkulation";
import { VorfallFelder } from "../formular";

export const dynamic = "force-dynamic";

export default async function Vorfall({ params }: { params: Promise<{ id: string }> }) {
  await requireBenutzer(NUR_ADMIN);
  const { id } = await params;
  const v = await db.vorfall.findUnique({ where: { id } });
  if (!v) notFound();
  const jetzt = new Date();
  const h = restStunden(v.bekanntAm, jetzt);
  const fe = await db.einstellung.findUnique({ where: { schluessel: "firma" } });
  const firma = { ...FIRMA_STANDARD, ...((fe?.wert as object | null) ?? {}) } as Firmendaten;
  const w = { ...v, beschreibung: decrypt(v.beschreibung), risikoBegruendung: decrypt(v.risikoBegruendung), folgen: decrypt(v.folgen), massnahmen: decrypt(v.massnahmen), verspaetungGrund: decrypt(v.verspaetungGrund) };
  const entwurf = meldeEntwurf(w, { name: firma.name, kontakt: [firma.geschaeftsfuehrer, firma.telefon, firma.email].filter(Boolean).join(", ") }, jetzt);
  const offen = v.status === "OFFEN";
  return (
    <>
      <Zurueck href="/datenschutz/vorfaelle" text="Datenpannen" />
      <Kopf titel={`Datenpanne Nr. ${v.nummer}`} unter={v.titel}>
        {offen ? <Chip ton="warnung">offen</Chip> : <Chip ton="ok">abgeschlossen {zeitText(v.abgeschlossenAm)}</Chip>}
      </Kopf>
      {offen && v.meldungBehoerde === "OFFEN" && (
        <div role="status" className={`${h < 24 ? "hinweis-gefahr" : "hinweis-warnung"} mb-4`}>
          <strong>{h >= 0 ? `Noch ${h} Stunden` : `Frist seit ${-h} Stunden überschritten`}</strong> bis {zeitText(meldefristEnde(v.bekanntAm))} für die Meldung an die LDI NRW (wenn ein Risiko für die Betroffenen besteht). Fehlen noch Angaben, trotzdem fristgerecht melden und nachreichen.
        </div>
      )}
      <Abschnitt titel="Angaben">
        <Formular action={vorfallSpeichern.bind(null, id)} className="grid gap-4 sm:grid-cols-2">
          <VorfallFelder w={w} voll />
          <div className="sm:col-span-2"><Absenden>Speichern</Absenden></div>
        </Formular>
      </Abschnitt>
      <Abschnitt titel="Entwurf für die Meldung (Art. 33 Abs. 3)">
        <p className="mb-2 text-sm text-slate-600">Zum Kopieren in das Online-Formular der LDI NRW. Bitte vor dem Absenden prüfen und ergänzen.</p>
        <textarea readOnly value={entwurf} rows={16} className="feld font-mono text-sm" aria-label="Meldetext" />
      </Abschnitt>
      {offen && (
        <Abschnitt titel="Abschließen">
          <p className="mb-3 text-sm text-slate-600">Abschließen geht erst, wenn Risiko, Maßnahmen und die Entscheidung über die Meldung eingetragen sind. Die Dokumentation bleibt 5 Jahre gespeichert.</p>
          <Formular action={vorfallAbschliessen.bind(null, id)}><Absenden className="btn-zweit">Datenpanne abschließen</Absenden></Formular>
        </Abschnitt>
      )}
    </>
  );
}
