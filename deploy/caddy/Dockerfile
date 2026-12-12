# Haupt-Webserver (HTTPS für CRM und Webseite) mit Zusatzmodul "rate_limit":
# begrenzt, wie viele Anfragen ein einzelner Absender (IP-Adresse) pro Minute schicken darf.
# Version des Moduls fest, damit jeder Neubau gleich ist.
FROM caddy:2-builder AS bau
RUN xcaddy build --with github.com/mholt/caddy-ratelimit@v0.1.0

FROM caddy:2
COPY --from=bau /usr/bin/caddy /usr/bin/caddy
