import { requireBenutzer, NUR_ADMIN } from "@/lib/auth";
import { kiAktiv, MODELL } from "@/lib/ki";
import { outlookAktiv } from "@/lib/graph";
import { whatsappAktiv, teamNummern } from "@/lib/whatsapp";
import { Kopf } from "@/components/ui";
import { db } from "@/lib/db";
import { lexwareAktiv } from "@/lib/lexware-api";
import { lexwareTesten, lexwareSenden, lexwareZahlungen } from "@/lib/aktionen/lexware";
import { Formular, Absenden } from "@/components/formular";
import { annahmeAusPerEnv, webseitenSchalter } from "@/lib/dienst";
import { webseitenAnnahmeSchalten } from "@/lib/aktionen/webseite";

export const dynamic = "force-dynamic";

type Baustein = { titel: string; icon: string; aktiv: boolean; nutzen: string; variablen: string[]; schritte: string[]; extra?: string; knoepfe?: boolean; schalter?: boolean };

export default async function Integrationen() {
  await requireBenutzer(NUR_ADMIN);
  const domain = process.env.DOMAIN || "crm.oz-kaelte.de";
  const tel = (process.env.TELEFON_WEBHOOK_SECRET ?? "").length >= 16;
  const cron = (process.env.CRON_SECRET ?? "").length >= 16;
  const webDomain = process.env.WEBSEITE_DOMAIN || "oz-kaelte.de";
  const dienstSchluessel = (process.env.LEAD_DIENST_TOKEN ?? "").length >= 32;
  const envAus = annahmeAusPerEnv();
  const schalter = await webseitenSchalter();
  const webAn = dienstSchluessel && !envAus && schalter.annahme !== false;
  const offeneLex = lexwareAktiv()
    ? { rechnungen: await db.beleg.count({ where: { art: { not: "ANGEBOT" }, status: { in: ["OFFEN", "BEZAHLT"] }, lexwareFileId: null, nummer: { not: null } } }), ausgaben: await db.ausgabe.count({ where: { lexwareFileId: null, datei: { not: null } } }) }
    : { rechnungen: 0, ausgaben: 0 };
  const bausteine: Baustein[] = [
    {
      titel: "KI (Claude von Anthropic)", icon: "✨", aktiv: kiAktiv(),
      nutzen: "Rechnungen per Foto auslesen, Angebote aus einer Beschreibung vorschlagen, E-Mails zusammenfassen, WhatsApp-Assistent.",
      variablen: ["ANTHROPIC_API_KEY"],
      schritte: ["Auf console.anthropic.com ein Konto anlegen (Firmen-E-Mail).", "Unter „Billing“ eine Zahlungsart hinterlegen und ein Monatslimit setzen (z. B. 30 €).", "Unter „API Keys“ einen Schlüssel erstellen.", "Den Schlüssel auf dem Server in die Datei .env eintragen (nicht per Chat oder Mail verschicken)."],
      extra: kiAktiv() ? `Modell: ${MODELL}` : undefined,
    },
    {
      titel: "Outlook / Microsoft 365", icon: "✉", aktiv: outlookAktiv(),
      nutzen: "E-Mails an info@… landen sortiert im Posteingang, Rechnungen im Anhang werden automatisch Ausgaben, Antworten direkt aus dem CRM.",
      variablen: ["MS_TENANT_ID", "MS_CLIENT_ID", "MS_CLIENT_SECRET", "MS_POSTFACH", "CRON_SECRET"],
      schritte: ["Microsoft 365 Business Basic oder Standard für oz-kaelte.de buchen und das Postfach (z. B. info@oz-kaelte.de) anlegen.", "Im Microsoft Entra Admin Center: „App-Registrierungen“ → „Neue Registrierung“ (Name: OZ CRM).", "„API-Berechtigungen“ → Microsoft Graph → Anwendungsberechtigungen → Mail.ReadWrite und Mail.Send → „Administratorzustimmung erteilen“.", "„Zertifikate & Geheimnisse“ → neuer geheimer Clientschlüssel.", "Mandanten-ID, Anwendungs-ID und Geheimnis in die .env eintragen.", "Empfohlen: Zugriff der App auf das eine Postfach beschränken (siehe docs/INTEGRATIONEN.md)."],
      extra: outlookAktiv() && !cron ? "Automatischer Abruf: CRON_SECRET fehlt noch – bis dahin per Knopf „E-Mails abrufen“." : undefined,
    },
    {
      titel: "WhatsApp Business", icon: "💬", aktiv: whatsappAktiv(),
      nutzen: "Monteure fragen per WhatsApp: „Was steht morgen an?“ – Kundennachrichten landen im Posteingang.",
      variablen: ["WHATSAPP_TOKEN", "WHATSAPP_PHONE_ID", "WHATSAPP_VERIFY_TOKEN", "WHATSAPP_APP_SECRET", "WHATSAPP_ERLAUBTE_NUMMERN", "WHATSAPP_AUTOANTWORT (optional)"],
      schritte: ["Meta Business-Konto (business.facebook.com) für die Firma anlegen und verifizieren.", "Auf developers.facebook.com eine App vom Typ „Business“ erstellen und „WhatsApp“ hinzufügen.", "Eine eigene Telefonnummer für WhatsApp Business hinterlegen (nicht die private WhatsApp-Nummer).", "Dauerhaften Zugriffstoken über einen System-Benutzer erzeugen.", `Webhook-URL: https://${domain}/api/whatsapp – Verify-Token frei wählen, Feld „messages“ abonnieren.`, "Handynummern der Monteure in WHATSAPP_ERLAUBTE_NUMMERN eintragen (z. B. 4917612345678)."],
      extra: whatsappAktiv() ? `${teamNummern().length} Team-Nummer(n) freigeschaltet.` : undefined,
    },
    {
      titel: "Eigene Rufnummer mit KI-Telefonagent", icon: "📞", aktiv: tel,
      nutzen: "Ein KI-Agent nimmt Anrufe an, fragt Name, Adresse und Anliegen ab – jeder Anruf erscheint als Bon-Karte unter „Anrufe“ (Neu → In Arbeit → Erledigt).",
      variablen: ["TELEFON_WEBHOOK_SECRET"],
      schritte: ["Telefonagent-Dienst wählen: deutsche Stimme, EU-Server, AVV, „Webhook nach Gesprächsende“ (z. B. zeeg oder fonio).", "Gesprächsleitfaden hinterlegen (Vorschlag in docs/INTEGRATIONEN.md).", "Ein langes Zufallswort als TELEFON_WEBHOOK_SECRET in die .env eintragen.", `Im Dienst als Webhook eintragen: https://${domain}/api/telefon/<TELEFON_WEBHOOK_SECRET>`, "Ohne KI-Agent: sipgate team mit derselben URL → verpasste Anrufe werden automatisch zu Bons."],
    },
    {
      titel: "Firmen-Webseite (Anfragen & Bewerbungen)", icon: "🌐", aktiv: webAn,
      nutzen: "Anfragen von oz-kaelte.de landen im Posteingang unter „Leads“ (24-Stunden-Uhr), Bewerbungen unter Verwaltung → Bewerbungen (nur für Sie).",
      variablen: ["LEAD_DIENST_TOKEN", "WEBSEITEN_ANNAHME (optional)"],
      schritte: [
        "Die Webseite liegt im Ordner webseite/ und läuft auf demselben Server (Anleitung: docs/WEBSEITE.md).",
        "LEAD_DIENST_TOKEN in der .env: ein langes Zufallswort (mind. 32 Zeichen, z. B. openssl rand -hex 32). Nur der Server kennt es, nie der Browser.",
        "Danach caddy und app neu starten: docker compose up -d caddy app",
      ],
      extra: !dienstSchluessel
        ? "LEAD_DIENST_TOKEN fehlt in der .env: Formulare der Webseite werden abgewiesen."
        : envAus
          ? "Not-Aus in der .env aktiv (WEBSEITEN_ANNAHME=\"aus\"): Formulare werden abgewiesen."
          : `Formulare senden an https://${webDomain}/api/anfrage und https://${webDomain}/api/bewerbung. Der Server leitet intern weiter; von außen kann darüber nur eine neue Anfrage angelegt werden.`,
      schalter: dienstSchluessel && !envAus,
    },
    {
      titel: "Lexware Office", icon: "📒", aktiv: lexwareAktiv(),
      nutzen: "Kunden, fertige Rechnungen und Eingangsbelege automatisch an Lexware Office senden; bezahlte Rechnungen kommen als „bezahlt“ zurück. Ohne Schlüssel: monatlicher ZIP-Export unter Finanzen → Ausgaben.",
      variablen: ["LEXWARE_API_KEY"],
      schritte: ["In Lexware Office anmelden → Einstellungen → Erweiterungen → „Public API“.", "Neuen API-Schlüssel erzeugen und kopieren (nur einmal sichtbar).", "Als LEXWARE_API_KEY in die .env eintragen und neu starten.", "Hier „Verbindung testen“ klicken."],
      extra: lexwareAktiv() ? `${offeneLex.rechnungen} Rechnungen und ${offeneLex.ausgaben} Eingangsbelege noch nicht übertragen.` : undefined,
      knoepfe: lexwareAktiv(),
    },
    {
      titel: "GPS-Tracker & UTA-Tankkarte", icon: "🛰", aktiv: (process.env.TELEMATIK_WEBHOOK_SECRET ?? "").length >= 16,
      nutzen: "Fahrten außerhalb der Arbeitszeit werden am Fahrzeug erfasst, Tankvorgänge der UTA-Karte automatisch geprüft (privates Tanken fällt auf). Nur der Chef sieht die Daten, Löschung automatisch.",
      variablen: ["TELEMATIK_WEBHOOK_SECRET"],
      schritte: ["Mitarbeiter vorher schriftlich informieren (Vorlage unter Fahrzeuge → Fahrten & Tanken).", "Tracker einbauen und im Tracker-Portal die Weiterleitung auf die Adresse unten stellen.", "Geräte-ID und UTA-Kartennummer beim Fahrzeug eintragen.", "UTA-Transaktionen als CSV unter Fahrzeuge → Fahrten & Tanken hochladen."],
      extra: `Weiterleitungs-Adresse: https://${domain}/api/telematik/<TELEMATIK_WEBHOOK_SECRET>`,
    },
  ];
  return (
    <>
      <Kopf titel="Integrationen" unter="Zusatzfunktionen, die eigene Zugänge brauchen. Alles ist freiwillig – das CRM funktioniert auch ohne." />
      <div className="mb-6 rounded-lg bg-slate-50 p-4 text-sm text-slate-600">
        Zugangsdaten gehören <b>nur</b> in die Datei <code className="rounded bg-flaeche px-1">/opt/oz-crm/.env</code> auf dem Server – niemals in E-Mails oder Chats. Danach einmal neu starten: <code className="rounded bg-flaeche px-1">cd /opt/oz-crm && docker compose up -d</code>
      </div>
      <div className="grid gap-4 lg:grid-cols-2">
        {bausteine.map((x) => (
          <section key={x.titel} className="karte">
            <div className="mb-2 flex items-center gap-2">
              <span className="text-2xl" aria-hidden>{x.icon}</span>
              <h2 className="text-lg font-semibold">{x.titel}</h2>
              <span className={`ml-auto rounded-full px-2.5 py-0.5 text-xs font-medium ${x.aktiv ? "bg-emerald-100 text-emerald-800" : "bg-slate-100 text-slate-600"}`}>{x.aktiv ? "✓ aktiv" : "nicht eingerichtet"}</span>
            </div>
            <p className="mb-3 text-sm text-slate-600">{x.nutzen}</p>
            {x.extra && <p className="mb-3 text-sm text-oz-700">{x.extra}</p>}
            {x.knoepfe && (
              <div className="mb-3 flex flex-wrap gap-2">
                <Formular action={lexwareTesten} className="contents"><Absenden className="btn-zweit text-sm">Verbindung testen</Absenden></Formular>
                <Formular action={lexwareSenden} className="contents"><Absenden className="btn-primaer text-sm">Jetzt übertragen</Absenden></Formular>
                <Formular action={lexwareZahlungen} className="contents"><Absenden className="btn-zweit text-sm">Zahlungen abgleichen</Absenden></Formular>
              </div>
            )}
            {x.schalter && (
              <Formular action={webseitenAnnahmeSchalten} className="mb-3 flex flex-wrap items-center gap-2">
                <input type="hidden" name="an" value={schalter.annahme === false ? "1" : "0"} />
                <span className="text-sm">{schalter.annahme === false ? "Not-Aus aktiv: Die Webseite nimmt nichts an." : "Die Webseite nimmt Anfragen und Bewerbungen an."}</span>
                <Absenden className={schalter.annahme === false ? "btn-primaer text-sm" : "btn-zweit text-sm"}>{schalter.annahme === false ? "Wieder einschalten" : "Not-Aus: Annahme stoppen"}</Absenden>
              </Formular>
            )}
            {!x.aktiv && !x.schalter && (
              <>
                <ol className="mb-3 list-decimal space-y-1 pl-5 text-sm">{x.schritte.map((s) => <li key={s}>{s}</li>)}</ol>
                {x.variablen.length > 0 && <div className="flex flex-wrap gap-1">{x.variablen.map((v) => <code key={v} className="rounded bg-slate-100 px-1.5 py-0.5 text-xs">{v}</code>)}</div>}
              </>
            )}
          </section>
        ))}
      </div>
    </>
  );
}
