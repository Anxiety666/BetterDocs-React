import type { PrismaClient } from '@robrun/db';
import {
  AUTOMATION_ERROR_LABELS,
  AUTOMATIONS,
  GROUP_LABELS,
  getAutomation,
  type AutomationDef,
  type AutomationError,
  type AutomationGroup,
} from './constants';
import { listAutomationConfigs, type Params } from './config';
import { nextAllowedOccurrence } from './customize';

export const RUNS_PAGE_SIZE = 20;

const errorLabel = (code: string | null) =>
  code ? { code, label: (AUTOMATION_ERROR_LABELS as Record<string, string>)[code] ?? AUTOMATION_ERROR_LABELS.unknown } : null;

export interface RunItem {
  id: string;
  automationKey: string;
  label: string;
  kind: 'SCHEDULED' | 'TEST' | 'MANUAL';
  status: 'PENDING' | 'SENT' | 'SKIPPED' | 'FAILED';
  scheduledFor: string;
  sentAt: string | null;
  attempts: number;
  error: { code: string; label: string } | null;
  /** Cause précise de l'échec (appel, statut HTTP, code Discord) : aucun secret ni contenu de message. */
  detail: string | null;
}

export interface AutomationCard {
  key: string;
  group: AutomationGroup;
  groupLabel: string;
  label: string;
  description: string;
  schedule: AutomationDef['schedule'];
  params: AutomationDef['params'];
  profiles: NonNullable<AutomationDef['profiles']>;
  roles: AutomationDef['roles'];
  rolesLabel: string | null;
  mentionRole: boolean;
  publicData: boolean;
  mentions: boolean;
  /** « Réservé aux rôles concernés » : le salon doit être privé pour ces rôles. */
  privateToRoles: boolean;
  enabled: boolean;
  channelId: string | null;
  roleIds: string[];
  values: Params;
  /** Réglages avancés (10.3). */
  title: string | null;
  body: string | null;
  color: number | null;
  mentionRoleIds: string[];
  delivery: 'full' | 'anonymous';
  days: number[];
  windowStart: string | null;
  windowEnd: string | null;
  /** Une personnalisation est active (sinon : comportement d'origine). */
  customized: boolean;
  nextRunAt: string | null;
  lastRun: RunItem | null;
  /** Dernière erreur persistante (échec non résolu), pour l'alerte visible. */
  lastError: { code: string; label: string } | null;
}

function toRun(r: {
  id: string;
  automationKey: string;
  kind: string;
  status: string;
  scheduledFor: Date;
  sentAt: Date | null;
  attempts: number;
  lastError: string | null;
  summary: unknown;
}): RunItem {
  return {
    id: r.id,
    automationKey: r.automationKey,
    label: getAutomation(r.automationKey)?.label ?? r.automationKey,
    kind: r.kind as RunItem['kind'],
    status: r.status as RunItem['status'],
    scheduledFor: r.scheduledFor.toISOString(),
    sentAt: r.sentAt?.toISOString() ?? null,
    attempts: r.attempts,
    error: errorLabel(r.lastError),
    detail: diagnosticOf(r.summary),
  };
}

function diagnosticOf(summary: unknown): string | null {
  if (typeof summary !== 'object' || summary === null) return null;
  const d = (summary as Record<string, unknown>).diagnostic;
  return typeof d === 'string' && d !== '' ? d.slice(0, 500) : null;
}

/** Une carte par automatisation : état, réglages, prochaine et dernière exécution. Aucune donnée du clan. */
export async function getAutomationOverview(prisma: PrismaClient, now: Date): Promise<AutomationCard[]> {
  const configs = await listAutomationConfigs(prisma);
  const last = await prisma.automationRun.findMany({
    where: { kind: 'SCHEDULED', status: { in: ['SENT', 'FAILED'] } },
    orderBy: [{ scheduledFor: 'desc' }],
    distinct: ['automationKey'],
  });
  const lastByKey = new Map(last.map((r) => [r.automationKey, r]));
  return AUTOMATIONS.map((def) => {
    const cfg = configs.find((c) => c.key === def.key)!;
    const lastRun = lastByKey.get(def.key) ?? null;
    return {
      key: def.key,
      group: def.group,
      groupLabel: GROUP_LABELS[def.group],
      label: def.label,
      description: def.description,
      schedule: def.schedule,
      params: def.params,
      profiles: def.profiles ?? [],
      roles: def.roles,
      rolesLabel: def.rolesLabel ?? null,
      mentionRole: def.mentionRole === true,
      publicData: def.audience.public === true,
      mentions: def.mentions === true,
      privateToRoles: def.audience.privateToRoles === true,
      enabled: cfg.enabled,
      channelId: cfg.channelId,
      roleIds: cfg.roleIds,
      values: cfg.params,
      title: cfg.title,
      body: cfg.body,
      color: cfg.color,
      mentionRoleIds: cfg.mentionRoleIds,
      delivery: cfg.delivery,
      days: cfg.days,
      windowStart: cfg.windowStart,
      windowEnd: cfg.windowEnd,
      customized:
        cfg.title !== null ||
        cfg.body !== null ||
        cfg.color !== null ||
        cfg.mentionRoleIds.length > 0 ||
        cfg.delivery !== 'full' ||
        cfg.days.length > 0 ||
        cfg.windowStart !== null,
      nextRunAt: cfg.enabled ? (nextAllowedOccurrence(def.schedule, cfg, now)?.toISOString() ?? null) : null,
      lastRun: lastRun ? toRun(lastRun) : null,
      lastError: lastRun?.status === 'FAILED' ? errorLabel(lastRun.lastError) : null,
    };
  });
}

export interface RunPage {
  items: RunItem[];
  total: number;
  page: number;
  pageSize: number;
}

/** Historique des exécutions (messages envoyés, échecs, tests). Les créneaux « rien à signaler » sont masqués par défaut. */
export async function listAutomationRuns(
  prisma: PrismaClient,
  p: { automationKey?: string | undefined; status?: RunItem['status'] | undefined; page: number; includeQuiet?: boolean },
): Promise<RunPage> {
  const page = Math.min(Math.max(p.page, 1), 200);
  const where = {
    ...(p.automationKey ? { automationKey: p.automationKey } : {}),
    ...(p.status ? { status: p.status } : {}),
    ...(p.includeQuiet
      ? {}
      : {
          NOT: {
            status: 'SKIPPED',
            lastError: { in: ['nothing_to_report', 'no_session', 'conditions_not_met'] satisfies AutomationError[] },
          },
        }),
  };
  const [rows, total] = await Promise.all([
    prisma.automationRun.findMany({
      where,
      orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
      skip: (page - 1) * RUNS_PAGE_SIZE,
      take: RUNS_PAGE_SIZE,
    }),
    prisma.automationRun.count({ where }),
  ]);
  return { items: rows.map(toRun), total, page, pageSize: RUNS_PAGE_SIZE };
}

/** Nombre d'exécutions récentes en échec (alerte visible dans l'administration). */
export async function countRecentAutomationFailures(prisma: PrismaClient, now: Date): Promise<number> {
  return prisma.automationRun.count({
    where: { kind: 'SCHEDULED', status: 'FAILED', updatedAt: { gt: new Date(now.getTime() - 24 * 3_600_000) } },
  });
}
