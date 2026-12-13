import Link from "next/link";
import { notFound } from "next/navigation";
import { db } from "@/lib/db";
import { requireBenutzer, DARF_BEARBEITEN } from "@/lib/auth";
import { decryptFields, VERSCHLUESSELT } from "@/lib/crypto";
import { datum, kundenName } from "@/lib/format";
import { anlageTermine } from "@/lib/termine";
import { erinnerungsText, type ErinnerungsArt } from "@/lib/erinnerung";
import { erinnerungVermerken } from "@/lib/aktionen/anlagen";
import { ErinnerungFormular } from "@/components/erinnerung-formular";
import { Kopf, Zurueck } from "@/components/ui";

export const dynamic = "force-dynamic";

export default async function Erinnerung({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ was?: string }> }) {
  const b = await requireBenutzer(DARF_BEARBEITEN);
  const { id } = await params;
  const was: ErinnerungsArt = (await searchParams).was === "wartung" ? "wartung" : "dichtheit";
  const a = await db.anlage.findUnique({ where: { id }, include: { standort: { include: { kunde: { include: { ansprechpartner: true } } } } } });
  if (!a) notFound();
  const kunde = decryptFields(a.standort.kunde, VERSCHLUESSELT.kunde);
  const ap = a.standort.kunde.ansprechpartner.map((x) => decryptFields(x, VERSCHLUESSELT.ansprechpartner));
  const t = anlageTermine(a);
  const gesperrt = !!a.standort.kunde.werbewiderspruchAm || !!a.standort.kunde.einschraenkungAm;
  const letzte = was === "dichtheit" ? a.letzteDichtheitspruefung : a.letzteWartung;
  const naechste = was === "dichtheit" ? t.naechsteDichtheit : t.naechsteWartung;

  const empfaenger = [
    ...(kunde.email ? [{ label: kundenName(kunde), email: kunde.email, anrede: null }] : []),
    ...ap.filter((x) => x.email).map((x) => ({ label: `${x.name}${x.funktion ? ` (${x.funktion})` : ""}`, email: x.email!, anrede: x.name })),
  ];
  const basis = { was, kunde, anlage: a, standort: a.standort, letzte, naechste, absender: b.name };
  const texte: Record<string, string> = { "": erinnerungsText(basis).text };
  for (const e of empfaenger) texte[e.email] = erinnerungsText({ ...basis, ansprechpartner: e.anrede }).text;
  const { betreff } = erinnerungsText(basis);

  return (
    <div className="max-w-3xl">
      <Zurueck href={`/anlagen/${id}`} text={a.bezeichnung} />
      <Kopf
        titel={was === "dichtheit" ? "Erinnerung Dichtheitsprüfung" : "Erinnerung Wartung"}
        unter={`${kundenName(kunde)} · zuletzt ${datum(letzte)} · fällig ${datum(naechste)}${a.letzteErinnerung ? ` · zuletzt erinnert ${datum(a.letzteErinnerung)}` : ""}`}
      />
      {gesperrt ? (
        <div className="hinweis-warnung">
          {a.standort.kunde.werbewiderspruchAm
            ? `Der Kunde hat am ${datum(a.standort.kunde.werbewiderspruchAm)} Erinnerungen und Werbung widersprochen. Bitte keine Erinnerung schicken.`
            : "Die Daten dieses Kunden sind eingeschränkt (Datenschutz). Bitte keine Erinnerung schicken."}{" "}
          <Link href={`/datenschutz/person?kunde=${a.standort.kunde.id}`} className="underline">Datenschutz-Seite öffnen</Link>
        </div>
      ) : (<>
      {empfaenger.length === 0 && (
        <div className="mb-4 rounded-lg bg-amber-50 p-3 text-amber-800">Beim Kunden ist noch keine E-Mail-Adresse hinterlegt. Du kannst sie unten eintragen oder beim Kunden speichern.</div>
      )}
      <ErinnerungFormular empfaenger={empfaenger} betreff={betreff} texte={texte} vermerken={erinnerungVermerken.bind(null, id, was)} zurueck={`/anlagen/${id}`} />
      </>)}
    </div>
  );
}
