# Haupt-Webserver (HTTPS für CRM und Webseite) mit Zusatzmodul "rate_limit":
# begrenzt, wie viele Anfragen ein einzelner Absender (IP-Adresse) pro Minute schicken darf.
# Version des Moduls fest, damit jeder Neubau gleich ist.
FROM caddy:2-builder AS bau
RUN xcaddy build --with github.com/mholt/caddy-ratelimit@v0.1.0

FROM caddy:2
RUN apk upgrade --no-cache
COPY --from=bau /usr/bin/caddy /usr/bin/caddy
# Läuft ohne root (Benutzer 1000). Ports 80/443 darf Caddy trotzdem öffnen, weil docker-compose.yml
# im Container net.ipv4.ip_unprivileged_port_start=0 setzt. Das Zertifikats-Volume (/data) muss
# diesem Benutzer gehören: einmalig beim Umstellen, siehe deploy/haertung-umstellen.sh
USER 1000:1000
