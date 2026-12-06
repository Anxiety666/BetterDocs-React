# syntax=docker/dockerfile:1
# Railway — service « migrate » : migrations Prisma + rôle PostgreSQL restreint. C'est le SEUL service qui reçoit les
# identifiants du propriétaire de la base. Pas de build du site (inutile) ; client psql (>= 15, pour `\getenv`).
FROM node:22-bookworm-slim AS base
RUN apt-get update && apt-get install -y --no-install-recommends openssl ca-certificates postgresql-client && rm -rf /var/lib/apt/lists/*
WORKDIR /app

FROM base AS deps
COPY package.json package-lock.json ./
COPY packages/db/package.json packages/db/
COPY packages/core/package.json packages/core/
COPY apps/web/package.json apps/web/
COPY apps/bot/package.json apps/bot/
COPY packages/db/prisma packages/db/prisma
RUN npm ci --no-audit --no-fund

FROM deps AS migrate
COPY docker/postgres-init docker/postgres-init
COPY railway/migrate.sh railway/parse-db-url.mjs railway/
USER node
CMD ["sh", "railway/migrate.sh"]
