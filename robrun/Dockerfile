# syntax=docker/dockerfile:1
# Image unique à plusieurs cibles : `web`, `bot` et `migrate`. Exécution sous l'utilisateur non privilégié « node ».

FROM node:22-bookworm-slim AS base
RUN apt-get update && apt-get install -y --no-install-recommends openssl ca-certificates && rm -rf /var/lib/apt/lists/*
WORKDIR /app
ENV NEXT_TELEMETRY_DISABLED=1

# ---- dépendances (le schéma Prisma doit exister pour `prisma generate`, lancé par postinstall)
FROM base AS deps
COPY package.json package-lock.json ./
COPY packages/db/package.json packages/db/
COPY packages/core/package.json packages/core/
COPY apps/web/package.json apps/web/
COPY apps/bot/package.json apps/bot/
COPY packages/db/prisma packages/db/prisma
RUN npm ci --no-audit --no-fund

# ---- sources + build du site
FROM deps AS build
COPY tsconfig.base.json ./
COPY packages packages
COPY apps apps
RUN npm run build

# ---- migrations (exécutées une fois, avant le site et le bot)
FROM build AS migrate
USER node
CMD ["npm", "run", "db:migrate:deploy"]

# ---- site web
FROM build AS web
ENV NODE_ENV=production PORT=3000 HOSTNAME=0.0.0.0
RUN chown -R node:node /app/apps/web/.next
USER node
EXPOSE 3000
HEALTHCHECK --interval=30s --timeout=5s --start-period=30s CMD node -e "fetch('http://127.0.0.1:3000/api/health').then(r=>process.exit(r.ok?0:1)).catch(()=>process.exit(1))"
CMD ["npm", "run", "start", "-w", "@robrun/web"]

# ---- bot Discord
FROM deps AS bot
ENV NODE_ENV=production
COPY tsconfig.base.json ./
COPY packages packages
COPY apps/bot apps/bot
USER node
CMD ["npm", "run", "start", "-w", "@robrun/bot"]
