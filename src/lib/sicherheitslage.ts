// Sicherheitslage (Sicherheit › Sicherheitslage, nur Chef): sammelt echte Prüfungen aus der laufenden
// Datenbank, der Konfiguration der App und den Nachweis-Dateien der Server-Skripte (backups/status/*.json).
// Bewertet wird in sicherheitslage-regeln.ts (ohne Datenbank, getestet).
// Es werden nur Zahlen, Zeitpunkte, Prüfsummen-Ergebnisse und Konfigurations-Merkmale angezeigt,
// nie Schlüssel, Passwörter, IP-Adressen oder Inhalte von Kundendaten.
import "server-only";
import { readdir, readFile } from "node:fs/promises";
import path from "node:path";
import { db } from "./db";
import { schluesselKennung } from "./crypto";
import { letzteProtokollPruefung } from "./protokoll";
import { DIENSTE, diensteLesen } from "./datenschutz/dienste";
import { aufbewahrungLesen } from "./datenschutz/aufbewahrung";
import {
  ankerBewerten, automatisiert, backupBewerten, backupSchluesselBewerten, ipImNetz, ketteBewerten, serverBewerten, snapshotsBewerten,
  sortieren, wiederherstellungBewerten,
  type AnkerVergleich, type AnschlussHaeufung, type Pruefung, type ServerDatei, type StatusDatei,
} from "./sicherheitslage-regeln";

const BACKUP_DIR = process.env.BACKUP_DIR || "/backups";
export const VPN_NETZ_STANDARD = "10.8.0.0/24";

async function statusDatei<T extends StatusDatei>(name: string): Promise<T | null> {
  try {
    const roh = await readFile(path.join(BACKUP_DIR, "status", name), "utf8");
    if (roh.length > 64_000) return null;
    const j = JSON.parse(roh);
    return j && typeof j === "object" && !Array.isArray(j) ? (j as T) : null;
  } catch {
    return null;
  }
}

async function ankerVergleiche(): Promise<AnkerVergleich[]> {
  let namen: string[];
  try {
    namen = (await readdir(path.join(BACKUP_DIR, "Kettenanker"))).filter((n) => /^anker_\d{4}-\d{2}-\d{2}\.json$/.test(n)).sort().slice(-900);
  } catch {
    return [];
  }
  const anker: { datei: string; seq: number; hash: string | null }[] = [];
  for (const datei of namen) {
    try {
      const j = JSON.parse(await readFile(path.join(BACKUP_DIR, "Kettenanker", datei), "utf8")) as { seq?: unknown; hash?: unknown };
      if (typeof j.seq === "number" && Number.isInteger(j.seq) && j.seq >= 0) anker.push({ datei, seq: j.seq, hash: typeof j.hash === "string" ? j.hash : null });
    } catch {
      anker.push({ datei, seq: 1, hash: "unlesbar" }); // unlesbare Ankerdatei zählt als Abweichung
    }
  }
  const seqs = [...new Set(anker.filter((a) => a.seq > 0).map((a) => a.seq))];
  if (seqs.length === 0) return anker.map((a) => ({ ...a, inDb: undefined }));
  const [zeilen, grenzen] = await Promise.all([
    db.protokoll.findMany({ where: { seq: { in: seqs } }, select: { seq: true, hash: true } }),
    db.protokoll.aggregate({ _min: { seq: true }, _max: { seq: true } }),
  ]);
  const inDb = new Map(zeilen.map((z) => [z.seq!, z.hash]));
  const min = grenzen._min.seq ?? Infinity;
  return anker.map((a) => ({
    ...a,
    // gefunden → Hash; vor dem ältesten Eintrag → planmäßig gelöscht (null); sonst fehlt er mitten in der Kette ("")
    inDb: inDb.has(a.seq) ? (inDb.get(a.seq) ?? "") : a.seq < min ? null : "",
  }));
}

async function liveChecks(jetzt: Date, ip: string | null): Promise<Pruefung[]> {
  const t = jetzt.toISOString();
  const [konten, admins, rolle, trigger, kette, dienste, aufbewahrung, vorfaelle, anfragen] = await Promise.all([
    db.benutzer.findMany({ where: { aktiv: true }, select: { rolle: true, totpAktiv: true, _count: { select: { passkeys: true } } } }),
    db.benutzer.findMany({ where: { aktiv: true, rolle: "ADMIN" }, select: { id: true, totpAktiv: true, _count: { select: { passkeys: true, notfallCodes: { where: { benutztAm: null } } } } } }),
    db.$queryRaw<{ nutzer: string; superuser: boolean | null; besitzer: string | null }[]>`
      SELECT current_user::text AS nutzer,
             (SELECT rolsuper FROM pg_roles WHERE rolname = current_user) AS superuser,
             (SELECT tableowner::text FROM pg_tables WHERE schemaname = current_schema() AND tablename = 'Protokoll') AS besitzer`,
    db.$queryRaw<{ name: string; an: string }[]>`
      SELECT tgname::text AS name, tgenabled::text AS an FROM pg_trigger WHERE tgrelid = to_regclass('"Protokoll"') AND NOT tgisinternal`,
    letzteProtokollPruefung(),
    diensteLesen(),
    aufbewahrungLesen(),
    db.vorfall.findMany({ where: { status: "OFFEN" }, select: { nummer: true, bekanntAm: true, meldungBehoerde: true } }),
    db.datenschutzAnfrage.findMany({ where: { status: { in: ["OFFEN", "IN_BEARBEITUNG"] } }, select: { nummer: true, fristBis: true, verlaengertBis: true } }),
  ]);
  const liste: Pruefung[] = [];

  // Anmeldung: Zwei-Faktor ist im Programm Pflicht (ohne bestätigten zweiten Faktor keine Seite außer Einrichtung)
  const ohne = konten.filter((k) => !k.totpAktiv && k._count.passkeys === 0).length;
  liste.push({ id: "zwei-faktor", bereich: "Anmeldung", titel: "Zwei-Faktor-Anmeldung für alle Konten Pflicht", status: "VERIFIED", zeitpunkt: t, risiko: "HIGH", quelle: "CRM (live)",
    nachweis: `Ohne zweiten Faktor zeigt das CRM keine Seite außer der Einrichtung (alle Rollen; Test anmeldetest). ${konten.length} aktive Konten, davon ${konten.length - ohne} mit eingerichtetem zweiten Faktor${ohne ? `, ${ohne} müssen ihn bei der nächsten Anmeldung einrichten` : ""}.`,
    empfehlung: ohne ? "Konten ohne zweiten Faktor, die niemand mehr nutzt, unter Benutzer & Rollen deaktivieren." : "Nichts zu tun." });

  // Schutz vor Aussperren: jeder Chef hat Notfall-Codes oder einen Passkey als zweiten Weg
  const ohneReserve = admins.filter((a) => a._count.notfallCodes === 0);
  liste.push({ id: "aussperr-schutz", bereich: "Anmeldung", titel: "Chef kann sich auch ohne Handy anmelden (Notfall-Codes)", zeitpunkt: t, risiko: "MEDIUM", quelle: "CRM (live)",
    status: admins.length > 0 && ohneReserve.length === 0 ? "VERIFIED" : "FAILED",
    nachweis: admins.length === 0 ? "Kein aktives Chef-Konto gefunden." : ohneReserve.length === 0
      ? `Alle ${admins.length} Chef-Konten haben unbenutzte Notfall-Codes${admins.some((a) => a._count.passkeys > 0) ? " (zusätzlich Passkey hinterlegt)" : ""}. Letzter Ausweg bleibt das Server-Skript (wird protokolliert).`
      : `${ohneReserve.length} von ${admins.length} Chef-Konten ohne unbenutzte Notfall-Codes. Bei verlorenem Handy hilft dann nur das Server-Skript.`,
    empfehlung: ohneReserve.length === 0 && admins.length > 0 ? "Codes ausgedruckt sicher aufbewahren." : "Sicherheit › Mein Zugang › Notfall-Codes erzeugen, ausdrucken und sicher aufbewahren." });

  // Datenbank-Rolle der App
  const r = rolle[0];
  const superuser = r?.superuser === true;
  const besitzer = !!r && r.besitzer === r.nutzer;
  liste.push({ id: "db-rolle", bereich: "Datenbank", titel: "App arbeitet ohne Datenbank-Administratorrechte", zeitpunkt: t, quelle: "CRM (live)",
    status: !r ? "NOT VERIFIED" : superuser || besitzer ? "FAILED" : "VERIFIED", risiko: superuser ? "HIGH" : "MEDIUM",
    nachweis: !r ? "Abfrage nicht möglich." : superuser
      ? "Die App meldet sich als Datenbank-Superuser an. Wer die App übernimmt, kann damit auch Schutz-Trigger und Protokoll ändern."
      : besitzer ? "Die App ist Besitzer der Tabellen und könnte die Schutz-Trigger des Protokolls abschalten." : "Eigene App-Rolle ohne Superuser- und Besitzerrechte.",
    empfehlung: superuser || besitzer ? "Eigene App-Rolle einrichten (deploy/db-rollen.sh, nur nach Freigabe und Backup); Migrationen laufen dann mit der Besitzer-Rolle." : "Nichts zu tun." });

  // Schutz-Trigger des Protokolls
  const erwartet = ["protokoll_kein_leeren", "protokoll_schutz"];
  const aktiv = erwartet.filter((n) => trigger.some((x) => x.name === n && x.an !== "D"));
  liste.push({ id: "protokoll-trigger", bereich: "Protokoll", titel: "Datenbank verhindert Ändern und Löschen im Protokoll", zeitpunkt: t, risiko: "HIGH", quelle: "CRM (live)",
    status: aktiv.length === erwartet.length ? "VERIFIED" : "FAILED",
    nachweis: aktiv.length === erwartet.length ? "Beide Schutz-Trigger vorhanden und eingeschaltet (kein Ändern, kein Löschen jünger als 24 Monate, kein Leeren)." : `Eingeschaltet: ${aktiv.join(", ") || "keiner"} von ${erwartet.join(", ")}.`,
    empfehlung: aktiv.length === erwartet.length ? "Nichts zu tun." : "Als Sicherheitsvorfall behandeln und Migration 20261213150000_datenschutz erneut prüfen." });

  liste.push(ketteBewerten(kette, jetzt));
  liste.push(ankerBewerten(await ankerVergleiche(), jetzt));

  // Geheimnisse, die die App nicht kennen darf
  const fremd = ["BACKUP_PASSPHRASE", "BACKUP_PASSPHRASE_TEST", "POSTGRES_PASSWORD"].filter((n) => !!process.env[n]?.trim());
  liste.push({ id: "app-geheimnisse", bereich: "Schlüssel", titel: "App kennt weder Backup-Passwort noch Datenbank-Hauptpasswort", zeitpunkt: t, risiko: "MEDIUM", quelle: "CRM (live)",
    status: fremd.length === 0 ? "VERIFIED" : "FAILED",
    nachweis: fremd.length === 0 ? "In der Umgebung der App leer: BACKUP_PASSPHRASE, BACKUP_PASSPHRASE_TEST, POSTGRES_PASSWORD." : `Der App bekannt: ${fremd.join(", ")} (Werte werden hier nicht angezeigt).`,
    empfehlung: fremd.length === 0 ? "Nichts zu tun." : "Update einspielen (docker-compose.yml leert diese Werte für die App)." });

  const tokenOk = (process.env.LEAD_DIENST_TOKEN ?? "").length >= 32;
  liste.push({ id: "dienst-token", bereich: "Webseite", titel: "Webseiten-Formulare nur mit Dienst-Schlüssel", zeitpunkt: t, risiko: "MEDIUM", quelle: "CRM (live)",
    status: tokenOk ? "VERIFIED" : "FAILED",
    nachweis: tokenOk ? "LEAD_DIENST_TOKEN gesetzt (mind. 32 Zeichen). Ohne passenden Schlüssel lehnt das CRM Formulardaten ab; direkt von außen ist der Eingang gesperrt." : "LEAD_DIENST_TOKEN fehlt oder ist zu kurz: das CRM nimmt keine Formulare an.",
    empfehlung: tokenOk ? "Nichts zu tun." : "Schlüssel in .env eintragen (openssl rand -hex 32), danach caddy und app neu starten." });

  const kennung = (() => { try { return schluesselKennung(); } catch { return null; } })();
  const alt = (process.env.DATA_ENCRYPTION_KEYS_ALT ?? "").split(",").map((s) => s.trim()).filter(Boolean).length;
  liste.push({ id: "verschluesselung", bereich: "Schlüssel", titel: "Verschlüsselung sensibler Felder und Dateien (AES-256-GCM)", zeitpunkt: t, risiko: "HIGH", quelle: "CRM (live)",
    status: kennung ? "VERIFIED" : "FAILED",
    nachweis: kennung ? `Aktiver Schlüssel mit Kennung ${kennung.slice(0, 4)}…; ${alt ? `${alt} alte(r) Schlüssel noch zum Lesen hinterlegt` : "keine alten Schlüssel hinterlegt"}.` : "Kein gültiger Datenschlüssel geladen.",
    empfehlung: alt ? "Nach vollständiger Umschlüsselung (Probelauf zeigt 0 offene Werte) alte Schlüssel aus der .env entfernen." : "Nichts zu tun." });
  liste.push({ id: "schluessel-ablage", bereich: "Schlüssel", titel: "Schlüssel getrennt vom Server (Schlüsselverwaltung/HSM)", status: "NOT IMPLEMENTED", zeitpunkt: null, risiko: "MEDIUM", quelle: "Code",
    nachweis: "Datenschlüssel liegen in der Datei .env auf demselben Server (nur für root lesbar). Wer den Server vollständig übernimmt, kann sie lesen.",
    empfehlung: "Für die aktuelle Größe vertretbar, wenn SSH nur mit Schlüssel und Backups mit öffentlichem Schlüssel laufen. Später: externe Schlüsselverwaltung prüfen." });

  // Produktivmodus (sichere Cookies, keine Fehlerdetails)
  const prod = process.env.NODE_ENV === "production";
  liste.push({ id: "produktion", bereich: "Anmeldung", titel: "Produktivmodus: sichere Cookies, keine Fehlerdetails", zeitpunkt: t, risiko: "MEDIUM", quelle: "CRM (live)",
    status: prod ? "VERIFIED" : "FAILED", nachweis: prod ? "NODE_ENV=production: Sitzungs-Cookie __Host- mit Secure und HttpOnly, Fehlermeldungen ohne technische Details." : `NODE_ENV=${process.env.NODE_ENV ?? "leer"}.`,
    empfehlung: prod ? "Nichts zu tun." : "App mit dem Dockerfile bauen (setzt NODE_ENV=production)." });

  // Zugang nur über VPN: dieselbe Einstellung wie am Eingang (Caddy), CRM_ERLAUBTE_NETZE
  const netze = (process.env.CRM_ERLAUBTE_NETZE ?? "0.0.0.0/0").split(/\s+/).filter(Boolean);
  const offen = netze.length === 0 || netze.some((n) => n === "0.0.0.0/0" || n === "::/0");
  const erlaubt = !!ip && netze.some((n) => ipImNetz(ip, n));
  const imVpn = !!ip && ipImNetz(ip, (process.env.VPN_NETZ ?? VPN_NETZ_STANDARD).trim());
  liste.push({ id: "vpn-zugang", bereich: "Netz", titel: "CRM nur über VPN erreichbar (Webseite und Formulare bleiben offen)", zeitpunkt: t, risiko: "HIGH", quelle: "CRM (live)",
    status: offen ? "NOT IMPLEMENTED" : erlaubt ? "VERIFIED" : "FAILED",
    nachweis: !offen
      ? erlaubt ? `Sperre eingeschaltet (erlaubt: ${netze.join(", ")}), und diese Anfrage kam aus einem erlaubten Netz.` : "Sperre ist eingestellt, aber diese Anfrage kam NICHT aus einem erlaubten Netz. Die Regel am Eingang greift nicht."
      : `CRM ist aus dem ganzen Internet erreichbar; Schutz nur durch Passwort, Zwei-Faktor und Anmelde-Bremse.${imVpn ? " Test: Ihre Verbindung kommt bereits über das VPN." : ""}`,
    empfehlung: offen ? "VPN einrichten, eigenes Gerät testen, dann umschalten (Anleitung docs/sicherheit/VPN.md, nur nach Freigabe)." : erlaubt ? "Nichts zu tun." : "Caddy neu starten (docker compose up -d caddy) und CRM_ERLAUBTE_NETZE in der .env prüfen." });

  // Externe Dienste
  const frei = DIENSTE.filter((d) => dienste[d.id]?.freigegeben);
  const ohneVertrag = frei.filter((d) => !dienste[d.id]?.vertragGeprueftAm);
  liste.push({ id: "dienste", bereich: "Datenschutz", titel: "Externe Dienste erhalten Daten nur nach Freigabe", zeitpunkt: t, risiko: "MEDIUM", quelle: "CRM (live)",
    status: ohneVertrag.length ? "FAILED" : "VERIFIED",
    nachweis: `Freigegeben: ${frei.map((d) => d.name).join(", ") || "keiner"}. Alle anderen sind im Programm gesperrt.${ohneVertrag.length ? ` Ohne Vermerk „Vertrag geprüft“: ${ohneVertrag.map((d) => d.name).join(", ")}.` : ""}`,
    empfehlung: ohneVertrag.length ? "Unter Datenschutz › Externe Dienste den Auftragsverarbeitungsvertrag prüfen und vermerken." : "Nichts zu tun." });

  liste.push({ id: "loeschfristen", bereich: "Datenschutz", titel: "Fällige Daten werden automatisch gelöscht", zeitpunkt: t, risiko: "MEDIUM", quelle: "CRM (live)",
    status: aufbewahrung.modus === "automatisch" ? "VERIFIED" : "FAILED",
    nachweis: aufbewahrung.modus === "automatisch" ? `Lösch-Automatik steht auf „automatisch“${aufbewahrung.aus.length ? `, ${aufbewahrung.aus.length} Regel(n) ausgeschaltet` : ""}.` : "Lösch-Automatik steht auf „nur Vorschau“: fällige Daten werden gezählt, aber nicht gelöscht.",
    empfehlung: aufbewahrung.modus === "automatisch" ? "Nichts zu tun." : "Vorschau unter Datenschutz › Löschfristen prüfen, dann auf „automatisch“ stellen." });

  const ueberfaellig = vorfaelle.filter((v) => v.meldungBehoerde === "OFFEN" && jetzt.getTime() - v.bekanntAm.getTime() > 72 * 3_600_000);
  liste.push({ id: "vorfaelle", bereich: "Datenschutz", titel: "Keine Datenpanne über der 72-Stunden-Frist ohne Entscheidung", zeitpunkt: t, risiko: "HIGH", quelle: "CRM (live)",
    status: ueberfaellig.length ? "FAILED" : "VERIFIED",
    nachweis: ueberfaellig.length ? `Vorfall ${ueberfaellig.map((v) => `Nr. ${v.nummer}`).join(", ")}: älter als 72 Stunden, Meldung an die Behörde noch offen.` : `${vorfaelle.length} offene(r) Vorfall/Vorfälle, keiner über der Frist ohne Entscheidung.`,
    empfehlung: ueberfaellig.length ? "Unter Datenschutz › Vorfälle entscheiden: melden (mit Begründung der Verspätung) oder „nicht erforderlich“ begründen." : "Nichts zu tun." });

  const verspaetet = anfragen.filter((a) => (a.verlaengertBis ?? a.fristBis).getTime() < jetzt.getTime());
  liste.push({ id: "anfragen", bereich: "Datenschutz", titel: "Betroffenen-Anfragen innerhalb der Frist", zeitpunkt: t, risiko: "MEDIUM", quelle: "CRM (live)",
    status: verspaetet.length ? "FAILED" : "VERIFIED",
    nachweis: verspaetet.length ? `Frist überschritten: Anfrage ${verspaetet.map((a) => `Nr. ${a.nummer}`).join(", ")}.` : `${anfragen.length} offene Anfrage(n), keine über der Frist.`,
    empfehlung: verspaetet.length ? "Unter Datenschutz › Anfragen sofort beantworten." : "Nichts zu tun." });

  liste.push({ id: "virenpruefung", bereich: "Dokumente", titel: "Virenprüfung hochgeladener Dateien", status: "NOT IMPLEMENTED", zeitpunkt: null, risiko: "MEDIUM", quelle: "Code",
    nachweis: "Uploads werden auf Dateityp (Inhalt, nicht Endung), Größe und Kontingent geprüft, verschlüsselt abgelegt und nur als Download ausgeliefert; Bilder werden von Metadaten befreit. Ein Virenscanner läuft nicht.",
    empfehlung: "ClamAV als eigener Container ohne Internetzugang (Signaturen über einen Update-Container), nach Freigabe." });
  liste.push({ id: "ueberwachung", bereich: "Betrieb", titel: "Ausfall- und Alarm-Überwachung", status: "NOT IMPLEMENTED", zeitpunkt: null, risiko: "MEDIUM", quelle: "Code",
    nachweis: "Es gibt eine Gesundheits-Adresse (/api/gesund) und Container-Prüfungen, aber niemand wird bei Ausfall, fehlgeschlagenem Backup oder beschädigter Kette automatisch benachrichtigt.",
    empfehlung: "Externen Uptime-Dienst (EU) auf https://crm.oz-kaelte.de/api/gesund einrichten; später Mail-Alarm aus dem Backup-Skript." });
  liste.push({ id: "aussen", bereich: "Betrieb", titel: "Prüfung von außen (Sicherheits-Header, TLS, gesperrte Pfade) und privates Repository", status: "NOT VERIFIED", zeitpunkt: null, risiko: "LOW", quelle: "von außen",
    nachweis: "Das CRM kann sich nicht selbst von außen prüfen. Letztes Ergebnis steht im Bericht SECURITY_TEST_RESULTS.",
    empfehlung: "Nach jedem Update vom Laptop: node deploy/sicherheitscheck.mjs. Repository auf GitHub auf „privat“ stellen." });
  return liste;
}

export type Ereignis = { aktion: string; tag: number; woche: number; anschluesse: number; konten: number; zuletzt: Date };
export type Haeufung = AnschlussHaeufung & { automatisiert: boolean };
export type Lage = { pruefungen: Pruefung[]; ereignisse: Ereignis[]; haeufungen: Haeufung[]; gesperrt: number; imVpn: boolean };

/** Sicherheitsereignisse der letzten 7 Tage (Abschnitt 15): nur Anzahlen und Fingerabdrücke, keine IP-Adressen. */
async function ereignisse(jetzt: Date) {
  const seit7 = new Date(jetzt.getTime() - 7 * 86_400_000);
  const seit24 = new Date(jetzt.getTime() - 86_400_000);
  const [zeilen, haeufungen, gesperrt] = await Promise.all([
    db.$queryRaw<{ aktion: string; tag: number; woche: number; anschluesse: number; konten: number; zuletzt: Date }[]>`
      SELECT aktion, count(*) FILTER (WHERE zeitpunkt >= ${seit24})::int AS tag, count(*)::int AS woche,
             count(DISTINCT "ipHash")::int AS anschluesse, count(DISTINCT "benutzerId")::int AS konten, max(zeitpunkt) AS zuletzt
      FROM "Protokoll" WHERE kategorie = 'SICHERHEIT' AND zeitpunkt >= ${seit7}
      GROUP BY aktion ORDER BY woche DESC LIMIT 30`,
    db.$queryRaw<AnschlussHaeufung[]>`
      SELECT "ipHash", count(*)::int AS anzahl, count(DISTINCT "benutzerId")::int AS konten
      FROM "Protokoll" WHERE kategorie = 'SICHERHEIT' AND zeitpunkt >= ${seit24}
        AND aktion IN ('Anmeldung fehlgeschlagen', 'gesperrt', 'Bestätigung fehlgeschlagen', '2FA-Code doppelt benutzt')
      GROUP BY "ipHash" ORDER BY anzahl DESC LIMIT 10`,
    db.benutzer.count({ where: { gesperrtBis: { gt: jetzt } } }),
  ]);
  return { ereignisse: zeilen, haeufungen: haeufungen.map((h) => ({ ...h, automatisiert: automatisiert(h) })), gesperrt };
}

export async function sicherheitslage(opt: { ip: string | null; jetzt?: Date }): Promise<Lage> {
  const jetzt = opt.jetzt ?? new Date();
  const [backup, wiederherstellung, server, live, ev] = await Promise.all([
    statusDatei("backup.json"),
    statusDatei("wiederherstellung.json"),
    statusDatei<ServerDatei>("server.json"),
    liveChecks(jetzt, opt.ip),
    ereignisse(jetzt),
  ]);
  const pruefungen = sortieren([
    backupBewerten(backup, jetzt),
    backupSchluesselBewerten(backup),
    snapshotsBewerten(backup),
    wiederherstellungBewerten(wiederherstellung, jetzt),
    ...serverBewerten(server, jetzt),
    ...live,
  ]);
  const netz = (process.env.VPN_NETZ ?? VPN_NETZ_STANDARD).trim();
  return { pruefungen, ...ev, imVpn: !!opt.ip && ipImNetz(opt.ip, netz) };
}
