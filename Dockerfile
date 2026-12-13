# CRM-App (Next.js) in zwei Stufen:
#  1. "bau": alle Werkzeuge, baut die App.
#  2. Laufzeit: nur was zum Betrieb nötig ist, läuft als Benutzer "node" (nicht als root).
#     Die Programmdateien gehören root und sind für die App nur lesbar; schreiben darf sie nur in
#     /app/daten (Belege), /backups (Ordner-Export) und /app/.next/cache (Zwischenspeicher).
FROM node:22-bookworm-slim AS bau
RUN apt-get update && apt-get install -y --no-install-recommends openssl ca-certificates && rm -rf /var/lib/apt/lists/*
WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci
COPY . .
RUN npx prisma generate && npm run build && npm prune --omit=dev && npm cache clean --force

FROM node:22-bookworm-slim
# Sicherheitsupdates des Grundsystems einspielen; npm/npx/corepack entfernen: zur Laufzeit nicht nötig
# (Skripte laufen mit "node node_modules/tsx/dist/cli.mjs"), und deren mitgelieferte Pakete hatten Lücken.
RUN apt-get update && apt-get upgrade -y && apt-get install -y --no-install-recommends openssl ca-certificates \
 && rm -rf /var/lib/apt/lists/* \
 && rm -rf /usr/local/lib/node_modules/npm /usr/local/lib/node_modules/corepack \
           /usr/local/bin/npm /usr/local/bin/npx /usr/local/bin/corepack
ENV NODE_ENV=production \
    NEXT_TELEMETRY_DISABLED=1
WORKDIR /app
COPY --from=bau /app /app
RUN mkdir -p /app/daten /backups /app/.next/cache \
 && chown node:node /app/daten /backups /app/.next/cache
USER node
EXPOSE 3000
# Beim Start: Datenbank auf den neuesten Stand bringen, dann App starten (ohne npm/npx, direkt mit node).
# MIGRATIONS_DATABASE_URL (optional): eigener Datenbank-Zugang nur für Schemaänderungen. docker-compose.yml leert ihn für die
# laufende App; mit eigener App-Rolle laufen Migrationen vorab über deploy/db-rollen.sh migrieren (docs/sicherheit/BETRIEB.md).
CMD ["sh", "-c", "umask 027 && DATABASE_URL=\"${MIGRATIONS_DATABASE_URL:-$DATABASE_URL}\" node node_modules/prisma/build/index.js migrate deploy && exec node node_modules/next/dist/bin/next start -p 3000"]
