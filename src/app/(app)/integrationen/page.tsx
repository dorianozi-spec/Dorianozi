import { requireBenutzer, NUR_ADMIN } from "@/lib/auth";
import { outlookAktiv } from "@/lib/graph";
import { threemaAktiv, teamIds } from "@/lib/threema";
import { kiEuAktiv, kiUrl } from "@/lib/assistent/ki-eu";
import { chefId } from "@/lib/assistent/melden";
import { oeffentlicherSchluessel, privatSchluessel } from "@/lib/threema-krypto";
import { Kopf } from "@/components/ui";
import { Formular, Absenden } from "@/components/formular";
import { annahmeAusPerEnv, webseitenSchalter } from "@/lib/dienst";
import Link from "next/link";
import { Zeichen, type ZeichenName } from "@/components/symbole";

export const dynamic = "force-dynamic";

type Baustein = { titel: string; icon: ZeichenName; aktiv: boolean; nutzen: string; variablen: string[]; schritte: string[]; extra?: string; schalter?: boolean };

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
  const bausteine: Baustein[] = [
    {
      titel: "Outlook / Microsoft 365", icon: "mail", aktiv: outlookAktiv(),
      nutzen: "E-Mails an info@… landen unter Anfragen, Anhänge lassen sich als Eingangsrechnung übernehmen, Antworten direkt aus dem CRM.",
      variablen: ["MS_TENANT_ID", "MS_CLIENT_ID", "MS_CLIENT_SECRET", "MS_POSTFACH", "CRON_SECRET"],
      schritte: ["Microsoft 365 Business Basic oder Standard für oz-kaelte.de buchen und das Postfach (z. B. info@oz-kaelte.de) anlegen.", "Im Microsoft Entra Admin Center: „App-Registrierungen“ → „Neue Registrierung“ (Name: OZ CRM).", "„API-Berechtigungen“ → Microsoft Graph → Anwendungsberechtigungen → Mail.ReadWrite und Mail.Send → „Administratorzustimmung erteilen“.", "„Zertifikate & Geheimnisse“ → neuer geheimer Clientschlüssel.", "Mandanten-ID, Anwendungs-ID und Geheimnis in die .env eintragen.", "Empfohlen: Zugriff der App auf das eine Postfach beschränken (siehe docs/INTEGRATIONEN.md)."],
      extra: outlookAktiv() && !cron ? "Automatischer Abruf: CRON_SECRET fehlt noch – bis dahin per Knopf „E-Mails abrufen“." : undefined,
    },
    {
      titel: "Threema (statt WhatsApp)", icon: "chat", aktiv: threemaAktiv(),
      nutzen: "Kunden schreiben an die Threema-ID der Firma, die Nachricht landet unter Anfragen und Sie antworten direkt aus dem CRM. Mitarbeiter brauchen kein Threema. Alles Ende-zu-Ende verschlüsselt, Server in der Schweiz – keine Daten in die USA.",
      variablen: ["THREEMA_ID", "THREEMA_SECRET", "THREEMA_PRIVATE_KEY", "THREEMA_AUTOANTWORT (optional)", "THREEMA_TEAM_IDS (optional)"],
      schritte: [
        "Auf gateway.threema.ch ein Konto anlegen und eine Gateway-ID im Modus „Ende-zu-Ende“ beantragen (beginnt mit *, z. B. *OZKAELT). Credits für den Versand kaufen.",
        "Auf dem Server das Schlüsselpaar erzeugen (Anleitung in docs/INTEGRATIONEN.md). Den öffentlichen Schlüssel bei Threema hinterlegen, den privaten nur in die .env.",
        `Im Threema-Gateway-Bereich als Rückruf-Adresse eintragen: https://${domain}/api/threema`,
        "THREEMA_ID, THREEMA_SECRET (API-Geheimnis) und THREEMA_PRIVATE_KEY in die .env eintragen. THREEMA_TEAM_IDS bleibt leer (nur nötig, falls ein Mitarbeiter doch Threema nutzt).",
        "Unter Datenschutz › Dienste „Threema“ freigeben (Auftragsverarbeitungsvertrag mit Threema abschließen).",
      ],
      extra: threemaAktiv() ? `ID ${process.env.THREEMA_ID}${teamIds().length ? ` · ${teamIds().length} Team-ID(s)` : ""} · öffentlicher Schlüssel ${oeffentlicherSchluessel(privatSchluessel(process.env.THREEMA_PRIVATE_KEY)!).slice(0, 16)}…` : undefined,
    },
    {
      titel: "KI-Assistent für den Chef (über Threema)", icon: "chat", aktiv: threemaAktiv() && kiEuAktiv() && !!chefId(),
      nutzen: "Sie schreiben dem CRM per Threema wie einer Büro-Mitarbeiterin: „Wer hat angerufen?“, „Was ist offen?“, „Antworte Herrn X, dass …“. Sie bekommen Meldungen zu neuen Anrufen, Anfragen und Eingangsrechnungen und morgens einen Überblick. Senden, Freigeben und Abhaken passiert erst nach Ihrem „JA“. Die KI läuft in Deutschland (IONOS) oder später auf dem eigenen Server – Adressen in den USA sind im Code gesperrt.",
      variablen: ["KI_API_KEY", "KI_MODELL", "KI_API_URL (optional)", "KI_ERLAUBTE_HOSTS (optional)", "THREEMA_CHEF_ID", "THREEMA_CHEF_EMAIL"],
      schritte: [
        "Threema (oben) einrichten.",
        "Bei IONOS den „AI Model Hub“ buchen, einen API-Schlüssel erzeugen und den Auftragsverarbeitungsvertrag abschließen.",
        "Ein Modell mit Werkzeug-Unterstützung wählen (Liste: docs/INTEGRATIONEN.md) und KI_MODELL sowie KI_API_KEY in die .env eintragen.",
        "THREEMA_CHEF_ID = Ihre private Threema-ID (8 Zeichen), THREEMA_CHEF_EMAIL = Ihre Anmelde-E-Mail im CRM (darunter erscheinen die Änderungen im Protokoll).",
        "Unter Datenschutz › Dienste „KI-Assistent (EU)“ freigeben.",
        `Morgenüberblick: Cronjob um 7 Uhr auf https://${domain}/api/cron/morgen (siehe docs/INTEGRATIONEN.md).`,
      ],
      extra: kiEuAktiv() ? `KI: ${new URL(kiUrl()).hostname} · Modell ${process.env.KI_MODELL}` : process.env.KI_API_KEY ? "KI-Adresse ist nicht erlaubt (nur deutsche bzw. eigene Server)." : undefined,
    },
    {
      titel: "Eigene Rufnummer mit KI-Telefonagent", icon: "telefon", aktiv: tel,
      nutzen: "Anrufe (z. B. verpasste Anrufe über sipgate oder ein Telefonagent) erscheinen als Bon-Karte unter „Anrufe“ (Neu → In Arbeit → Erledigt).",
      variablen: ["TELEFON_WEBHOOK_SECRET"],
      schritte: ["Telefonagent-Dienst wählen: deutsche Stimme, EU-Server, AVV, „Webhook nach Gesprächsende“ (z. B. zeeg oder fonio).", "Gesprächsleitfaden hinterlegen (Vorschlag in docs/INTEGRATIONEN.md).", "Ein langes Zufallswort als TELEFON_WEBHOOK_SECRET in die .env eintragen.", `Im Dienst als Webhook eintragen: https://${domain}/api/telefon/<TELEFON_WEBHOOK_SECRET>`, "Ohne KI-Agent: sipgate team mit derselben URL → verpasste Anrufe werden automatisch zu Bons."],
    },
    {
      titel: "Firmen-Webseite (Anfragen & Bewerbungen)", icon: "web", aktiv: webAn,
      nutzen: "Anfragen von oz-kaelte.de landen unter Anfragen (Status „Neu“, 24-Stunden-Ziel), Bewerbungen unter Planung › Bewerbungen (nur für Sie).",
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
      titel: "GPS-Tracker & UTA-Tankkarte", icon: "ort", aktiv: (process.env.TELEMATIK_WEBHOOK_SECRET ?? "").length >= 16,
      nutzen: "Fahrten außerhalb der Arbeitszeit werden am Fahrzeug erfasst, Tankvorgänge der UTA-Karte automatisch geprüft (privates Tanken fällt auf). Nur der Chef sieht die Daten, Löschung automatisch.",
      variablen: ["TELEMATIK_WEBHOOK_SECRET"],
      schritte: ["Mitarbeiter vorher schriftlich informieren (Vorlage unter Fahrzeuge → Fahrten & Tanken).", "Tracker einbauen und im Tracker-Portal die Weiterleitung auf die Adresse unten stellen.", "Geräte-ID und UTA-Kartennummer beim Fahrzeug eintragen.", "UTA-Transaktionen als CSV unter Fahrzeuge → Fahrten & Tanken hochladen."],
      extra: `Weiterleitungs-Adresse: https://${domain}/api/telematik/<TELEMATIK_WEBHOOK_SECRET>`,
    },
  ];
  return (
    <>
      <Kopf titel="Integrationen" unter="Zusatzfunktionen, die eigene Zugänge brauchen. Alles ist freiwillig – das CRM funktioniert auch ohne." />
      <div className="hinweis-info mb-6 text-sm">
        Zugangsdaten gehören <b>nur</b> in die Datei <code className="rounded bg-flaeche px-1">/opt/oz-crm/.env</code> auf dem Server – niemals in E-Mails oder Chats. Danach einmal neu starten: <code className="rounded bg-flaeche px-1">cd /opt/oz-crm && docker compose up -d</code>
      </div>
      <div className="grid items-start gap-4 lg:grid-cols-2">
        {bausteine.map((x) => (
          <section key={x.titel} className="karte">
            <div className="mb-2 flex items-center gap-2">
              <Zeichen name={x.icon} className="h-6 w-6 shrink-0 text-oz-700" />
              <h2 className="text-lg font-bold">{x.titel}</h2>
              <span className={`ml-auto ${x.aktiv ? "chip-ok" : "chip-neutral"}`}>{x.aktiv ? "Aktiv" : "Nicht eingerichtet"}</span>
            </div>
            <p className="mb-3 text-sm text-slate-600">{x.nutzen}</p>
            {x.extra && <p className="mb-3 text-sm text-oz-700 [overflow-wrap:anywhere]">{x.extra}</p>}
            {x.schalter && (
              <p className="mb-3 text-sm">{schalter.annahme === false ? "Not-Aus aktiv: Die Webseite nimmt nichts an." : "Die Webseite nimmt Anfragen und Bewerbungen an."} <Link href="/sicherheit/webseite" className="font-semibold text-oz-700 hover:underline">Not-Aus unter Sicherheit › Webseiten-Annahme</Link></p>
            )}
            {!x.aktiv && !x.schalter && (
              <>
                <ol className="mb-3 list-decimal space-y-1 pl-5 text-sm [overflow-wrap:anywhere]">{x.schritte.map((s) => <li key={s}>{s}</li>)}</ol>
                {x.variablen.length > 0 && <div className="flex flex-wrap gap-1">{x.variablen.map((v) => <code key={v} className="rounded bg-slate-100 px-1.5 py-0.5 text-xs">{v}</code>)}</div>}
              </>
            )}
          </section>
        ))}
      </div>
    </>
  );
}
