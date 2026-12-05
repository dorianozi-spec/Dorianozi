import Link from "next/link";
import { notFound } from "next/navigation";
import type { BewerbungStatus } from "@prisma/client";
import { db } from "@/lib/db";
import { requireBenutzer, NUR_ADMIN } from "@/lib/auth";
import { datum } from "@/lib/format";
import { bewerbungLesen, OHNE_DATEI, STATUS_STIL, STATUS_TEXT } from "@/lib/bewerbung";
import { bewerbungStatus, bewerbungNotiz, bewerberEinstellen, bewerbungLoeschen } from "@/lib/aktionen/bewerbungen";
import { Formular, Absenden, LoeschenKnopf } from "@/components/formular";
import { Kopf, Zurueck, Info } from "@/components/ui";

export const dynamic = "force-dynamic";

const SCHRITTE: { status: BewerbungStatus; text: string }[] = [
  { status: "KONTAKTIERT", text: "📞 Kontaktiert" },
  { status: "GESPRAECH", text: "🤝 Gespräch vereinbart" },
  { status: "ABSAGE", text: "Absage" },
];

export default async function BewerbungAnsehen({ params }: { params: Promise<{ id: string }> }) {
  await requireBenutzer(NUR_ADMIN);
  const { id } = await params;
  const roh = await db.bewerbung.findUnique({ where: { id }, select: { ...OHNE_DATEI } });
  if (!roh) notFound();
  const b = bewerbungLesen(roh, !!roh.dateiName);
  const tel = b.telefon?.replace(/[^\d+]/g, "");
  return (
    <>
      <Zurueck href="/personal/bewerbungen" text="Bewerbungen" />
      <Kopf titel={b.name} unter={<>{b.stelle} · eingegangen am {datum(b.eingangAm)} <span className={`ml-2 rounded-full px-2.5 py-0.5 text-xs font-medium ${STATUS_STIL[b.status]}`}>{STATUS_TEXT[b.status]}</span></>}>
        {tel && <a href={`tel:${tel}`} className="btn-primaer">📞 Anrufen</a>}
        {b.email && <a href={`mailto:${b.email}?subject=${encodeURIComponent(`Deine Bewerbung: ${b.stelle}`)}`} className="btn-zweit">✉ E-Mail</a>}
      </Kopf>

      <div className="grid gap-4 md:grid-cols-3">
        <div className="karte md:col-span-2">
          <div className="grid gap-4 sm:grid-cols-2">
            <Info label="Telefon">{b.telefon}</Info>
            <Info label="E-Mail">{b.email}</Info>
            <Info label="Erfahrung">{b.angaben.erfahrung}</Info>
            <Info label="Führerschein B">{b.angaben.fuehrerschein}</Info>
            <Info label="Start ab">{b.angaben.start}</Info>
            <Info label="Lebenslauf">{b.hatDatei ? <a href={`/api/bewerbung/${b.id}/datei`} target="_blank" className="text-oz-600 hover:underline">📎 {b.dateiName}</a> : "nicht angehängt"}</Info>
          </div>
          {b.angaben.nachricht && <div className="mt-4"><Info label="Nachricht">{b.angaben.nachricht}</Info></div>}
          <Formular action={bewerbungNotiz.bind(null, b.id)} className="mt-6 space-y-2">
            <label className="block"><span className="label">Ihre Notizen (nur für Sie)</span><textarea name="notiz" rows={4} defaultValue={b.notiz ?? ""} className="feld" placeholder="z. B. Eindruck am Telefon, Gehaltswunsch, Termin fürs Gespräch" /></label>
            <Absenden className="btn-zweit">Notiz speichern</Absenden>
          </Formular>
        </div>

        <div className="space-y-4">
          <div className="karte space-y-2">
            <h2 className="font-semibold">Nächster Schritt</h2>
            {b.beantwortetAm ? <p className="text-sm text-slate-500">Erste Rückmeldung am {datum(b.beantwortetAm)}.</p> : <p className="text-sm text-amber-800">Noch keine Rückmeldung – Ziel: innerhalb von 24 Stunden anrufen.</p>}
            {SCHRITTE.filter((s) => s.status !== b.status).map((s) => (
              <form key={s.status} action={bewerbungStatus.bind(null, b.id, s.status)}><button type="submit" className={s.status === "ABSAGE" ? "btn-zweit w-full" : "btn-zweit w-full"}>{s.text}</button></form>
            ))}
            {b.mitarbeiterId
              ? <Link href={`/personal/${b.mitarbeiterId}`} className="btn-primaer block w-full text-center">Zur Personalakte</Link>
              : <form action={bewerberEinstellen.bind(null, b.id)}><button type="submit" className="btn-primaer w-full">✅ Zusage: als Mitarbeiter anlegen</button></form>}
          </div>
          <div className="karte space-y-2 text-sm text-slate-600">
            <h2 className="font-semibold text-slate-900">Datenschutz</h2>
            {b.loeschenAm
              ? <p>Wird am <strong>{datum(b.loeschenAm)}</strong> automatisch gelöscht (6 Monate nach {b.status === "ZUSAGE" ? "Einstellung" : "Absage"}).{b.status === "ZUSAGE" && " Lebenslauf bei Bedarf vorher herunterladen."}</p>
              : <p>Nach einer Absage wird die Bewerbung automatisch nach 6 Monaten gelöscht.</p>}
            <LoeschenKnopf action={bewerbungLoeschen.bind(null, b.id)} frage="Bewerbung jetzt endgültig löschen?">Jetzt löschen</LoeschenKnopf>
          </div>
          {b.angaben.seite && <p className="text-xs text-slate-400">Gesendet von: {b.angaben.seite}</p>}
        </div>
      </div>
    </>
  );
}
