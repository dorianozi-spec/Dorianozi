import type { Quelle } from "@prisma/client";
import Link from "next/link";
import { db } from "@/lib/db";
import { requireBenutzer, DARF_BEARBEITEN } from "@/lib/auth";
import { decrypt } from "@/lib/crypto";
import { kundenName } from "@/lib/format";
import { KATEGORIE_TEXT, KATEGORIE_STIL, QUELLE_ICON } from "@/lib/eingang";
import { outlookAktiv } from "@/lib/graph";
import { kiAktiv } from "@/lib/ki";
import { postAbrufen, eingangStatus } from "@/lib/aktionen/eingang";
import { Formular, Absenden } from "@/components/formular";
import { Kopf, Leer } from "@/components/ui";

export const dynamic = "force-dynamic";

const zeit = (d: Date) => d.toLocaleString("de-DE", { timeZone: "Europe/Berlin", day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit" });

export default async function Posteingang({ searchParams }: { searchParams: Promise<{ alle?: string; quelle?: string }> }) {
  const b = await requireBenutzer(DARF_BEARBEITEN);
  const sp = await searchParams;
  const quelle = ["EMAIL", "WHATSAPP", "TELEFON", "MANUELL", "WEBSEITE"].includes(sp.quelle ?? "") ? (sp.quelle as Quelle) : undefined;
  const liste = await db.posteingang.findMany({
    where: { ...(sp.alle ? {} : { status: "NEU" }), ...(quelle ? { quelle } : {}), ...(sp.alle ? {} : { OR: [{ kategorie: null }, { kategorie: { not: "WERBUNG" } }] }) },
    orderBy: [{ dringend: "desc" }, { empfangenAm: "desc" }],
    take: 200,
  });
  const leadsNeu = await db.posteingang.count({ where: { quelle: "WEBSEITE", status: "NEU" } });
  const kunden = await db.kunde.findMany({ where: { id: { in: liste.map((p) => p.kundeId).filter((x): x is string => !!x) } } });
  const kName = new Map(kunden.map((k) => [k.id, kundenName(k)]));
  const outlook = outlookAktiv();
  const tab = (href: string, t: string, aktiv: boolean) => <Link href={href} className={`rounded-full px-3 py-1 text-sm ${aktiv ? "bg-oz-600 text-white" : "bg-flaeche text-slate-600 ring-1 ring-slate-200 hover:bg-slate-50"}`}>{t}</Link>;
  return (
    <>
      <Kopf titel="Posteingang" unter={<>Webseiten-Anfragen, E-Mails, WhatsApp und Telefonnotizen an einem Ort{kiAktiv() ? " – von der KI vorsortiert" : ""}.</>}>
        {outlook && (
          <Formular action={postAbrufen} className="flex flex-wrap items-center gap-2">
            <Absenden className="btn-primaer">✉ E-Mails abrufen</Absenden>
          </Formular>
        )}
      </Kopf>
      {!outlook && b.rolle === "ADMIN" && (
        <div className="mb-4 rounded-lg bg-amber-50 p-3 text-sm text-amber-900">Outlook ist noch nicht verbunden. <Link href="/integrationen" className="font-medium underline">Integrationen ansehen →</Link></div>
      )}
      {quelle === "WEBSEITE" && (
        <div className="mb-4 rounded-lg bg-oz-50 p-3 text-sm text-oz-900">
          Anfragen aus dem Formular Ihrer Webseite. Auf der Webseite einfach einen Knopf „Anfrage stellen“ auf <a href="/anfrage" target="_blank" className="font-medium underline">{process.env.DOMAIN ? `https://${process.env.DOMAIN}` : ""}/anfrage</a> verlinken – oder das Formular der Webseite an <code className="rounded bg-flaeche px-1">/api/anfrage</code> der Webseite senden lassen (der Server leitet intern weiter).
        </div>
      )}
      <div className="mb-4 flex flex-wrap gap-2">
        {tab("/posteingang", "Offen", !sp.alle && !quelle)}
        {tab("/posteingang?quelle=WEBSEITE", `🌐 Leads${leadsNeu ? ` (${leadsNeu})` : ""}`, quelle === "WEBSEITE")}
        {tab("/posteingang?quelle=EMAIL", "✉ E-Mail", quelle === "EMAIL")}
        {tab("/posteingang?quelle=WHATSAPP", "💬 WhatsApp", quelle === "WHATSAPP")}
        {tab("/posteingang?quelle=TELEFON", "📞 Telefon", quelle === "TELEFON")}
        {tab("/posteingang?alle=1", "Alle inkl. erledigt", !!sp.alle)}
      </div>
      {liste.length === 0 ? <Leer>Alles erledigt – keine offenen Nachrichten. 🎉</Leer> : (
        <ul className="divide-y divide-slate-100 overflow-hidden rounded-xl border border-slate-200 bg-flaeche">
          {liste.map((p) => (
            <li key={p.id} className={`flex items-start gap-3 p-4 ${p.status === "ERLEDIGT" ? "opacity-60" : ""}`}>
              <span className="mt-0.5 text-xl" aria-hidden>{QUELLE_ICON[p.quelle]}</span>
              <Link href={`/posteingang/${p.id}`} className="min-w-0 flex-1">
                <div className="flex flex-wrap items-center gap-2">
                  {p.dringend && <span className="rounded-full bg-red-600 px-2 py-0.5 text-xs font-semibold text-white">Dringend</span>}
                  {p.kategorie && <span className={`rounded-full px-2 py-0.5 text-xs font-medium ${KATEGORIE_STIL[p.kategorie] ?? ""}`}>{KATEGORIE_TEXT[p.kategorie] ?? p.kategorie}</span>}
                  <span className="truncate font-medium">{p.kundeId ? kName.get(p.kundeId) : p.von}</span>
                  <span className="ml-auto whitespace-nowrap text-xs text-slate-400">{zeit(p.empfangenAm)}</span>
                </div>
                {p.betreff && <div className="truncate text-sm font-medium text-slate-700">{p.betreff}</div>}
                <div className="line-clamp-2 text-sm text-slate-500">{decrypt(p.zusammenfassung) ?? decrypt(p.text)?.slice(0, 220)}</div>
                {Array.isArray(p.anhaenge) && p.anhaenge.length > 0 && <div className="mt-1 text-xs text-slate-400">📎 {p.anhaenge.length} Anhang/Anhänge</div>}
              </Link>
              {p.status === "NEU" && (
                <form action={eingangStatus.bind(null, p.id, true)}><button className="rounded-lg px-2 py-1 text-sm text-slate-400 hover:bg-emerald-50 hover:text-emerald-700" title="Erledigt">✓</button></form>
              )}
            </li>
          ))}
        </ul>
      )}
    </>
  );
}
