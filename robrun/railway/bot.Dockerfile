# syntax=docker/dockerfile:1
# Railway — service « bot » (Discord). Aucun port, aucun domaine public : le bot ne reçoit pas de requêtes HTTP.
# Mêmes étapes que la cible `bot` du Dockerfile principal ; à garder synchronisées.
FROM node:22-bookworm-slim AS base
RUN apt-get update && apt-get install -y --no-install-recommends openssl ca-certificates && rm -rf /var/lib/apt/lists/*
WORKDIR /app

FROM base AS deps
COPY package.json package-lock.json ./
COPY packages/db/package.json packages/db/
COPY packages/core/package.json packages/core/
COPY apps/web/package.json apps/web/
COPY apps/bot/package.json apps/bot/
COPY packages/db/prisma packages/db/prisma
RUN npm ci --no-audit --no-fund

FROM deps AS bot
ENV NODE_ENV=production
COPY tsconfig.base.json ./
COPY packages packages
COPY apps/bot apps/bot
USER node
CMD ["npm", "run", "start", "-w", "@robrun/bot"]
