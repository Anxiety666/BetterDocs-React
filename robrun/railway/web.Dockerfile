# syntax=docker/dockerfile:1
# Railway — service « web » (site Next.js). Contexte de build = dossier robrun/ (Root Directory = /robrun).
# Mêmes étapes que la cible `web` du Dockerfile principal (Compose / VPS) ; à garder synchronisées.
# Différences : pas de HEALTHCHECK Docker (Railway utilise healthcheckPath de railway/web.json) et pas de PORT figé
# (Railway injecte PORT ; `next start` le lit).
FROM node:22-bookworm-slim AS base
RUN apt-get update && apt-get install -y --no-install-recommends openssl ca-certificates && rm -rf /var/lib/apt/lists/*
WORKDIR /app
ENV NEXT_TELEMETRY_DISABLED=1

FROM base AS deps
COPY package.json package-lock.json ./
COPY packages/db/package.json packages/db/
COPY packages/core/package.json packages/core/
COPY apps/web/package.json apps/web/
COPY apps/bot/package.json apps/bot/
COPY packages/db/prisma packages/db/prisma
RUN npm ci --no-audit --no-fund

FROM deps AS build
COPY tsconfig.base.json ./
COPY packages packages
COPY apps apps
RUN npm run build

FROM build AS web
ENV NODE_ENV=production HOSTNAME=0.0.0.0
RUN chown -R node:node /app/apps/web/.next
USER node
EXPOSE 3000
CMD ["npm", "run", "start", "-w", "@robrun/web"]
