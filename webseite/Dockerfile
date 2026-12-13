# Firmen-Webseite oz-kaelte.de: reine HTML-Dateien, ausgeliefert von einem kleinen Webserver.
# Kein Build-Schritt: Die Dateien in diesem Ordner sind genau das, was Besucher sehen.
FROM caddy:2-alpine
COPY . /srv
RUN mv /srv/Caddyfile /etc/caddy/Caddyfile \
 && rm -f /srv/Dockerfile /srv/.dockerignore /srv/.htaccess /srv/bild-prompts.txt /srv/LIESMICH.md \
 && apk upgrade --no-cache \
 && cp /usr/bin/caddy /tmp/caddy && mv /tmp/caddy /usr/bin/caddy
# Läuft ohne root (Benutzer 1000) und ohne Sonderrechte: Die Kopie oben entfernt die Datei-Capability
# des Programms; Port 80 erlaubt docker-compose.yml über net.ipv4.ip_unprivileged_port_start=0.
USER 1000:1000
