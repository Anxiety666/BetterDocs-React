import { Prisma, type PrismaClient } from '@robrun/db';
import { HEARTBEAT_STALE_SECONDS } from '../bot-status/heartbeat';
import { defaultParams } from './config';
import { getAutomation, RETENTION } from './constants';
import { INCIDENT_LABELS } from './reports';

/**
 * Historique des incidents techniques. Un seul incident OUVERT par nature (index unique partiel) : une détection répétée met à jour
 * « vu pour la dernière fois », elle n'en crée pas un second. L'historique est tenu même si l'alerte Discord est désactivée.
 * Limite assumée : un bot arrêté ne peut pas s'alerter lui-même ; son interruption est constatée au redémarrage (`recordBootGap`).
 */
const clip = (text: string, max = 200) => (text.length > max ? `${text.slice(0, max - 1)}…` : text);

async function openIncident(prisma: PrismaClient, kind: string, detail: string | null, now: Date): Promise<void> {
  const touched = await prisma.technicalIncident.updateMany({ where: { kind, status: 'OPEN' }, data: { lastSeenAt: now } });
  if (touched.count > 0) return;
  try {
    await prisma.technicalIncident.create({
      data: { kind, status: 'OPEN', openedAt: now, lastSeenAt: now, detail: detail ? clip(detail) : null },
    });
  } catch (error) {
    // Deux détections simultanées : l'index unique a refusé la seconde, l'incident existe déjà.
    if (!(error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2002')) throw error;
  }
}

async function resolveIncident(prisma: PrismaClient, kind: string, now: Date): Promise<void> {
  await prisma.technicalIncident.updateMany({
    where: { kind, status: 'OPEN' },
    data: { status: 'RESOLVED', resolvedAt: now, lastSeenAt: now },
  });
}

const paramOf = async (prisma: PrismaClient, automationKey: string, name: string): Promise<number> => {
  const def = getAutomation(automationKey);
  const row = await prisma.automationConfig.findUnique({ where: { key: automationKey }, select: { params: true } });
  const stored =
    row?.params && typeof row.params === 'object' && !Array.isArray(row.params) ? (row.params as Record<string, unknown>)[name] : undefined;
  const fallback = def ? defaultParams(def)[name] : 0;
  return Number(typeof stored === 'number' ? stored : fallback);
};

/**
 * Fournisseurs de données (MetaForge, Steam) : incident ouvert quand aucune actualisation n'a réussi depuis `downMinutes` ALORS QUE des tentatives
 * échouent ; rétabli dès qu'une actualisation réussit. Une table de cache vide (fonctionnalité jamais utilisée) n'ouvre aucun incident.
 */
async function detectProviderIncidents(prisma: PrismaClient, now: Date): Promise<void> {
  const downMs = (await paramOf(prisma, 'game_providers', 'downMinutes')) * 60_000;
  const rows = await prisma.$queryRaw<{ provider: string; lastOk: Date | null; failing: boolean }[]>`
    SELECT "provider", MAX(CASE WHEN "fetchedAt" > 'epoch' THEN "fetchedAt" END) AS "lastOk", BOOL_OR("lastError" IS NOT NULL) AS "failing"
    FROM "IntelCache" GROUP BY "provider"`;
  for (const provider of ['metaforge', 'steam']) {
    const row = rows.find((r) => r.provider === provider);
    const kind = `intel_${provider}`;
    if (row?.failing && (!row.lastOk || now.getTime() - row.lastOk.getTime() >= downMs)) {
      await openIncident(prisma, kind, row.lastOk ? 'Aucune actualisation réussie récente' : 'Aucune donnée obtenue', now);
    } else if (row?.lastOk && now.getTime() - row.lastOk.getTime() < downMs) await resolveIncident(prisma, kind, now);
  }
}

/** Une passe de détection (appelée par la boucle du bot). Lecture de l'état réel, aucune action corrective. */
export async function detectTechnicalIncidents(prisma: PrismaClient, now: Date): Promise<void> {
  const rows = await prisma.$queryRaw<
    { gatewayConnected: boolean; lastSyncError: string | null; lastSyncOkAt: Date | null; lastSyncAt: Date | null; ageSeconds: number }[]
  >`SELECT "gatewayConnected", "lastSyncError", "lastSyncOkAt", "lastSyncAt", EXTRACT(EPOCH FROM (now() - "beatAt"))::float8 AS "ageSeconds"
    FROM "BotHeartbeat" WHERE "id" = 'bot'`;
  const hb = rows[0];
  if (hb && hb.ageSeconds < HEARTBEAT_STALE_SECONDS) {
    if (!hb.gatewayConnected) await openIncident(prisma, 'bot_gateway', 'Passerelle Discord coupée', now);
    else await resolveIncident(prisma, 'bot_gateway', now);
    const failingMs = (await paramOf(prisma, 'tech_sync', 'failingMinutes')) * 60_000;
    const since = hb.lastSyncOkAt ?? hb.lastSyncAt;
    if (hb.lastSyncError && since && now.getTime() - since.getTime() >= failingMs)
      await openIncident(prisma, 'sync_failure', hb.lastSyncError, now);
    else if (!hb.lastSyncError) await resolveIncident(prisma, 'sync_failure', now);
  }
  const failedNotifications = await prisma.financialNotification.count({ where: { status: 'FAILED' } });
  if (failedNotifications >= (await paramOf(prisma, 'tech_finance_failures', 'threshold')) && failedNotifications > 0)
    await openIncident(prisma, 'finance_notification_failed', `${failedNotifications} notification(s) en échec`, now);
  else if (failedNotifications === 0) await resolveIncident(prisma, 'finance_notification_failed', now);
  await detectProviderIncidents(prisma, now);
  const failedRuns = await prisma.automationRun.count({
    where: { status: 'FAILED', kind: 'SCHEDULED', updatedAt: { gt: new Date(now.getTime() - 6 * 3_600_000) } },
  });
  if (failedRuns > 0) await openIncident(prisma, 'automation_failed', `${failedRuns} exécution(s) en échec`, now);
  else await resolveIncident(prisma, 'automation_failed', now);
}

/**
 * Au démarrage du bot : si le dernier signal de vie est plus ancien que le seuil, le bot était arrêté. On l'enregistre comme un
 * incident déjà rétabli (à annoncer par l'alerte « bot »). `previousBeatAt` est lu AVANT le premier nouveau battement.
 */
export async function recordBootGap(prisma: PrismaClient, previousBeatAt: Date | null, now: Date): Promise<boolean> {
  if (!previousBeatAt) return false;
  const gapMinutes = Math.floor((now.getTime() - previousBeatAt.getTime()) / 60_000);
  if (gapMinutes < (await paramOf(prisma, 'tech_bot', 'gapMinutes'))) return false;
  await prisma.technicalIncident.create({
    data: {
      kind: 'bot_gap',
      status: 'RESOLVED',
      openedAt: previousBeatAt,
      lastSeenAt: now,
      resolvedAt: now,
      detail: `Interruption d’environ ${gapMinutes} minute(s), constatée au redémarrage`,
    },
  });
  return true;
}

export interface IncidentItem {
  id: string;
  kind: string;
  label: string;
  status: 'OPEN' | 'RESOLVED';
  openedAt: string;
  resolvedAt: string | null;
  detail: string | null;
  announced: boolean;
}

export async function listTechnicalIncidents(prisma: PrismaClient, take = 20): Promise<{ open: number; items: IncidentItem[] }> {
  const [open, rows] = await Promise.all([
    prisma.technicalIncident.count({ where: { status: 'OPEN' } }),
    prisma.technicalIncident.findMany({ orderBy: [{ openedAt: 'desc' }, { id: 'desc' }], take }),
  ]);
  return {
    open,
    items: rows.map((r) => ({
      id: r.id,
      kind: r.kind,
      label: INCIDENT_LABELS[r.kind] ?? 'Incident',
      status: r.status as IncidentItem['status'],
      openedAt: r.openedAt.toISOString(),
      resolvedAt: r.resolvedAt?.toISOString() ?? null,
      detail: r.detail,
      announced: r.announcedAt !== null,
    })),
  };
}

/** Conservation : exécutions terminées, marques d'items et incidents résolus anciens (jamais de donnée personnelle dans ces lignes). */
export async function purgeAutomationHistory(prisma: PrismaClient, now: Date): Promise<{ runs: number; marks: number; incidents: number }> {
  const days = (n: number) => new Date(now.getTime() - n * 86_400_000);
  const [runs, marks, incidents] = await Promise.all([
    prisma.automationRun.deleteMany({
      where: { status: { in: ['SENT', 'SKIPPED', 'FAILED'] }, createdAt: { lt: days(RETENTION.runsDays) } },
    }),
    prisma.automationItemMark.deleteMany({ where: { createdAt: { lt: days(RETENTION.marksDays) } } }),
    prisma.technicalIncident.deleteMany({ where: { status: 'RESOLVED', resolvedAt: { lt: days(RETENTION.incidentsDays) } } }),
  ]);
  return { runs: runs.count, marks: marks.count, incidents: incidents.count };
}
