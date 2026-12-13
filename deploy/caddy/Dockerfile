# Haupt-Webserver (HTTPS für CRM und Webseite) mit Zusatzmodul "rate_limit":
# begrenzt, wie viele Anfragen ein einzelner Absender (IP-Adresse) pro Minute schicken darf.
# Version des Moduls fest, damit jeder Neubau gleich ist.
FROM caddy:2-builder AS bau
# Ohne Datei-Capability bauen: caddy:2-builder setzt sonst cap_net_bind_service=+ep auf das Programm.
# Mit "cap_drop: ALL" und "no-new-privileges" (docker-compose.yml) verweigert der Kernel dann den Start
# ("exec /usr/bin/caddy: operation not permitted"). Ports 80/443 gehen stattdessen über den sysctl unten.
ENV XCADDY_SETCAP=0
RUN xcaddy build --with github.com/mholt/caddy-ratelimit@v0.1.0

FROM caddy:2
RUN apk upgrade --no-cache
COPY --from=bau /usr/bin/caddy /usr/bin/caddy
# Sicherheitsnetz: Kopie ohne erweiterte Dateiattribute (entfernt eine evtl. doch vorhandene Capability),
# danach prüfen, dass keine mehr dran ist und das Programm startet. Sonst bricht der Bau hier ab.
RUN cp /usr/bin/caddy /tmp/caddy && mv /tmp/caddy /usr/bin/caddy \
 && test -z "$(getcap /usr/bin/caddy)" \
 && /usr/bin/caddy version
# Läuft ohne root (Benutzer 1000). Ports 80/443 darf Caddy trotzdem öffnen, weil docker-compose.yml
# im Container net.ipv4.ip_unprivileged_port_start=0 setzt. Das Zertifikats-Volume (/data) muss
# diesem Benutzer gehören: einmalig beim Umstellen, siehe deploy/haertung-umstellen.sh
USER 1000:1000
