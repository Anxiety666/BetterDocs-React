import type { PrismaClient } from '@robrun/db';
import { readBotStatus, sanitizeErrorMessage, type BotStatus } from '../bot-status';
import { sameBuild } from '../build-info';
import { ROBRUN_VERSION } from '../version';

/**
 * Centre de supervision (phase 13.1). Lecture seule : aucune écriture, aucune action sur Discord, aucun secret.
 * Chaque contrôle explique le problème en français et propose une solution.
 */
export type HealthStatus = 'ok' | 'warn' | 'fail' | 'unknown';

export interface HealthCheck {
  id: string;
  label: string;
  status: HealthStatus;
  summary: string;
  /** Présent seulement quand une intervention est utile. */
  advice?: string;
}

export interface HealthRecentError {
  source: string;
  at: string;
  message: string;
}

export interface HealthReport {
  generatedAt: string;
  overall: HealthStatus;
  checks: HealthCheck[];
  /** Contrôles qui demandent une intervention (warn/fail), les plus graves d'abord. */
  problems: HealthCheck[];
  recentErrors: HealthRecentError[];
  version: { web: string; bot: string | null; commit: string | null };
  backup: { lastOkAt: string | null; lastVerifiedAt: string | null; lastFailedAt: string | null; ageHours: number | null };
}

/** Données brutes (séparées du jugement pour pouvoir tester chaque cas). */
export interface HealthInputs {
  dbLatencyMs: number | null;
  connections: { used: number; max: number } | null;
  bot: BotStatus;
  automations: { enabled: number; failed24h: number; stuck: number };
  queues: { name: string; pendingLate: number; failed: number }[];
  providers: { provider: string; failures: number; lastError: string | null; retryAfterMinutes: number | null }[];
  lastBackup: {
    lastOk: { at: Date; verified: boolean; verifyOk: boolean | null } | null;
    lastFailedAt: Date | null;
    lastVerifiedAt: Date | null;
  };
  recentErrors: HealthRecentError[];
  commit: string | null;
  now: Date;
}

const rank: Record<HealthStatus, number> = { fail: 3, warn: 2, unknown: 1, ok: 0 };
const plural = (n: number, one: string, many: string) => `${n} ${n > 1 ? many : one}`;

export function evaluateHealth(i: HealthInputs): HealthReport {
  const checks: HealthCheck[] = [];

  // Base de données
  if (i.dbLatencyMs === null) {
    checks.push({
      id: 'database',
      label: 'Base de données PostgreSQL',
      status: 'fail',
      summary: 'La base de données ne répond pas.',
      advice: 'Vérifiez que le service PostgreSQL est démarré chez l’hébergeur ; le site et le bot reprennent seuls au retour de la base.',
    });
  } else {
    checks.push({
      id: 'database',
      label: 'Base de données PostgreSQL',
      status: i.dbLatencyMs > 800 ? 'warn' : 'ok',
      summary: i.dbLatencyMs > 800 ? `La base répond lentement (${i.dbLatencyMs} ms).` : `La base répond (${i.dbLatencyMs} ms).`,
      ...(i.dbLatencyMs > 800
        ? { advice: 'Une lenteur passagère est normale ; si elle dure, vérifiez la charge de la base chez l’hébergeur.' }
        : {}),
    });
  }

  // Saturation
  if (i.connections) {
    const pct = Math.round((i.connections.used / Math.max(1, i.connections.max)) * 100);
    checks.push({
      id: 'saturation',
      label: 'Connexions à la base',
      status: pct >= 90 ? 'fail' : pct >= 70 ? 'warn' : 'ok',
      summary: `${i.connections.used} connexion(s) sur ${i.connections.max} possibles (${pct} %).`,
      ...(pct >= 70
        ? {
            advice:
              'Redémarrez le service le plus gourmand ou augmentez la limite de connexions chez l’hébergeur avant qu’elle ne soit atteinte.',
          }
        : {}),
    });
  }

  // Site (si cette page s'affiche, le site répond)
  checks.push({ id: 'site', label: 'Site web', status: 'ok', summary: 'Le site répond (vous consultez cette page).' });

  // Bot
  const b = i.bot;
  if (b.reason === 'never_seen') {
    checks.push({
      id: 'bot',
      label: 'Bot Discord',
      status: 'unknown',
      summary: 'Le bot ne s’est jamais manifesté.',
      advice: 'Démarrez le service du bot et vérifiez son jeton dans la configuration du serveur.',
    });
  } else if (b.reason === 'signal_expired') {
    checks.push({
      id: 'bot',
      label: 'Bot Discord',
      status: 'fail',
      summary: `Le bot n’a plus donné signe de vie depuis ${Math.round((b.heartbeatAgeSeconds ?? 0) / 60)} min.`,
      advice:
        'Le service du bot est probablement arrêté : redémarrez-le chez l’hébergeur. Les permissions des membres restent protégées (refus par défaut).',
    });
  } else if (b.reason === 'gateway_down') {
    checks.push({
      id: 'bot',
      label: 'Bot Discord',
      status: 'warn',
      summary: 'Le bot tourne mais sa connexion à Discord est coupée.',
      advice: 'Souvent une coupure passagère de Discord : le bot se reconnecte seul. Si cela dure, vérifiez le jeton et l’état de Discord.',
    });
  } else {
    checks.push({ id: 'bot', label: 'Bot Discord', status: 'ok', summary: 'Le bot est connecté à Discord.' });
  }
  checks.push(
    b.syncState === 'error'
      ? {
          id: 'bot-sync',
          label: 'Synchronisation des rôles',
          status: 'warn',
          summary: 'La dernière synchronisation avec Discord a échoué.',
          advice: 'Elle est relancée automatiquement ; si l’erreur persiste, vérifiez les droits du bot sur le serveur.',
        }
      : b.syncState === 'unknown'
        ? {
            id: 'bot-sync',
            label: 'Synchronisation des rôles',
            status: 'unknown',
            summary: 'Aucune synchronisation enregistrée pour l’instant.',
          }
        : {
            id: 'bot-sync',
            label: 'Synchronisation des rôles',
            status: 'ok',
            summary: `Dernière synchronisation réussie le ${b.lastSyncOkAt ? new Date(b.lastSyncOkAt).toISOString().slice(0, 16).replace('T', ' ') + ' UTC' : '—'}.`,
          },
  );

  // Automatisations
  const a = i.automations;
  checks.push(
    a.stuck > 0
      ? {
          id: 'automations',
          label: 'Automatisations',
          status: 'fail',
          summary: `${plural(a.stuck, 'exécution est', 'exécutions sont')} en attente depuis plus de 15 minutes.`,
          advice: 'Vérifiez que le bot est connecté ; ouvrez le centre d’automatisation pour voir le détail et la cause de chaque retard.',
        }
      : a.failed24h > 0
        ? {
            id: 'automations',
            label: 'Automatisations',
            status: 'warn',
            summary: `${plural(a.failed24h, 'exécution a échoué', 'exécutions ont échoué')} ces dernières 24 h.`,
            advice: 'Ouvrez le centre d’automatisation : le diagnostic indique le salon ou le droit Discord à corriger.',
          }
        : {
            id: 'automations',
            label: 'Automatisations',
            status: 'ok',
            summary:
              a.enabled === 0
                ? 'Aucune automatisation activée (c’est le réglage par défaut).'
                : `${plural(a.enabled, 'automatisation active', 'automatisations actives')}, aucun échec récent.`,
          },
  );

  // Files d'attente
  const late = i.queues.reduce((s, q) => s + q.pendingLate, 0);
  const failedQ = i.queues.reduce((s, q) => s + q.failed, 0);
  const detail = i.queues
    .filter((q) => q.pendingLate + q.failed > 0)
    .map((q) => `${q.name} : ${q.pendingLate} en retard, ${q.failed} en échec`);
  checks.push(
    late > 0
      ? {
          id: 'queues',
          label: 'Tâches en attente',
          status: 'warn',
          summary: `${plural(late, 'tâche attend', 'tâches attendent')} depuis plus de 15 minutes (${detail.join(' ; ')}).`,
          advice:
            'Ces envois passent par le bot : vérifiez qu’il est connecté. Rien n’est perdu, les envois reprennent au retour du bot sans doublon.',
        }
      : failedQ > 0
        ? {
            id: 'queues',
            label: 'Tâches en attente',
            status: 'warn',
            summary: `${plural(failedQ, 'envoi a échoué', 'envois ont échoué')} (${detail.join(' ; ')}).`,
            advice:
              'Consultez la page concernée (annonces, opérations, notifications financières) : le motif y est indiqué et l’envoi peut être relancé.',
          }
        : { id: 'queues', label: 'Tâches en attente', status: 'ok', summary: 'Aucune tâche en retard.' },
  );

  // Services externes
  const bad = i.providers.filter((p) => p.failures >= 3);
  checks.push(
    bad.length > 0
      ? {
          id: 'external',
          label: 'Services externes',
          status: 'warn',
          summary: `Indisponible ou instable : ${bad.map((p) => p.provider).join(', ')}.`,
          advice: 'Le site affiche les dernières données connues, datées et signalées. Aucune action requise : la reprise est automatique.',
        }
      : i.providers.length === 0
        ? { id: 'external', label: 'Services externes', status: 'unknown', summary: 'Aucun appel externe enregistré pour l’instant.' }
        : { id: 'external', label: 'Services externes', status: 'ok', summary: 'Les sources de données du jeu répondent.' },
  );

  // Sauvegardes
  const lb = i.lastBackup;
  const ageHours = lb.lastOk ? Math.round((i.now.getTime() - lb.lastOk.at.getTime()) / 3_600_000) : null;
  if (!lb.lastOk) {
    checks.push({
      id: 'backup',
      label: 'Dernière sauvegarde',
      status: 'warn',
      summary: 'Aucune sauvegarde enregistrée.',
      advice: 'Lancez `npm run backup -- create` (voir docs/SAUVEGARDES-ET-RESTAURATION.md) et planifiez-la.',
    });
  } else if (lb.lastFailedAt && lb.lastFailedAt > lb.lastOk.at) {
    checks.push({
      id: 'backup',
      label: 'Dernière sauvegarde',
      status: 'fail',
      summary: 'La dernière tentative de sauvegarde a échoué.',
      advice: 'Relancez-la et lisez le message d’erreur ; ne lancez pas de migration tant qu’une sauvegarde valide n’existe pas.',
    });
  } else {
    const days = (ageHours ?? 0) / 24;
    const st: HealthStatus = days > 30 ? 'fail' : days > 8 ? 'warn' : lb.lastOk.verifyOk === false ? 'warn' : 'ok';
    checks.push({
      id: 'backup',
      label: 'Dernière sauvegarde',
      status: st,
      summary: `Dernière sauvegarde réussie il y a ${days >= 2 ? `${Math.floor(days)} jours` : `${ageHours} h`}${lb.lastOk.verified ? (lb.lastOk.verifyOk === false ? ', vérification ÉCHOUÉE' : ', vérifiée') : ', non vérifiée'}.`,
      ...(st !== 'ok'
        ? {
            advice:
              lb.lastOk.verifyOk === false
                ? 'Refaites une sauvegarde et vérifiez-la : la précédente est inutilisable.'
                : 'Planifiez une sauvegarde plus régulière (au moins hebdomadaire).',
          }
        : {}),
    });
  }

  // Version
  const version = { web: ROBRUN_VERSION, bot: i.bot.version, commit: i.commit };
  checks.push(
    i.bot.version && !sameBuild(i.commit, i.bot.version)
      ? {
          id: 'version',
          label: 'Version déployée',
          status: 'warn',
          summary: `Site ${ROBRUN_VERSION}${i.commit ? ` (${i.commit.slice(0, 7)})` : ''} et bot ${i.bot.version} : versions différentes.`,
          advice:
            'Un des deux services n’a pas été redéployé ou redémarré après la mise à jour : redémarrez (ou redéployez) l’autre pour qu’ils soient alignés.',
        }
      : {
          id: 'version',
          label: 'Version déployée',
          status: 'ok',
          summary: `Version ${ROBRUN_VERSION}${i.commit ? ` (${i.commit.slice(0, 7)})` : ''}${i.bot.version ? ', site et bot alignés' : ''}.`,
        },
  );

  const problems = checks.filter((c) => c.status === 'fail' || c.status === 'warn').sort((x, y) => rank[y.status] - rank[x.status]);
  const worst = checks.reduce<HealthStatus>((w, c) => (rank[c.status] > rank[w] && c.status !== 'unknown' ? c.status : w), 'ok');
  return {
    generatedAt: i.now.toISOString(),
    overall: worst,
    checks,
    problems,
    recentErrors: i.recentErrors.slice(0, 8),
    version,
    backup: {
      lastOkAt: lb.lastOk?.at.toISOString() ?? null,
      lastVerifiedAt: lb.lastVerifiedAt?.toISOString() ?? null,
      lastFailedAt: lb.lastFailedAt?.toISOString() ?? null,
      ageHours,
    },
  };
}

const clip = (s: string, n: number) => (s.length > n ? `${s.slice(0, n - 1)}…` : s);

/** Collecte (lecture seule). Une sous-requête qui échoue ne fait jamais échouer la page : elle devient « inconnu ». */
export async function collectHealth(prisma: PrismaClient, opts: { commit?: string | null; now?: Date } = {}): Promise<HealthReport> {
  const now = opts.now ?? new Date();
  const late = new Date(now.getTime() - 15 * 60_000);
  const safe = async <T>(fn: () => Promise<T>, fallback: T): Promise<T> => {
    try {
      return await fn();
    } catch {
      return fallback;
    }
  };

  let dbLatencyMs: number | null;
  const t0 = Date.now();
  try {
    await prisma.$queryRaw`SELECT 1`;
    dbLatencyMs = Date.now() - t0;
  } catch {
    dbLatencyMs = null;
  }
  const empty: BotStatus = {
    state: 'unknown',
    reason: 'never_seen',
    lastHeartbeatAt: null,
    heartbeatAgeSeconds: null,
    uptimeSeconds: null,
    version: null,
    syncState: 'unknown',
    lastSyncAt: null,
    lastSyncOkAt: null,
    lastSyncError: null,
  };
  const bot = dbLatencyMs === null ? empty : await safe(() => readBotStatus(prisma, (m) => sanitizeErrorMessage(m)), empty);

  const connections = await safe(async () => {
    const r = await prisma.$queryRaw<
      { used: number; max: number }[]
    >`SELECT (SELECT count(*) FROM pg_stat_activity)::int AS used, current_setting('max_connections')::int AS max`;
    return r[0] ?? null;
  }, null);

  const automations = await safe(
    async () => ({
      enabled: await prisma.automationConfig.count({ where: { enabled: true } }),
      failed24h: await prisma.automationRun.count({ where: { status: 'FAILED', createdAt: { gt: new Date(now.getTime() - 86_400_000) } } }),
      stuck: await prisma.automationRun.count({ where: { status: 'PENDING', nextAttemptAt: { lt: late } } }),
    }),
    { enabled: 0, failed24h: 0, stuck: 0 },
  );

  const queues = await safe(
    async () => [
      {
        name: 'annonces',
        pendingLate: await prisma.announcementDiscord.count({ where: { status: 'PENDING', nextAttemptAt: { lt: late } } }),
        failed: await prisma.announcementDiscord.count({ where: { status: 'ERROR' } }),
      },
      {
        name: 'opérations',
        pendingLate: await prisma.clanEventDiscord.count({ where: { status: 'PENDING', nextAttemptAt: { lt: late } } }),
        failed: await prisma.clanEventDiscord.count({ where: { status: 'ERROR' } }),
      },
      {
        name: 'notifications financières',
        pendingLate: await prisma.financialNotification.count({ where: { status: 'PENDING', nextAttemptAt: { lt: late } } }),
        failed: await prisma.financialNotification.count({
          where: { status: 'FAILED', createdAt: { gt: new Date(now.getTime() - 7 * 86_400_000) } },
        }),
      },
      {
        name: 'rappels privés',
        pendingLate: await prisma.reminderDelivery.count({ where: { status: 'PENDING', createdAt: { lt: late } } }),
        failed: 0,
      },
    ],
    [],
  );

  const providers = await safe(async () => {
    const rows = await prisma.intelCache.findMany({ select: { provider: true, failures: true, lastError: true, retryAfter: true } });
    const by = new Map<string, { failures: number; lastError: string | null; retryAfter: Date | null }>();
    for (const r of rows) {
      const cur = by.get(r.provider);
      if (!cur || r.failures > cur.failures) by.set(r.provider, { failures: r.failures, lastError: r.lastError, retryAfter: r.retryAfter });
    }
    return [...by].map(([provider, v]) => ({
      provider,
      failures: v.failures,
      lastError: v.lastError,
      retryAfterMinutes: v.retryAfter ? Math.max(0, Math.round((v.retryAfter.getTime() - now.getTime()) / 60_000)) : null,
    }));
  }, []);

  const lastBackup = await safe(
    async () => {
      const ok = await prisma.backupRecord.findFirst({ where: { status: 'OK' }, orderBy: { startedAt: 'desc' } });
      const failed = await prisma.backupRecord.findFirst({
        where: { status: 'FAILED' },
        orderBy: { startedAt: 'desc' },
        select: { startedAt: true },
      });
      const verified = await prisma.backupRecord.findFirst({
        where: { verifyOk: true },
        orderBy: { verifiedAt: 'desc' },
        select: { verifiedAt: true },
      });
      return {
        lastOk: ok ? { at: ok.finishedAt ?? ok.startedAt, verified: ok.verifiedAt !== null, verifyOk: ok.verifyOk } : null,
        lastFailedAt: failed?.startedAt ?? null,
        lastVerifiedAt: verified?.verifiedAt ?? null,
      };
    },
    { lastOk: null, lastFailedAt: null, lastVerifiedAt: null },
  );

  const recentErrors = await safe(async () => {
    const out: HealthRecentError[] = [];
    const runs = await prisma.automationRun.findMany({
      where: { status: 'FAILED', lastError: { not: null } },
      orderBy: { updatedAt: 'desc' },
      take: 4,
      select: { automationKey: true, lastError: true, updatedAt: true },
    });
    for (const r of runs)
      out.push({
        source: `Automatisation ${r.automationKey}`,
        at: r.updatedAt.toISOString(),
        message: clip(sanitizeErrorMessage(r.lastError ?? ''), 140),
      });
    const ann = await prisma.announcementDiscord.findMany({
      where: { status: 'ERROR', lastError: { not: null } },
      orderBy: { updatedAt: 'desc' },
      take: 3,
      select: { lastError: true, updatedAt: true },
    });
    for (const r of ann)
      out.push({ source: 'Annonce Discord', at: r.updatedAt.toISOString(), message: clip(sanitizeErrorMessage(r.lastError ?? ''), 140) });
    const fin = await prisma.financialNotification.findMany({
      where: { status: 'FAILED', lastError: { not: null } },
      orderBy: { updatedAt: 'desc' },
      take: 3,
      select: { lastError: true, updatedAt: true },
    });
    for (const r of fin)
      out.push({
        source: 'Notification financière',
        at: r.updatedAt.toISOString(),
        message: clip(sanitizeErrorMessage(r.lastError ?? ''), 140),
      });
    return out.sort((x, y) => y.at.localeCompare(x.at));
  }, []);

  return evaluateHealth({
    dbLatencyMs,
    connections,
    bot,
    automations,
    queues,
    providers,
    lastBackup,
    recentErrors,
    commit: opts.commit ?? null,
    now,
  });
}
