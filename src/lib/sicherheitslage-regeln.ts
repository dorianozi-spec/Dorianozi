// Sicherheitslage (Abschnitt 21 der Produktionsfreigabe): Bewertungsregeln ohne Datenbank und Dateisystem,
// damit jede Regel einzeln getestet werden kann (tests/sicherheitslage.test.ts).
//
// Grundsätze:
//  - Grün (VERIFIED) nur, wenn die Prüfung tatsächlich gelaufen ist und bestanden hat, mit Zeitpunkt.
//  - Fehlt ein Nachweis (z. B. die Status-Datei vom Server), heißt das NOT VERIFIED, nicht FAILED:
//    "noch nicht geprüft" ist etwas anderes als "geprüft und durchgefallen".
//  - Keine Prozentwerte, keine Punktzahlen, keine geschätzten Bewertungen.

export type Status = "VERIFIED" | "FAILED" | "NOT VERIFIED" | "NOT IMPLEMENTED" | "NOT APPLICABLE";
export type Schwere = "CRITICAL" | "HIGH" | "MEDIUM" | "LOW" | "INFORMATIONAL";
export type Quelle = "CRM (live)" | "Backup-Skript" | "Wiederherstellungstest" | "Server-Prüfung" | "Code" | "von außen";

export type Pruefung = {
  id: string;
  bereich: string;
  titel: string;
  status: Status;
  /** Wann wurde das zuletzt tatsächlich geprüft? null = nie bzw. nicht prüfbar */
  zeitpunkt: string | null;
  /** Technischer Nachweis in Worten (Zahlen, Prüfsummen-Ergebnis, Konfigurationswert), keine Geheimnisse */
  nachweis: string;
  risiko: Schwere;
  empfehlung: string;
  quelle: Quelle;
};

export const STATUS_TEXT: Record<Status, string> = {
  VERIFIED: "geprüft, in Ordnung",
  FAILED: "geprüft, nicht in Ordnung",
  "NOT VERIFIED": "nicht geprüft",
  "NOT IMPLEMENTED": "nicht umgesetzt",
  "NOT APPLICABLE": "trifft nicht zu",
};

const STUNDE = 3_600_000;
const TAG = 24 * STUNDE;
export const BACKUP_MAX_STUNDEN = 26;
export const WIEDERHERSTELLUNG_MAX_TAGE = 35;
export const SERVER_PRUEFUNG_MAX_TAGE = 8;

/** Status-Datei eines Server-Skripts (backups/status/*.json). Unbekannte Felder werden ignoriert. */
export type StatusDatei = { zeit?: unknown; ergebnis?: unknown; schritt?: unknown; [k: string]: unknown };

function zeitVon(d: StatusDatei | null): Date | null {
  if (!d || typeof d.zeit !== "string") return null;
  const t = new Date(d.zeit);
  return Number.isNaN(t.getTime()) ? null : t;
}
const zahl = (v: unknown) => (typeof v === "number" && Number.isFinite(v) ? v : null);
const text = (v: unknown) => (typeof v === "string" ? v : null);
const alterText = (ms: number) => (ms < 2 * STUNDE ? `${Math.max(1, Math.round(ms / 60_000))} Minuten` : ms < 2 * TAG ? `${Math.round(ms / STUNDE)} Stunden` : `${Math.round(ms / TAG)} Tagen`);

/** Letztes nächtliches Backup inklusive Prüfung der Kopie auf der Storage Box. */
export function backupBewerten(d: StatusDatei | null, jetzt: Date): Pruefung {
  const basis = { id: "backup", bereich: "Backup", titel: "Nächtliches Backup verschlüsselt auf der Storage Box", risiko: "HIGH" as Schwere, quelle: "Backup-Skript" as Quelle };
  const t = zeitVon(d);
  if (!d || !t) return { ...basis, status: "NOT VERIFIED", zeitpunkt: null, nachweis: "Kein Nachweis vom Backup-Skript (backups/status/backup.json fehlt). Ältere Versionen des Skripts schreiben ihn noch nicht.", empfehlung: "Nach dem Update läuft das Backup nachts um 2:30 Uhr und schreibt den Nachweis. Oder einmal von Hand starten: bash deploy/backup.sh" };
  const alter = jetzt.getTime() - t.getTime();
  if (d.ergebnis !== "ok") return { ...basis, status: "FAILED", zeitpunkt: t.toISOString(), nachweis: `Letzter Lauf vor ${alterText(alter)} abgebrochen beim Schritt „${text(d.schritt) ?? "unbekannt"}“.`, empfehlung: "Protokoll ansehen: tail -50 /var/log/oz-backup.log. Ursache beheben und Backup neu starten." };
  if (alter > BACKUP_MAX_STUNDEN * STUNDE) return { ...basis, status: "FAILED", zeitpunkt: t.toISOString(), nachweis: `Letztes erfolgreiches Backup vor ${alterText(alter)} (erwartet: jede Nacht).`, empfehlung: "Zeitplan prüfen: crontab -l (Zeile mit deploy/backup.sh)." };
  if (d.storageBox !== "gleich") return { ...basis, status: "FAILED", zeitpunkt: t.toISOString(), nachweis: "Kopie auf der Storage Box nicht bestätigt (Prüfsumme fehlt oder weicht ab).", empfehlung: "Verbindung zur Storage Box prüfen und Backup neu starten." };
  const mb = zahl(d.datenbankBytes);
  return { ...basis, status: "VERIFIED", zeitpunkt: t.toISOString(), nachweis: `Vor ${alterText(alter)}: Datenbank${mb !== null ? ` (${(mb / 1_048_576).toFixed(1)} MB verschlüsselt)` : ""} und ${zahl(d.dateienAnzahl) ?? "?"} Dateien gesichert, Kopie auf der Storage Box mit gleicher SHA-256-Prüfsumme, Dauer ${zahl(d.dauerSekunden) ?? "?"} s.`, empfehlung: "Nichts zu tun." };
}

/** Kann ein übernommener Server die Backups lesen? Nur mit öffentlichem Schlüssel nicht. */
export function backupSchluesselBewerten(d: StatusDatei | null): Pruefung {
  const basis = { id: "backup-schluessel", bereich: "Backup", titel: "Backups für den Server selbst unlesbar (öffentlicher Schlüssel)", risiko: "HIGH" as Schwere, quelle: "Backup-Skript" as Quelle };
  const t = zeitVon(d);
  if (!d || !t || d.ergebnis !== "ok") return { ...basis, status: "NOT VERIFIED", zeitpunkt: t?.toISOString() ?? null, nachweis: "Kein erfolgreicher Backup-Lauf mit Nachweis.", empfehlung: "Siehe Prüfung „Nächtliches Backup“." };
  if (d.verschluesselung === "oeffentlicher-schluessel") return { ...basis, status: "VERIFIED", zeitpunkt: t.toISOString(), nachweis: "Backups werden mit einem öffentlichen GPG-Schlüssel verschlüsselt; der geheime Schlüssel liegt nicht auf dem Server.", empfehlung: "Geheimen Schlüssel offline an zwei Orten aufbewahren." };
  return { ...basis, status: "FAILED", zeitpunkt: t.toISOString(), nachweis: "Backups werden mit dem Backup-Passwort aus der .env verschlüsselt. Wer den Server übernimmt, kann damit alle Backups lesen.", empfehlung: "Auf öffentlichen Schlüssel umstellen (docs/sicherheit/BETRIEB.md, Abschnitt „Verschlüsselung: zwei Modi“)." };
}

/** Unveränderliche Kopien: Storage-Box-Snapshots kann der Server nicht löschen. */
export function snapshotsBewerten(d: StatusDatei | null): Pruefung {
  const basis = { id: "backup-snapshots", bereich: "Backup", titel: "Unveränderliche Kopien (Snapshots der Storage Box)", risiko: "HIGH" as Schwere, quelle: "Backup-Skript" as Quelle };
  const t = zeitVon(d);
  const n = zahl(d?.snapshots);
  if (!d || !t || n === null) return { ...basis, status: "NOT VERIFIED", zeitpunkt: t?.toISOString() ?? null, nachweis: "Kein Nachweis (ältere Version des Backup-Skripts oder kein erfolgreicher Lauf).", empfehlung: "In der Hetzner Console bei der Storage Box automatische Snapshots einschalten und „Snapshot-Verzeichnis anzeigen“ aktivieren." };
  if (n > 0) return { ...basis, status: "VERIFIED", zeitpunkt: t.toISOString(), nachweis: `${n} Snapshot(s) auf der Storage Box sichtbar. Der Server kann sie nur lesen, nicht löschen.`, empfehlung: "Nichts zu tun." };
  return { ...basis, status: "FAILED", zeitpunkt: t.toISOString(), nachweis: "Keine Snapshots sichtbar. Ein übernommener Server könnte alle Backups auf der Storage Box löschen.", empfehlung: "In der Hetzner Console automatische Snapshots einschalten (täglich) und „Snapshot-Verzeichnis anzeigen“ aktivieren." };
}

/** Letzter Wiederherstellungstest (deploy/wiederherstellung-test.sh). */
export function wiederherstellungBewerten(d: StatusDatei | null, jetzt: Date): Pruefung {
  const basis = { id: "wiederherstellung", bereich: "Backup", titel: "Wiederherstellungstest (Backup wirklich zurückgespielt)", risiko: "HIGH" as Schwere, quelle: "Wiederherstellungstest" as Quelle };
  const t = zeitVon(d);
  if (!d || !t) return { ...basis, status: "NOT VERIFIED", zeitpunkt: null, nachweis: "Noch kein Wiederherstellungstest mit Nachweis.", empfehlung: "Auf dem Server ausführen: bash /opt/oz-crm/deploy/wiederherstellung-test.sh (verändert die echte Datenbank nicht). Danach monatlich." };
  const alter = jetzt.getTime() - t.getTime();
  if (d.ergebnis !== "ok") return { ...basis, status: "FAILED", zeitpunkt: t.toISOString(), nachweis: `Test vor ${alterText(alter)} fehlgeschlagen: „${text(d.schritt) ?? "unbekannt"}“.`, empfehlung: "Ausgabe des Tests ansehen, Ursache beheben, Test wiederholen. Bis dahin gilt das Backup als nicht verlässlich." };
  if (alter > WIEDERHERSTELLUNG_MAX_TAGE * TAG) return { ...basis, status: "NOT VERIFIED", zeitpunkt: t.toISOString(), nachweis: `Letzter erfolgreicher Test vor ${alterText(alter)}; älter als ${WIEDERHERSTELLUNG_MAX_TAGE} Tage.`, empfehlung: "Test wiederholen (monatlich)." };
  return { ...basis, status: "VERIFIED", zeitpunkt: t.toISOString(), nachweis: `Vor ${alterText(alter)}: ${text(d.backupDatei) ?? "Backup"} in ${zahl(d.wiederherstellungSekunden) ?? "?"} s eingespielt, ${zahl(d.tabellen) ?? "?"} Tabellen, ${zahl(d.zeilen) ?? "?"} Einträge, Schema ${text(d.schema) ?? "?"}, Prüfsumme ${text(d.pruefsumme) ?? "?"}, Protokoll-Kette ${text(d.kette) ?? "?"}, ${zahl(d.dateien) ?? "?"} Dateien im Archiv.`, empfehlung: "Monatlich wiederholen." };
}

/** Ergebnis von deploy/server-pruefen.sh: eine Liste einzelner Prüfpunkte. */
export type ServerPunkt = { id: string; ok: boolean | null; wert: string };
export type ServerDatei = StatusDatei & { punkte?: ServerPunkt[] };

const SERVER_REGELN: { id: string; titel: string; risiko: Schwere; empfehlung: string; fehltStatus?: Status }[] = [
  { id: "ssh-passwort", titel: "SSH: Anmeldung mit Passwort abgeschaltet", risiko: "HIGH", empfehlung: "SSH-Schlüssel einrichten und testen, erst danach PasswordAuthentication no (Anleitung in PRODUCTION_READINESS)." },
  { id: "ssh-root", titel: "SSH: root nur mit Schlüssel", risiko: "HIGH", empfehlung: "PermitRootLogin prohibit-password setzen (nach erfolgreichem Schlüssel-Login)." },
  { id: "ssh-schluessel", titel: "SSH: mindestens ein Schlüssel hinterlegt", risiko: "MEDIUM", empfehlung: "Öffentlichen Schlüssel in /root/.ssh/authorized_keys eintragen." },
  { id: "ports", titel: "Nur erwartete Ports offen (22, 80, 443, VPN)", risiko: "MEDIUM", empfehlung: "Unerwarteten Dienst beenden oder in der Firewall sperren." },
  { id: "updates", titel: "Sicherheitsupdates automatisch, nichts offen", risiko: "MEDIUM", empfehlung: "apt install unattended-upgrades; offene Updates einspielen; bei Bedarf neu starten." },
  { id: "neustart", titel: "Kein Neustart nach Kernel-Update ausstehend", risiko: "LOW", empfehlung: "Server zu einer ruhigen Zeit neu starten." },
  { id: "env-rechte", titel: ".env nur für root lesbar (600)", risiko: "MEDIUM", empfehlung: "chmod 600 /opt/oz-crm/.env" },
  { id: "egress", titel: "Ausgangsfilter: App erreicht nur freigegebene Ziele", risiko: "MEDIUM", empfehlung: "Ausgangsregeln einrichten (vorbereitet, nur nach Freigabe).", fehltStatus: "NOT IMPLEMENTED" },
  { id: "vpn", titel: "VPN (WireGuard) läuft", risiko: "HIGH", empfehlung: "WireGuard einrichten (deploy/vpn-einrichten.sh, nach Freigabe).", fehltStatus: "NOT IMPLEMENTED" },
  { id: "container", titel: "Alle Container laufen und sind gesund", risiko: "MEDIUM", empfehlung: "docker compose ps; Logs des betroffenen Dienstes ansehen." },
  { id: "speicher", titel: "Genug freier Speicher (mind. 15 %)", risiko: "MEDIUM", empfehlung: "Alte Dateien in /root aufräumen, Docker-Images bereinigen (docker image prune)." },
];

export function serverBewerten(d: ServerDatei | null, jetzt: Date): Pruefung[] {
  const t = zeitVon(d);
  const veraltet = !t || jetzt.getTime() - t.getTime() > SERVER_PRUEFUNG_MAX_TAGE * TAG;
  return SERVER_REGELN.map((r) => {
    const p = d?.punkte?.find((x) => x?.id === r.id);
    const basis = { id: `server-${r.id}`, bereich: "Server", titel: r.titel, risiko: r.risiko, quelle: "Server-Prüfung" as Quelle, empfehlung: r.empfehlung };
    if (!d || !t || !p) return { ...basis, status: "NOT VERIFIED" as Status, zeitpunkt: t?.toISOString() ?? null, nachweis: "Keine Server-Prüfung vorhanden (deploy/server-pruefen.sh läuft nach dem Update nachts mit dem Backup)." };
    if (veraltet) return { ...basis, status: "NOT VERIFIED" as Status, zeitpunkt: t.toISOString(), nachweis: `Letzte Server-Prüfung älter als ${SERVER_PRUEFUNG_MAX_TAGE} Tage (Wert damals: ${p.wert}).` };
    const status: Status = p.ok === true ? "VERIFIED" : p.ok === false ? (r.fehltStatus ?? "FAILED") : "NOT VERIFIED";
    return { ...basis, status, zeitpunkt: t.toISOString(), nachweis: String(p.wert ?? "").slice(0, 300), empfehlung: status === "VERIFIED" ? "Nichts zu tun." : r.empfehlung };
  });
}

/** Ketten-Anker aus den Backups gegen die aktuelle Datenbank. */
export type AnkerVergleich = { datei: string; seq: number; hash: string | null; inDb: string | null | undefined };
export function ankerBewerten(vergleiche: AnkerVergleich[], jetzt: Date): Pruefung {
  const basis = { id: "kette-anker", bereich: "Protokoll", titel: "Änderungsprotokoll passt zu den gesicherten Ankern", risiko: "HIGH" as Schwere, quelle: "CRM (live)" as Quelle };
  const mitInhalt = vergleiche.filter((v) => v.seq > 0 && v.hash);
  if (mitInhalt.length === 0) return { ...basis, status: "NOT VERIFIED", zeitpunkt: null, nachweis: "Noch keine Ketten-Anker im Backup (werden nach dem Update jede Nacht geschrieben).", empfehlung: "Nach dem ersten nächtlichen Backup erneut ansehen." };
  const abweichend = mitInhalt.filter((v) => v.inDb !== undefined && v.inDb !== null && v.inDb !== v.hash);
  const gelöscht = mitInhalt.filter((v) => v.inDb === null);
  if (abweichend.length) return { ...basis, status: "FAILED", zeitpunkt: jetzt.toISOString(), nachweis: `${abweichend.length} Anker passen NICHT zur Datenbank (z. B. ${abweichend[0].datei}, Nr. ${abweichend[0].seq}). Das Protokoll wurde nach dem Backup verändert oder neu berechnet.`, empfehlung: "Als Sicherheitsvorfall behandeln: Datenschutz › Vorfälle anlegen, Server-Zugänge prüfen, Anker auf der Storage Box (Snapshots) vergleichen." };
  return { ...basis, status: "VERIFIED", zeitpunkt: jetzt.toISOString(), nachweis: `${mitInhalt.length - gelöscht.length} Anker geprüft, alle passen${gelöscht.length ? `; ${gelöscht.length} betreffen planmäßig gelöschte alte Einträge (> 24 Monate)` : ""}.`, empfehlung: "Nichts zu tun." };
}

/** Letzte Echtheitsprüfung der Protokoll-Kette (nachts im Backup-Lauf oder auf Knopfdruck). */
export type KettenPruefung = { zeit: string; ok: boolean; geprueft: number; letzteSeq: number | null; fehler: number; von: string };
export const KETTE_MAX_TAGE = 8;
export function ketteBewerten(k: KettenPruefung | null, jetzt: Date): Pruefung {
  const basis = { id: "kette", bereich: "Protokoll", titel: "Änderungsprotokoll unverändert (Hash-Kette geprüft)", risiko: "HIGH" as Schwere, quelle: "CRM (live)" as Quelle };
  const t = k ? new Date(k.zeit) : null;
  if (!k || !t || Number.isNaN(t.getTime())) return { ...basis, status: "NOT VERIFIED", zeitpunkt: null, nachweis: "Noch keine Echtheitsprüfung gespeichert.", empfehlung: "Oben „Protokoll-Kette jetzt prüfen“ drücken. Nach dem Update prüft das Backup die Kette jede Nacht." };
  const alter = jetzt.getTime() - t.getTime();
  const wer = k.von === "nacht" ? "nächtlicher Lauf" : "von Hand";
  if (!k.ok) return { ...basis, status: "FAILED", zeitpunkt: t.toISOString(), nachweis: `Prüfung vor ${alterText(alter)} (${wer}): ${k.fehler} Fehler in der Kette. Einträge wurden verändert, entfernt oder eingeschoben.`, empfehlung: "Als Sicherheitsvorfall behandeln: Sicherheit › Änderungsprotokoll › Echtheit prüfen zeigt die Stellen; Datenschutz › Vorfälle anlegen." };
  if (alter > KETTE_MAX_TAGE * TAG) return { ...basis, status: "NOT VERIFIED", zeitpunkt: t.toISOString(), nachweis: `Letzte Prüfung vor ${alterText(alter)}, älter als ${KETTE_MAX_TAGE} Tage.`, empfehlung: "Prüfung wiederholen; nächtliches Backup kontrollieren." };
  return { ...basis, status: "VERIFIED", zeitpunkt: t.toISOString(), nachweis: `Vor ${alterText(alter)} (${wer}): ${k.geprueft} Einträge${k.letzteSeq ? ` bis Nr. ${k.letzteSeq}` : ""} geprüft, keiner verändert, entfernt oder eingeschoben.`, empfehlung: "Nichts zu tun." };
}

/** Häufung fehlgeschlagener Anmeldungen von einem Anschluss (IP-Fingerabdruck) in 24 Stunden. */
export type AnschlussHaeufung = { ipHash: string | null; anzahl: number; konten: number };
export const AUTOMATISIERT_AB = 10;
export function automatisiert(h: AnschlussHaeufung): boolean {
  return h.anzahl >= AUTOMATISIERT_AB || h.konten >= 3;
}

/** Freigabe blockiert, solange ein CRITICAL/HIGH-Punkt nicht VERIFIED ist oder der Wiederherstellungstest fehlt. */
export function freigabe(pruefungen: Pruefung[]): { blockiert: boolean; gruende: Pruefung[] } {
  const gruende = pruefungen.filter((p) =>
    (p.risiko === "CRITICAL" || p.risiko === "HIGH" || p.id === "wiederherstellung") && p.status !== "VERIFIED" && p.status !== "NOT APPLICABLE");
  return { blockiert: gruende.length > 0, gruende };
}

const RANG: Record<Schwere, number> = { CRITICAL: 0, HIGH: 1, MEDIUM: 2, LOW: 3, INFORMATIONAL: 4 };
const STATUS_RANG: Record<Status, number> = { FAILED: 0, "NOT IMPLEMENTED": 1, "NOT VERIFIED": 2, VERIFIED: 3, "NOT APPLICABLE": 4 };
/** Offene Punkte zuerst, dann nach Schwere. */
export function sortieren(p: Pruefung[]): Pruefung[] {
  return [...p].sort((a, b) => STATUS_RANG[a.status] - STATUS_RANG[b.status] || RANG[a.risiko] - RANG[b.risiko] || a.bereich.localeCompare(b.bereich));
}

/** IPv4 in einem Netz (CIDR)? Für den VPN-Nachweis: kommt die aktuelle Anfrage aus dem VPN-Netz? */
export function ipImNetz(ip: string, netz: string): boolean {
  const m = /^(\d{1,3}(?:\.\d{1,3}){3})\/(\d{1,2})$/.exec(netz.trim());
  const zuZahl = (s: string) => s.split(".").reduce((a, o) => (a << 8) + (Number(o) & 255), 0) >>> 0;
  const roh = ip.trim().replace(/^::ffff:/, "");
  if (!m || !/^\d{1,3}(?:\.\d{1,3}){3}$/.test(roh)) return false;
  const bits = Number(m[2]);
  if (bits > 32) return false;
  const maske = bits === 0 ? 0 : (~0 << (32 - bits)) >>> 0;
  return (zuZahl(roh) & maske) === (zuZahl(m[1]) & maske);
}
