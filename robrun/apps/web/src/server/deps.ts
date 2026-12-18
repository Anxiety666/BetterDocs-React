import 'server-only';
import {
  DiscordClient,
  createLogger,
  ensureKnowledge,
  loadWebConfig,
  setEmptyKnowledgeHook,
  siteNow,
  type FetchLike,
  type Logger,
  type WebConfig,
} from '@robrun/core';
import { getPrisma, type PrismaClient } from '@robrun/db';

export interface Deps {
  config: WebConfig;
  prisma: PrismaClient;
  discord: DiscordClient;
  logger: Logger;
  now: () => Date;
  /** Réservé aux tests : remplace `fetch` pour les fournisseurs de renseignements (MetaForge, Steam). */
  intelFetch?: FetchLike;
}

const g = globalThis as unknown as { __robrunDeps?: Deps; __robrunDepsOverride?: Deps };

/** Dépendances du processus (configuration validée au premier usage). Un secret manquant fait échouer la requête, pas l'interface. */
export function getDeps(): Deps {
  if (g.__robrunDepsOverride) return g.__robrunDepsOverride;
  if (!g.__robrunDeps) {
    const config = loadWebConfig();
    g.__robrunDeps = {
      config,
      prisma: getPrisma(),
      discord: new DiscordClient({ apiBase: config.discordApiBase, botToken: config.botToken }),
      logger: createLogger('web'),
      now: () => siteNow(),
    };
    const prisma = g.__robrunDeps.prisma;
    // Base de connaissances vide (premier déploiement) : initialisation automatique, idempotente et non destructive.
    setEmptyKnowledgeHook(() => void ensureKnowledge({ prisma }, { metaForge: 'auto' }));
  }
  return g.__robrunDeps;
}

/** Réservé aux tests : injecte des dépendances (base de test, faux Discord). */
export function setDepsForTests(deps: Deps | undefined): void {
  g.__robrunDepsOverride = deps;
}
