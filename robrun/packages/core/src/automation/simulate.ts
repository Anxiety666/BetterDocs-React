import type { Db } from '@robrun/db';
import { MAX_MENTIONS, MAX_MESSAGES_PER_CHANNEL_PER_HOUR, getAutomation } from './constants';
import { getAutomationConfig } from './config';
import { occurrenceAllowed } from './customize';
import { nextOccurrence, runKeyFor } from './schedule';
import { detectIssues, explainRule, getSmart, type ConfigIssue, type RuleExplanation } from './smart';
import { explainStopReason, upcomingRuns, type UpcomingRun } from './smart-ops';

/**
 * SIMULATEUR (13.7) — répond, sans rien envoyer ni écrire, à « que se passerait-il ? » pour une automatisation avec ses réglages enregistrés :
 * prochaines occurrences, celles écartées (jours / plage horaire), risque de doublon, place restante dans le salon (anti-spam) et
 * contrôles de configuration. Lecture seule : aucune donnée de membre, aucun montant, aucun appel à Discord.
 */
export interface SimulationCheck {
  code: string;
  ok: boolean;
  label: string;
}
export interface SimulatedOccurrence {
  at: string;
  runKey: string;
  /** `planned` = serait exécutée ; `filtered` = écartée par les jours / la plage horaire ; `already` = déjà traitée (doublon évité). */
  outcome: 'planned' | 'filtered' | 'already';
  existingStatus: string | null;
}
export interface AutomationSimulation {
  key: string;
  label: string;
  enabled: boolean;
  checks: SimulationCheck[];
  verdict: 'ready' | 'blocked' | 'disabled';
  channelUsage: { sentLastHour: number; limit: number };
  occurrences: SimulatedOccurrence[];
  /** SMART (13.7) : phrase QUAND / SI / ALORS, incompatibilités, prochaines exécutions telles que le moteur les traiterait. */
  rule: RuleExplanation;
  issues: ConfigIssue[];
  upcoming: UpcomingRun[];
  autoStop: { at: string; code: string; label: string; advice: string; failures: number } | null;
  archived: boolean;
}

const HORIZON = 8;

export async function simulateAutomation(db: Db, automationKey: string, now: Date): Promise<AutomationSimulation | null> {
  const def = getAutomation(automationKey);
  if (!def) return null;
  const cfg = await getAutomationConfig(db, automationKey);
  const enabled = cfg?.enabled === true;
  const channelId = cfg?.channelId ?? null;

  // Place restante dans le salon : envois réussis des automatisations qui publient dans ce salon sur la dernière heure.
  let sentLastHour = 0;
  if (channelId) {
    const sameChannel = await db.automationConfig.findMany({ where: { channelId }, select: { key: true } });
    sentLastHour = await db.automationRun.count({
      where: {
        automationKey: { in: sameChannel.map((row) => row.key) },
        status: 'SENT',
        sentAt: { gte: new Date(now.getTime() - 3_600_000) },
      },
    });
  }

  const smart = await getSmart(db, automationKey);
  const mentions = (cfg?.mentionRoleIds.length ?? 0) + (def.roles !== 'none' ? (cfg?.roleIds.length ?? 0) : 0);
  const checks: SimulationCheck[] = [
    {
      code: 'enabled',
      ok: enabled,
      label: enabled ? 'L’automatisation est activée' : 'L’automatisation est désactivée : rien ne serait envoyé',
    },
    { code: 'channel', ok: channelId !== null, label: channelId ? 'Un salon est choisi' : 'Aucun salon choisi : l’envoi échouerait' },
    {
      code: 'spam',
      ok: sentLastHour < MAX_MESSAGES_PER_CHANNEL_PER_HOUR,
      label: `Salon : ${sentLastHour} message(s) sur ${MAX_MESSAGES_PER_CHANNEL_PER_HOUR} autorisés cette heure`,
    },
    { code: 'mentions', ok: mentions <= MAX_MENTIONS, label: `Mentions : ${mentions} sur ${MAX_MENTIONS} autorisées` },
    {
      code: 'delivery',
      ok: true,
      label:
        cfg?.delivery === 'anonymous'
          ? 'Mode anonymisé : aucune donnée dans le message'
          : 'Message complet (confidentialité du salon revérifiée à chaque envoi)',
    },
  ];

  // Occurrences futures : les prochaines, avec celles que les jours / la plage horaire écarteraient.
  const params = cfg?.params ?? {};
  const rows: { at: Date; allowed: boolean }[] = [];
  let from = now;
  for (let i = 0; i < 60 && rows.length < HORIZON; i++) {
    const at = nextOccurrence(def.schedule, params, from);
    if (!at) break;
    rows.push({ at, allowed: cfg ? occurrenceAllowed(cfg, at) : true });
    from = at;
  }
  const runKeys = rows.map((r) => runKeyFor(automationKey, r.at));
  const existing = runKeys.length
    ? await db.automationRun.findMany({ where: { runKey: { in: runKeys } }, select: { runKey: true, status: true } })
    : [];
  const statusByRun = new Map(existing.map((r) => [r.runKey, r.status]));
  const occurrences: SimulatedOccurrence[] = rows.map((r, i) => {
    const runKey = runKeys[i]!;
    const existingStatus = statusByRun.get(runKey) ?? null;
    return { at: r.at.toISOString(), runKey, existingStatus, outcome: existingStatus ? 'already' : r.allowed ? 'planned' : 'filtered' };
  });

  if (smart?.archivedAt) checks.push({ code: 'archived', ok: false, label: 'Automatisation archivée : rien ne serait envoyé' });
  if (smart?.autoStoppedAt)
    checks.push({
      code: 'auto_stopped',
      ok: false,
      label: 'Arrêtée automatiquement après des échecs répétés : reprise manuelle nécessaire',
    });
  if (smart && smart.conditions.length > 0)
    checks.push({
      code: 'conditions',
      ok: true,
      label: `${smart.conditions.length} condition(s) combinées en ${smart.conditionMode === 'AND' ? 'ET' : 'OU'}`,
    });
  const ruleCfg = {
    params: params as Record<string, string | number | boolean>,
    days: cfg?.days ?? [],
    windowStart: cfg?.windowStart ?? null,
    windowEnd: cfg?.windowEnd ?? null,
  };
  const blocking = checks.filter((check) => !check.ok && check.code !== 'enabled');
  return {
    key: automationKey,
    label: def.label,
    enabled,
    checks,
    verdict: !enabled ? 'disabled' : blocking.length > 0 ? 'blocked' : 'ready',
    channelUsage: { sentLastHour, limit: MAX_MESSAGES_PER_CHANNEL_PER_HOUR },
    occurrences,
    rule: explainRule(def, ruleCfg, smart!),
    issues: detectIssues(def, ruleCfg, smart!),
    upcoming: cfg && smart ? upcomingRuns(def, cfg, smart, now) : [],
    autoStop: smart?.autoStoppedAt
      ? { at: smart.autoStoppedAt.toISOString(), ...explainStopReason(smart.autoStopReason), failures: smart.consecutiveFailures }
      : null,
    archived: (smart?.archivedAt ?? null) !== null,
  };
}
