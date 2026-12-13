#!/usr/bin/env bash
# Server-Prüfung (nur lesen, ändert nichts): SSH, offene Ports, Updates, Rechte der .env, Ausgangsfilter, VPN,
# Container und Speicher. Ergebnis in backups/status/server.json; die Sicherheitslage im CRM zeigt es an.
#
#   bash /opt/oz-crm/deploy/server-pruefen.sh          # von Hand
#   läuft außerdem jede Nacht am Ende von deploy/backup.sh
#
# Im Ergebnis stehen nur Ja/Nein und kurze technische Werte (z. B. "PasswordAuthentication yes"),
# keine Schlüssel, Passwörter oder Inhalte. Muss als root laufen (liest sshd-Einstellungen und Firewall).
set -uo pipefail
umask 022

cd "$(dirname "$0")/.."
STATUS_DIR="./backups/status"
install -d -m 755 "$STATUS_DIR"
ERLAUBT_TCP="${SERVER_PORTS_TCP:-22 80 443}"
ERLAUBT_UDP="${SERVER_PORTS_UDP:-51820 68 546}"

json() { local s="$1"; s="${s//\\/\\\\}"; s="${s//\"/\\\"}"; s="${s//$'\n'/ }"; s="${s//$'\t'/ }"; printf '"%s"' "${s:0:300}"; }
PUNKTE=()
punkt() { # $1 id, $2 ok (true|false|null), $3 Wert
  PUNKTE+=("{\"id\": $(json "$1"), \"ok\": $2, \"wert\": $(json "$3")}")
  printf '%-16s %-5s %s\n' "$1" "$2" "$3"
}

# --- SSH ---------------------------------------------------------------------------------------------
if command -v sshd >/dev/null 2>&1 && SSHD=$(sshd -T 2>/dev/null); then
  pw=$(awk '$1=="passwordauthentication"{print $2}' <<<"$SSHD")
  kbd=$(awk '$1=="kbdinteractiveauthentication"{print $2}' <<<"$SSHD")
  root=$(awk '$1=="permitrootlogin"{print $2}' <<<"$SSHD")
  if [ "$pw" = "no" ] && [ "${kbd:-no}" = "no" ]; then punkt ssh-passwort true "PasswordAuthentication no, KbdInteractiveAuthentication ${kbd:-no}"
  else punkt ssh-passwort false "PasswordAuthentication ${pw:-?}, KbdInteractiveAuthentication ${kbd:-?}"; fi
  case "$root" in
    prohibit-password|without-password|no) punkt ssh-root true "PermitRootLogin $root" ;;
    *) punkt ssh-root false "PermitRootLogin ${root:-?}" ;;
  esac
else
  punkt ssh-passwort null "sshd -T nicht lesbar"
  punkt ssh-root null "sshd -T nicht lesbar"
fi
SCHLUESSEL=$(grep -cE '^(ssh-|ecdsa-|sk-)' /root/.ssh/authorized_keys 2>/dev/null || true)
if [ "${SCHLUESSEL:-0}" -gt 0 ]; then punkt ssh-schluessel true "$SCHLUESSEL Schlüssel für root hinterlegt"
else punkt ssh-schluessel false "kein Schlüssel in /root/.ssh/authorized_keys"; fi

# --- Offene Ports (nur von außen erreichbare Adressen, nicht 127.0.0.1/::1) ---------------------------
if command -v ss >/dev/null 2>&1; then
  UNERWARTET=""
  while read -r proto adresse; do
    port="${adresse##*:}"
    host="${adresse%:*}"
    case "$host" in 127.*|"[::1]"|*%lo|"[::ffff:127."*) continue ;; esac
    if [ "$proto" = "tcp" ]; then erlaubt="$ERLAUBT_TCP"; else erlaubt="$ERLAUBT_UDP"; fi
    case " $erlaubt " in *" $port "*) ;; *) UNERWARTET="$UNERWARTET $proto/$port" ;; esac
  done < <(ss -H -tuln 2>/dev/null | awk '{print $1, $5}' | sort -u)
  UNERWARTET=$(tr ' ' '\n' <<<"$UNERWARTET" | sort -u | tr '\n' ' ' | sed 's/^ *//;s/ *$//')
  if [ -z "$UNERWARTET" ]; then punkt ports true "nur erwartete Ports offen (tcp $ERLAUBT_TCP; udp $ERLAUBT_UDP)"
  else punkt ports false "unerwartet offen: $UNERWARTET"; fi
else
  punkt ports null "ss nicht vorhanden"
fi

# --- Updates -----------------------------------------------------------------------------------------
AUTO="nein"
if dpkg -s unattended-upgrades >/dev/null 2>&1 && grep -qsE 'Unattended-Upgrade\s+"1"' /etc/apt/apt.conf.d/20auto-upgrades; then AUTO="ja"; fi
OFFEN=$(apt list --upgradable 2>/dev/null | grep -c -- '-security' || true)
if [ "$AUTO" = "ja" ] && [ "${OFFEN:-0}" -eq 0 ]; then punkt updates true "automatische Sicherheitsupdates an, keine offen"
else punkt updates false "automatische Sicherheitsupdates: $AUTO, offene Sicherheitsupdates: ${OFFEN:-?}"; fi
if [ -f /var/run/reboot-required ]; then punkt neustart false "Neustart nach Update ausstehend"
else punkt neustart true "kein Neustart ausstehend"; fi

# --- Rechte der .env ---------------------------------------------------------------------------------
RECHTE=$(stat -c '%a %U' .env 2>/dev/null || echo "fehlt")
case "$RECHTE" in "600 root"|"400 root") punkt env-rechte true ".env: $RECHTE" ;; *) punkt env-rechte false ".env: $RECHTE" ;; esac

# --- Ausgangsfilter (Regeln in der Docker-Kette DOCKER-USER) ----------------------------------------
if command -v iptables >/dev/null 2>&1; then
  REGELN=$(iptables -S DOCKER-USER 2>/dev/null | grep -vcE '^-N DOCKER-USER$|^-A DOCKER-USER -j RETURN$' || true)
  if [ "${REGELN:-0}" -gt 0 ]; then punkt egress true "$REGELN Regel(n) in DOCKER-USER"
  else punkt egress false "keine Ausgangsregeln (App darf jedes Ziel im Internet erreichen)"; fi
else
  punkt egress null "iptables nicht vorhanden"
fi

# --- VPN (WireGuard) ---------------------------------------------------------------------------------
if command -v wg >/dev/null 2>&1 && wg show wg0 >/dev/null 2>&1; then
  GERAETE=$(wg show wg0 peers 2>/dev/null | grep -c . || true)
  punkt vpn true "WireGuard wg0 läuft, $GERAETE Gerät(e) eingetragen"
else
  punkt vpn false "WireGuard (wg0) läuft nicht"
fi

# --- Container ---------------------------------------------------------------------------------------
if ZEILEN=$(docker compose ps -a --format '{{.Service}}|{{.State}}|{{.Health}}' 2>/dev/null); then
  SCHLECHT=""
  for dienst in app db caddy webseite; do
    z=$(grep "^${dienst}|" <<<"$ZEILEN" | head -1)
    zustand=$(cut -d'|' -f2 <<<"$z"); gesund=$(cut -d'|' -f3 <<<"$z")
    if [ "$zustand" != "running" ] || [ "$gesund" = "unhealthy" ]; then SCHLECHT="$SCHLECHT ${dienst}=${zustand:-fehlt}${gesund:+/$gesund}"; fi
  done
  if [ -z "$SCHLECHT" ]; then punkt container true "app, db, caddy, webseite laufen"
  else punkt container false "Problem:$SCHLECHT"; fi
else
  punkt container null "docker compose ps nicht möglich"
fi

# --- Speicher ----------------------------------------------------------------------------------------
BELEGT=$(df -P / | awk 'NR==2{gsub("%","",$5); print $5}')
if [ -n "$BELEGT" ] && [ "$BELEGT" -le 85 ]; then punkt speicher true "Festplatte zu ${BELEGT} % belegt"
else punkt speicher false "Festplatte zu ${BELEGT:-?} % belegt"; fi

# --- Ergebnis ----------------------------------------------------------------------------------------
{
  printf '{"art": "server", "zeit": "%s", "ergebnis": "ok", "punkte": [' "$(date -u +%Y-%m-%dT%H:%M:%SZ)"
  ( IFS=,; printf '%s' "${PUNKTE[*]}" )
  printf ']}\n'
} > "$STATUS_DIR/server.json.teil"
chmod 644 "$STATUS_DIR/server.json.teil" && mv "$STATUS_DIR/server.json.teil" "$STATUS_DIR/server.json"
echo "→ Ergebnis: $STATUS_DIR/server.json"
