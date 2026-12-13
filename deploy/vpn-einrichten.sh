#!/usr/bin/env bash
# Firmen-VPN (WireGuard) für den Zugang zum CRM. Anleitung: docs/sicherheit/VPN.md
#
#   bash deploy/vpn-einrichten.sh einrichten           # einmalig: WireGuard installieren, Server-Schlüssel, wg0 starten
#   bash deploy/vpn-einrichten.sh geraet <name>        # neues Gerät: zeigt QR-Code (Handy) und Datei (Laptop)
#   bash deploy/vpn-einrichten.sh liste                # Geräte und letzte Verbindung
#   bash deploy/vpn-einrichten.sh entfernen <name>     # Gerät sperren (z. B. Handy verloren, Mitarbeiter weg)
#   bash deploy/vpn-einrichten.sh aufraeumen           # Geräte-Dateien mit privaten Schlüsseln vom Server löschen
#   bash deploy/vpn-einrichten.sh sperre-an            # CRM nur noch über VPN (mit automatischem Zurückschalten)
#   bash deploy/vpn-einrichten.sh sperre-bestaetigen   # nach erfolgreichem Test: Zurückschalten abbrechen
#   bash deploy/vpn-einrichten.sh sperre-aus           # CRM wieder aus dem ganzen Internet erreichbar
#
# Schutz vor Aussperren:
#  - SSH (Port 22) ist von der Sperre nicht betroffen. Zurückschalten geht immer per SSH oder über die
#    Konsole in der Hetzner Cloud: bash /opt/oz-crm/deploy/vpn-einrichten.sh sperre-aus
#  - "sperre-an" verlangt, dass ein Gerät in den letzten 3 Minuten über das VPN verbunden war, und schaltet
#    nach 10 Minuten automatisch zurück, wenn nicht "sperre-bestaetigen" kommt.
#  - Webseite, Formulare und Eingänge externer Dienste bleiben immer offen (deploy/Caddyfile).
#
# Voraussetzung: In der Hetzner Cloud Firewall eingehend UDP 51820 erlauben (Änderung nur nach Freigabe).
set -euo pipefail
umask 077

cd "$(dirname "$0")/.."
WG=/etc/wireguard
CONF="$WG/wg0.conf"
NETZ_PREFIX="10.8.0"
VPN_NETZ="${NETZ_PREFIX}.0/24"
PORT=51820
GERAETE_DIR=/root/vpn-geraete
RUECKFALL_MINUTEN=10

fehler() { echo "✗ $*" >&2; exit 1; }
[ "$(id -u)" -eq 0 ] || fehler "Bitte als root ausführen."

server_ip() {
  if [ -n "${VPN_SERVER_IP:-}" ]; then echo "$VPN_SERVER_IP"; return; fi
  ip -4 route get 1.1.1.1 2>/dev/null | awk '{for(i=1;i<=NF;i++) if($i=="src"){print $(i+1); exit}}'
}

env_setzen() { # $1 Name, $2 Wert (in .env ersetzen oder anhängen)
  cp -p .env ".env.vor-vpn-$(date +%Y%m%d-%H%M%S)"
  if grep -q "^$1=" .env; then sed -i "s|^$1=.*|$1=\"$2\"|" .env; else printf '%s="%s"\n' "$1" "$2" >> .env; fi
}

neu_starten() {
  echo "→ Caddy und App mit neuer Einstellung starten …"
  docker compose up -d caddy app
  bash deploy/server-pruefen.sh > /dev/null 2>&1 || true
}

case "${1:-}" in
  einrichten)
    if [ -f "$CONF" ]; then echo "WireGuard ist schon eingerichtet ($CONF)."; exit 0; fi
    echo "→ WireGuard installieren …"
    apt-get update -q && DEBIAN_FRONTEND=noninteractive apt-get install -y -q wireguard-tools qrencode
    install -d -m 700 "$WG"
    wg genkey > "$WG/server.key"
    wg pubkey < "$WG/server.key" > "$WG/server.pub"
    chmod 600 "$WG/server.key"
    cat > "$CONF" <<EOF
# OZ CRM Firmen-VPN. Geräte werden mit deploy/vpn-einrichten.sh geraet <name> hinzugefügt.
[Interface]
Address = ${NETZ_PREFIX}.1/24
ListenPort = ${PORT}
PrivateKey = $(cat "$WG/server.key")
EOF
    chmod 600 "$CONF"
    systemctl enable --now wg-quick@wg0
    echo "✓ VPN läuft auf UDP ${PORT}. Nächster Schritt: Gerät hinzufügen (geraet <name>)."
    echo "  Nicht vergessen: In der Hetzner Cloud Firewall eingehend UDP ${PORT} erlauben."
    ;;

  geraet)
    NAME="${2:-}"
    [[ "$NAME" =~ ^[A-Za-z0-9_-]{2,32}$ ]] || fehler "Name: 2–32 Zeichen, nur Buchstaben, Ziffern, - und _ (z. B. dorian-laptop)."
    [ -f "$CONF" ] || fehler "Erst einrichten: bash deploy/vpn-einrichten.sh einrichten"
    grep -q "^# Gerät: ${NAME}$" "$CONF" && fehler "Gerät ${NAME} gibt es schon."
    NR=2
    while grep -q "AllowedIPs = ${NETZ_PREFIX}.${NR}/32" "$CONF"; do NR=$((NR + 1)); done
    [ "$NR" -le 254 ] || fehler "Kein freier Platz im VPN-Netz."
    SERVER_IP=$(server_ip); [ -n "$SERVER_IP" ] || fehler "Öffentliche IP des Servers nicht ermittelt (VPN_SERVER_IP setzen)."
    PRIV=$(wg genkey); PUB=$(wg pubkey <<<"$PRIV"); PSK=$(wg genpsk)
    printf '%s' "$PSK" > "$WG/psk-${NAME}"; chmod 600 "$WG/psk-${NAME}"
    cat >> "$CONF" <<EOF

# Gerät: ${NAME}
[Peer]
PublicKey = ${PUB}
PresharedKey = $(cat "$WG/psk-${NAME}")
AllowedIPs = ${NETZ_PREFIX}.${NR}/32
EOF
    wg set wg0 peer "$PUB" preshared-key "$WG/psk-${NAME}" allowed-ips "${NETZ_PREFIX}.${NR}/32"
    rm -f "$WG/psk-${NAME}"
    install -d -m 700 "$GERAETE_DIR"
    # Nur CRM-Verkehr läuft durchs VPN (Server-IP und VPN-Netz), alles andere wie gewohnt direkt ins Internet.
    cat > "$GERAETE_DIR/${NAME}.conf" <<EOF
[Interface]
PrivateKey = ${PRIV}
Address = ${NETZ_PREFIX}.${NR}/32

[Peer]
PublicKey = $(cat "$WG/server.pub")
PresharedKey = ${PSK}
Endpoint = ${SERVER_IP}:${PORT}
AllowedIPs = ${NETZ_PREFIX}.1/32, ${SERVER_IP}/32
PersistentKeepalive = 25
EOF
    chmod 600 "$GERAETE_DIR/${NAME}.conf"
    echo "✓ Gerät ${NAME} angelegt (VPN-Adresse ${NETZ_PREFIX}.${NR})."
    echo
    echo "Handy: WireGuard-App → + → QR-Code scannen:"
    qrencode -t ansiutf8 < "$GERAETE_DIR/${NAME}.conf"
    echo
    echo "Laptop: Datei holen (in cmd auf dem Laptop):  scp root@${SERVER_IP}:${GERAETE_DIR}/${NAME}.conf ."
    echo "        dann WireGuard-App → Tunnel aus Datei importieren."
    echo "Danach die Datei vom Server löschen:  bash deploy/vpn-einrichten.sh aufraeumen"
    ;;

  liste)
    [ -f "$CONF" ] || fehler "VPN ist nicht eingerichtet."
    declare -A ZULETZT=()
    while read -r pub ts; do ZULETZT[$pub]=$ts; done < <(wg show wg0 latest-handshakes 2>/dev/null)
    awk '/^# Gerät: /{name=$3} /^PublicKey = /{print name, $3} ' "$CONF" | while read -r name pub; do
      ts="${ZULETZT[$pub]:-0}"
      if [ "$ts" -gt 0 ]; then wann="zuletzt verbunden $(date -d "@$ts" '+%d.%m.%Y %H:%M')"; else wann="noch nie verbunden"; fi
      echo "  ${name}: ${wann}"
    done
    ;;

  entfernen)
    NAME="${2:-}"
    [[ "$NAME" =~ ^[A-Za-z0-9_-]{2,32}$ ]] || fehler "Name fehlt."
    PUB=$(awk -v n="# Gerät: ${NAME}" '$0==n{f=1;next} f && /^PublicKey = /{print $3; exit}' "$CONF")
    [ -n "$PUB" ] || fehler "Gerät ${NAME} nicht gefunden."
    wg set wg0 peer "$PUB" remove
    cp -p "$CONF" "$CONF.vor-entfernen-$(date +%Y%m%d-%H%M%S)"
    # Der Block eines Geräts reicht bis zum nächsten "# Gerät:" bzw. bis zum Dateiende
    awk -v n="# Gerät: ${NAME}" '$0==n{skip=1;next} skip && /^# Gerät: /{skip=0} !skip' "$CONF" > "$CONF.neu"
    chmod 600 "$CONF.neu" && mv "$CONF.neu" "$CONF"
    rm -f "$GERAETE_DIR/${NAME}.conf"
    echo "✓ Gerät ${NAME} gesperrt. Es kommt ab sofort nicht mehr ins VPN."
    ;;

  aufraeumen)
    rm -f "$GERAETE_DIR"/*.conf
    echo "✓ Geräte-Dateien gelöscht. (Die Geräte bleiben freigeschaltet.)"
    ;;

  sperre-an)
    [ -f "$CONF" ] || fehler "VPN ist nicht eingerichtet."
    JETZT=$(date +%s); FRISCH=0
    while read -r _ ts; do if [ "$ts" -gt $((JETZT - 180)) ]; then FRISCH=$((FRISCH + 1)); fi; done < <(wg show wg0 latest-handshakes)
    [ "$FRISCH" -gt 0 ] || fehler "Kein Gerät war in den letzten 3 Minuten über das VPN verbunden. Erst VPN am eigenen Gerät einschalten und im CRM unter Sicherheit › Sicherheitslage prüfen: „Ihre Verbindung kommt bereits über das VPN“."
    echo "Danach ist das CRM nur noch über das VPN erreichbar. Webseite und Formulare bleiben offen."
    echo "Ohne Bestätigung schaltet der Server nach ${RUECKFALL_MINUTEN} Minuten automatisch zurück."
    read -r -p "Zum Einschalten JA eingeben: " ANTWORT
    [ "$ANTWORT" = "JA" ] || fehler "Abgebrochen, nichts geändert."
    systemctl stop oz-vpn-rueckfall.timer oz-vpn-rueckfall.service 2>/dev/null || true
    systemctl reset-failed oz-vpn-rueckfall.timer oz-vpn-rueckfall.service 2>/dev/null || true
    systemd-run --quiet --unit=oz-vpn-rueckfall --on-active="${RUECKFALL_MINUTEN}min" /bin/bash "$(pwd)/deploy/vpn-einrichten.sh" sperre-aus \
      || fehler "Automatisches Zurückschalten ließ sich nicht planen (systemd-run). Nichts geändert."
    env_setzen CRM_ERLAUBTE_NETZE "$VPN_NETZ"
    neu_starten
    echo "✓ Sperre an. Jetzt mit dem Gerät im VPN das CRM öffnen und anmelden."
    echo "  Klappt es: bash deploy/vpn-einrichten.sh sperre-bestaetigen  (sonst in ${RUECKFALL_MINUTEN} Minuten automatisch zurück)"
    ;;

  sperre-bestaetigen)
    systemctl stop oz-vpn-rueckfall.timer 2>/dev/null || true
    echo "✓ Bestätigt. Die Sperre bleibt an. Zurück: bash deploy/vpn-einrichten.sh sperre-aus"
    ;;

  sperre-aus)
    systemctl stop oz-vpn-rueckfall.timer 2>/dev/null || true
    env_setzen CRM_ERLAUBTE_NETZE "0.0.0.0/0"
    neu_starten
    echo "✓ Sperre aus. Das CRM ist wieder aus dem ganzen Internet erreichbar (Anmeldung mit Zwei-Faktor)."
    ;;

  *)
    sed -n '2,12p' "$0"
    exit 1
    ;;
esac
