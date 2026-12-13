# Firmen-VPN für den CRM-Zugang (WireGuard)

Ziel: Das CRM (crm.oz-kaelte.de) ist nur noch für Geräte im Firmen-VPN erreichbar. Die Webseite
(oz-kaelte.de), ihre Formulare und die Eingänge externer Dienste bleiben öffentlich.
Entscheidung von Dorian am 13.12.2026. Umgeschaltet wird erst, wenn sein eigenes Gerät nachweislich über das
VPN ins CRM kommt und er zustimmt.

## Aufbau

- WireGuard läuft direkt auf dem Server (Schnittstelle `wg0`, Netz `10.8.0.0/24`, UDP-Port 51820).
- Auf den Geräten läuft nur CRM-Verkehr durch das VPN (`AllowedIPs` = Server-IP und `10.8.0.1`).
  Alles andere (Internet, Mail, Navi) geht wie gewohnt direkt. Kein eigener DNS-Server nötig.
- Caddy lässt CRM-Seiten nur aus `CRM_ERLAUBTE_NETZE` zu (`.env`, Standard `0.0.0.0/0` = offen).
  Mit Sperre: `CRM_ERLAUBTE_NETZE="10.8.0.0/24"`. Alle anderen bekommen „403 Das CRM ist nur über das
  Firmen-VPN erreichbar“. Offen bleiben `/anfrage`, `/api/gesund`, `/api/cron/*`, `/api/telefon/*`,
  `/api/telematik/*`, `/api/whatsapp`, `/api/csp-bericht` und die statischen Dateien dafür.
- Jedes Gerät hat einen eigenen Schlüssel plus Pre-Shared-Key; ein verlorenes Handy wird einzeln gesperrt.
- Das VPN ersetzt die Anmeldung nicht: Passwort, Zwei-Faktor und alle Rechte gelten weiter.

## Schritte (jeweils nur nach Freigabe)

1. Hetzner Cloud Firewall: eingehend **UDP 51820** erlauben.
2. Auf dem Server: `bash /opt/oz-crm/deploy/vpn-einrichten.sh einrichten`
3. Erstes Gerät (Dorians Laptop oder Handy): `bash deploy/vpn-einrichten.sh geraet dorian-handy`
   → QR-Code mit der WireGuard-App scannen bzw. Datei importieren, danach `… aufraeumen`.
4. VPN am Gerät einschalten, CRM öffnen, Sicherheit › Sicherheitslage: dort muss stehen
   „Ihre Verbindung kommt bereits über das VPN“. Erst dann weiter.
5. `bash deploy/vpn-einrichten.sh sperre-an` (fragt nach JA). Mit VPN anmelden. Klappt es:
   `… sperre-bestaetigen`. Sonst schaltet der Server nach 10 Minuten von selbst zurück.
6. Weitere Geräte für Mitarbeiter: `geraet <name>`; Ausscheiden/Verlust: `entfernen <name>`; Überblick: `liste`.

## Zurück, falls etwas nicht klappt

SSH ist von der Sperre nicht betroffen. Per SSH oder über die Konsole in der Hetzner Cloud:

    bash /opt/oz-crm/deploy/vpn-einrichten.sh sperre-aus

## Hinweise

- Clients: offizielle WireGuard-Apps für Windows, macOS, iOS und Android. Linux mit `wg-quick` braucht für
  diese Konfiguration eine zusätzliche Route zum Server und wird hier nicht vorausgesetzt.
- Die privaten Schlüssel der Geräte liegen nur bis `aufraeumen` auf dem Server.
