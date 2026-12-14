import type { AnfrageStatus, Prisma, Quelle } from "@prisma/client";
import Link from "next/link";
import { db } from "@/lib/db";
import { requireBenutzer, DARF_BEARBEITEN } from "@/lib/auth";
import { decrypt } from "@/lib/crypto";
import { kundenName } from "@/lib/format";
import { outlookAktiv } from "@/lib/graph";
import { postAbrufen } from "@/lib/aktionen/eingang";
import { ANFRAGE_STATUS, OFFEN, STATUS_TEXT, STATUS_TON } from "@/lib/anfragen";
import { antwortUebersicht, ZIEL_STUNDEN } from "@/lib/antwortzeit";
import { Formular, Absenden } from "@/components/formular";
import { Chip, Filter, Kopf, Leer, Seiten, Suche, seiteAus, type Parameter } from "@/components/ui";
import { Zeichen, type ZeichenName } from "@/components/symbole";

export const dynamic = "force-dynamic";

const QUELLEN: { wert: Quelle; text: string; zeichen: ZeichenName }[] = [
  { wert: "WEBSEITE", text: "Webseite", zeichen: "web" },
  { wert: "EMAIL", text: "E-Mail", zeichen: "mail" },
  { wert: "THREEMA", text: "Threema", zeichen: "chat" },
  { wert: "WHATSAPP", text: "WhatsApp (alt)", zeichen: "chat" },
  { wert: "TELEFON", text: "Telefon", zeichen: "telefon" },
  { wert: "MANUELL", text: "Notiz", zeichen: "stift" },
];
const QUELLE_ZEICHEN = Object.fromEntries(QUELLEN.map((q) => [q.wert, q.zeichen])) as Record<Quelle, ZeichenName>;
const QUELLE_TEXT = Object.fromEntries(QUELLEN.map((q) => [q.wert, q.text])) as Record<Quelle, string>;
const PRO_SEITE = 50;
const zeit = (d: Date) => d.toLocaleString("de-DE", { timeZone: "Europe/Berlin", day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit" });

export default async function Anfragen({ searchParams }: { searchParams: Promise<Parameter> }) {
  const b = await requireBenutzer(DARF_BEARBEITEN);
  const roh = await searchParams;
  // Nur bekannte Werte übernehmen (Adresse = Zustand der Liste)
  const status = roh.status === "alle" || ANFRAGE_STATUS.some((s) => s.wert === roh.status) ? roh.status : undefined;
  const quelle = QUELLEN.some((q) => q.wert === roh.quelle) ? (roh.quelle as Quelle) : undefined;
  const dringend = roh.dringend === "1" ? "1" : undefined;
  const q = roh.q?.trim().slice(0, 100) || undefined;
  const p: Parameter = { status, quelle, dringend, q, seite: roh.seite };

  const keineWerbung: Prisma.PosteingangWhereInput = { OR: [{ kategorie: null }, { kategorie: { not: "WERBUNG" } }] };
  const basis: Prisma.PosteingangWhereInput = {
    ...(quelle ? { quelle } : {}),
    ...(dringend ? { dringend: true } : {}),
    ...(q ? { AND: [{ OR: [{ von: { contains: q, mode: "insensitive" } }, { betreff: { contains: q, mode: "insensitive" } }] }] } : {}),
  };
  const statusFilter: Prisma.PosteingangWhereInput =
    status === "alle" ? {} : status ? { bearbeitung: status as AnfrageStatus } : { bearbeitung: { in: OFFEN }, ...keineWerbung };
  const where: Prisma.PosteingangWhereInput = { AND: [basis, statusFilter] };

  const [gesamt, zaehler, outlook, antwort, dringendeAnrufe] = await Promise.all([
    db.posteingang.count({ where }),
    db.posteingang.groupBy({ by: ["bearbeitung"], where: { AND: [basis, keineWerbung] }, _count: true }),
    Promise.resolve(outlookAktiv()),
    antwortUebersicht(),
    dringend ? db.anruf.count({ where: { dringend: true, status: { not: "ERLEDIGT" } } }) : Promise.resolve(0),
  ]);
  const { seite, seiten, skip } = seiteAus(p, gesamt, PRO_SEITE);
  const liste = await db.posteingang.findMany({ where, orderBy: [{ dringend: "desc" }, { empfangenAm: "desc" }], skip, take: PRO_SEITE });
  const kunden = await db.kunde.findMany({ where: { id: { in: liste.map((x) => x.kundeId).filter((x): x is string => !!x) } } });
  const kName = new Map(kunden.map((k) => [k.id, kundenName(k)]));
  const anzahl = (s: AnfrageStatus) => zaehler.find((z) => z.bearbeitung === s)?._count ?? 0;
  const offen = OFFEN.reduce((n, s) => n + anzahl(s), 0);

  return (
    <>
      <Kopf titel="Anfragen" unter="Webseite, E-Mail, Threema und Telefon an einem Ort.">
        {outlook && (
          <Formular action={postAbrufen} className="flex items-center gap-2">
            <Absenden className="btn-zweit"><Zeichen name="mail" className="h-4 w-4" />E-Mails abrufen</Absenden>
          </Formular>
        )}
      </Kopf>

      <p className="mb-5 flex flex-wrap gap-x-5 gap-y-1 text-[15px] text-slate-600">
        <span>Antwort in {ZIEL_STUNDEN} h: <b className="text-slate-900">{antwort.monat.quote === null ? "–" : `${antwort.monat.quote} %`}</b> <span className="text-slate-500">(30 Tage)</span></span>
        <span>Typische Antwortzeit: <b className="text-slate-900">{antwort.median === null ? "–" : antwort.median < 1 ? `${Math.max(1, Math.round(antwort.median * 60))} min` : `${antwort.median.toFixed(1).replace(".", ",")} h`}</b></span>
        {antwort.ueberfaellig > 0 && <span className="font-semibold text-red-700">{antwort.ueberfaellig} warten länger als {ZIEL_STUNDEN} h</span>}
      </p>

      {!outlook && b.rolle === "ADMIN" && (
        <div className="hinweis-info mb-4 text-sm">Outlook ist noch nicht verbunden, E-Mails kommen deshalb noch nicht automatisch an. <Link href="/integrationen" className="font-semibold underline">Integrationen</Link></div>
      )}

      <div className="mb-3 space-y-2">
        <Filter basis="/anfragen" p={p} schluessel="status" label="Bearbeitungsstatus" optionen={[
          { text: "Offen", anzahl: offen },
          ...ANFRAGE_STATUS.map((s) => ({ wert: s.wert, text: s.text, anzahl: anzahl(s.wert) })),
          { wert: "alle", text: "Alle" },
        ]} />
        <Filter basis="/anfragen" p={p} schluessel="quelle" label="Quelle" optionen={[{ text: "Alle Quellen" }, ...QUELLEN.slice(0, 4).map((x) => ({ wert: x.wert, text: x.text }))]} />
      </div>
      <div className="mb-4 flex flex-wrap items-center gap-2">
        <Suche basis="/anfragen" p={p} platzhalter="Absender oder Betreff suchen" behalten={["status", "quelle", "dringend"]} />
        {dringend && <Link href={`/anfragen${status ? `?status=${status}` : ""}`} className="chip-gefahr min-h-8 px-3">Nur dringende <Zeichen name="kreuz" className="h-3.5 w-3.5" /><span className="sr-only">Filter entfernen</span></Link>}
      </div>

      {dringendeAnrufe > 0 && <div className="hinweis-gefahr mb-4">Außerdem {dringendeAnrufe === 1 ? "ist 1 dringender Anruf" : `sind ${dringendeAnrufe} dringende Anrufe`} offen. <Link href="/anrufe" className="font-semibold underline">Zu den Anrufen</Link></div>}
      {liste.length === 0 ? <Leer>{status || quelle || q || dringend ? "Keine Anfragen mit diesen Filtern." : "Alles erledigt, keine offenen Anfragen."}</Leer> : (
        <div className="flaeche-plan overflow-hidden">
          <ul className="divide-y divide-slate-100">
            {liste.map((x) => (
              <li key={x.id}>
                <Link href={`/anfragen/${x.id}`} className="flex items-start gap-3 px-4 py-3 hover:bg-slate-50">
                  <span className="mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-slate-100 text-slate-600" title={QUELLE_TEXT[x.quelle]}>
                    <Zeichen name={QUELLE_ZEICHEN[x.quelle]} className="h-4 w-4" /><span className="sr-only">{QUELLE_TEXT[x.quelle]}</span>
                  </span>
                  <span className="min-w-0 flex-1">
                    <span className="flex flex-wrap items-center gap-x-2 gap-y-1">
                      <span className="min-w-0 truncate font-semibold">{x.kundeId ? kName.get(x.kundeId) : x.von}</span>
                      {x.dringend && <Chip ton="gefahr"><Zeichen name="warnung" className="h-3.5 w-3.5" />Dringend</Chip>}
                      <Chip ton={STATUS_TON[x.bearbeitung]}>{STATUS_TEXT[x.bearbeitung]}</Chip>
                    </span>
                    {x.betreff && <span className="block truncate text-[15px] text-slate-800">{x.betreff}</span>}
                    <span className="line-clamp-1 text-sm text-slate-500">{decrypt(x.zusammenfassung) ?? decrypt(x.text)?.slice(0, 160)}</span>
                  </span>
                  <span className="shrink-0 whitespace-nowrap text-sm tabular-nums text-slate-500">{zeit(x.empfangenAm)}</span>
                </Link>
              </li>
            ))}
          </ul>
        </div>
      )}
      <Seiten basis="/anfragen" p={p} seite={seite} seiten={seiten} gesamt={gesamt} />
    </>
  );
}
