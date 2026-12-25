import type { Db, PrismaClient } from '@robrun/db';
import { AUTOMATION_ERROR_LABELS, AUTOMATIONS, getAutomation, type AutomationDef } from './constants';
import { getAutomationConfig, inTransaction, saveAutomationConfig, type AutomationConfigView } from './config';
import { occurrenceAllowed } from './customize';
import { nextOccurrence } from './schedule';
import {
  AUTO_STOP_AFTER,
  buildExport,
  detectIssues,
  evaluateConditions,
  getSmart,
  inQuietHours,
  listSmart,
  quietEndsAt,
  saveSmart,
  type AutomationExport,
  type ConfigIssue,
  type SmartView,
} from './smart';
import { isWorkshopEmpty, parseWorkshop, type WorkshopTemplateView } from './workshop';

/** Conseil concret pour chaque cause d'échec (affiché sur l'arrêt automatique et dans l'historique). */
export const ERROR_ADVICE: Record<string, string> = {
  not_configured: 'Choisissez un salon dans la configuration de l’automatisation.',
  channel_not_found: 'Le salon n’existe plus : choisissez-en un autre dans la configuration.',
  guild_not_found: 'Le bot ne trouve plus le serveur : vérifiez qu’il y est toujours invité.',
  missing_permissions: 'Donnez au bot les droits « Voir le salon », « Envoyer des messages » et « Intégrer des liens » sur ce salon.',
  audience_not_allowed: 'Le salon n’est plus réservé aux bons rôles : rétablissez ses permissions, ou passez en mode anonymisé.',
  rejected: 'Discord a refusé le message : raccourcissez le texte ou retirez les champs ajoutés dans l’atelier.',
  discord_unavailable: 'Discord est momentanément injoignable : relancez quand le service est revenu.',
  discord_not_found: 'Discord ne trouve pas la ressource demandée : vérifiez le salon et les droits du bot.',
  unknown: 'Consultez l’historique et le diagnostic (page Santé) pour la cause précise.',
};

export function explainStopReason(reason: string | null): { code: string; label: string; advice: string } {
  const code = reason && reason in AUTOMATION_ERROR_LABELS ? reason : 'unknown';
  return {
    code,
    label: (AUTOMATION_ERROR_LABELS as Record<string, string>)[code] ?? AUTOMATION_ERROR_LABELS.unknown,
    advice: ERROR_ADVICE[code] ?? ERROR_ADVICE.unknown!,
  };
}

export interface UpcomingRun {
  at: string;
  /** `planned` = serait exécutée ; `quiet` = repoussée à la fin des heures silencieuses ; `filtered` = écartée par jours / plage ; `conditions` = condition non remplie. */
  outcome: 'planned' | 'quiet' | 'filtered' | 'conditions';
  reasons: string[];
  /** Pour `quiet` : heure réelle d'envoi. */
  deliveredAt?: string;
}

/** Prochaines occurrences telles que le moteur les traiterait (jours, plage, conditions avant lecture, heures silencieuses). Pur, rien d'écrit. */
export function upcomingRuns(def: AutomationDef, cfg: AutomationConfigView, smart: SmartView, now: Date, count = 6): UpcomingRun[] {
  const out: UpcomingRun[] = [];
  let from = now;
  for (let i = 0; i < 80 && out.length < count; i++) {
    const at = nextOccurrence(def.schedule, cfg.params, from);
    if (!at) break;
    from = at;
    if (!occurrenceAllowed(cfg, at)) {
      out.push({ at: at.toISOString(), outcome: 'filtered', reasons: ['jours ou plage horaire non autorisés'] });
      continue;
    }
    const cond = evaluateConditions(smart.conditionMode, smart.conditions, { at });
    if (!cond.met) {
      out.push({
        at: at.toISOString(),
        outcome: 'conditions',
        reasons: cond.results.filter((r) => r.met === false).map((r) => `condition non remplie : ${r.explanation}`),
      });
      continue;
    }
    if (inQuietHours(smart, at)) {
      out.push({
        at: at.toISOString(),
        outcome: 'quiet',
        reasons: ['heures silencieuses'],
        deliveredAt: quietEndsAt(smart, at).toISOString(),
      });
      continue;
    }
    out.push({ at: at.toISOString(), outcome: 'planned', reasons: [] });
  }
  return out;
}

export type SupervisionState = 'archived' | 'stopped' | 'disabled' | 'attention' | 'active';
export interface SupervisionRow {
  key: string;
  label: string;
  group: string;
  displayName: string | null;
  state: SupervisionState;
  priority: SmartView['priority'];
  consecutiveFailures: number;
  autoStop: { at: string; code: string; label: string; advice: string } | null;
  archivedAt: string | null;
  conditions: number;
  conditionMode: 'AND' | 'OR';
  hasWorkshop: boolean;
  quiet: string | null;
  maxRuns: number | null;
  next: UpcomingRun | null;
  lastRun: { status: string; at: string; error: string | null } | null;
}

/** Tableau de supervision : une ligne par automatisation, avec son état SMART (lecture seule, aucune donnée de membre). */
export async function superviseAutomations(prisma: PrismaClient, now: Date): Promise<SupervisionRow[]> {
  const [smarts, last] = await Promise.all([
    listSmart(prisma),
    prisma.automationRun.findMany({
      where: { kind: 'SCHEDULED', status: { in: ['SENT', 'FAILED'] } },
      orderBy: [{ scheduledFor: 'desc' }],
      distinct: ['automationKey'],
    }),
  ]);
  const lastBy = new Map(last.map((r) => [r.automationKey, r]));
  const rows: SupervisionRow[] = [];
  for (const def of AUTOMATIONS) {
    const smart = smarts.get(def.key)!;
    const cfg = await getAutomationConfig(prisma, def.key);
    const run = lastBy.get(def.key) ?? null;
    const enabled = cfg?.enabled === true;
    const state: SupervisionState = smart.archivedAt
      ? 'archived'
      : smart.autoStoppedAt
        ? 'stopped'
        : !enabled
          ? 'disabled'
          : run?.status === 'FAILED' || smart.consecutiveFailures > 0
            ? 'attention'
            : 'active';
    rows.push({
      key: def.key,
      label: def.label,
      group: def.group,
      displayName: smart.displayName,
      state,
      priority: smart.priority,
      consecutiveFailures: smart.consecutiveFailures,
      autoStop: smart.autoStoppedAt ? { at: smart.autoStoppedAt.toISOString(), ...explainStopReason(smart.autoStopReason) } : null,
      archivedAt: smart.archivedAt?.toISOString() ?? null,
      conditions: smart.conditions.length,
      conditionMode: smart.conditionMode,
      hasWorkshop: Object.values(smart.workshop).some((v) => (Array.isArray(v) ? v.length > 0 : v !== null)),
      quiet: smart.quietStart && smart.quietEnd ? `${smart.quietStart}–${smart.quietEnd}` : null,
      maxRuns: smart.maxRuns,
      next: cfg && enabled && state !== 'stopped' && state !== 'archived' ? (upcomingRuns(def, cfg, smart, now, 1)[0] ?? null) : null,
      lastRun: run ? { status: run.status, at: (run.sentAt ?? run.scheduledFor).toISOString(), error: run.lastError } : null,
    });
  }
  return rows;
}

export { AUTO_STOP_AFTER };

interface Actor {
  discordId: string;
  username: string;
  ip?: string | null;
}

/** Export d'une automatisation (sans secret, sans salon, sans rôle). */
export async function exportConfiguration(prisma: PrismaClient, automation: string): Promise<AutomationExport | null> {
  const cfg = await getAutomationConfig(prisma, automation);
  const smart = await getSmart(prisma, automation);
  if (!cfg || !smart) return null;
  return buildExport(automation, cfg, smart);
}

export type TransferResult = { ok: true; issues: ConfigIssue[] } | { ok: false; code: string; field?: string; issues?: ConfigIssue[] };

/**
 * Importe une configuration EXPORTÉE : applique réglages, conditions et atelier. Jamais d'activation, de salon ni de rôle (absents du format) ;
 * une configuration qui ne pourrait jamais s'exécuter est refusée AVANT toute écriture.
 */
/** Abandon volontaire d'une transaction d'import/duplication : porte le résultat à renvoyer (aucune écriture ne subsiste). */
class TransferAbort extends Error {
  constructor(readonly result: TransferResult) {
    super('transfer_abort');
  }
}

async function runTransfer(prisma: Db, work: (tx: Db) => Promise<TransferResult>): Promise<TransferResult> {
  try {
    return await inTransaction(prisma, async (tx) => {
      const r = await work(tx);
      if (!r.ok) throw new TransferAbort(r);
      return r;
    });
  } catch (e) {
    if (e instanceof TransferAbort) return e.result;
    throw e;
  }
}

/**
 * Importe une configuration EXPORTÉE : applique réglages, conditions et atelier. Jamais d'activation, de salon ni de rôle (absents du format) ;
 * une configuration qui ne pourrait jamais s'exécuter est refusée AVANT toute écriture. Réglages ET réglages étendus sont écrits dans UNE
 * seule transaction (tout ou rien) ; les contrôles de droit se font sous le verrou de l'automatisation, sur l'état réellement courant.
 */
export async function importConfiguration(
  prisma: Db,
  actor: Actor,
  automation: string,
  data: AutomationExport,
  now: Date,
  canAdvanced: boolean,
): Promise<TransferResult> {
  const def = getAutomation(automation);
  if (!def || data.automation !== automation) return { ok: false, code: 'wrong_automation' };
  const cfgCheck = { params: data.params, days: data.days, windowStart: data.windowStart, windowEnd: data.windowEnd };
  const issues = detectIssues(def, cfgCheck, data.smart);
  if (issues.some((i) => i.level === 'error')) return { ok: false, code: 'invalid', issues };
  return runTransfer(prisma, async (tx) => {
    await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtextextended(${'automation:' + automation}, 0))`;
    // Tout ce que `PUT` réserve à `automation.advanced` : si le fichier diffère de l'état courant sur un champ avancé, ou apporte un atelier.
    const current = await getAutomationConfig(tx, automation);
    if (!current) return { ok: false, code: 'unknown_automation' };
    const sameDays = (a: number[], b: number[]) => a.length === b.length && a.every((d, i) => d === b[i]);
    const w = parseWorkshop((data.smart as { workshop?: unknown }).workshop);
    const touchesAdvanced =
      data.title !== current.title ||
      data.body !== current.body ||
      data.color !== current.color ||
      data.delivery !== current.delivery ||
      !sameDays(data.days, current.days) ||
      data.windowStart !== current.windowStart ||
      data.windowEnd !== current.windowEnd ||
      (w.ok && !isWorkshopEmpty(w.workshop));
    if (touchesAdvanced && !canAdvanced) return { ok: false, code: 'advanced_required' };
    const saved = await saveAutomationConfig(
      tx,
      actor,
      automation,
      {
        params: data.params,
        title: data.title,
        body: data.body,
        color: data.color,
        delivery: data.delivery,
        days: data.days,
        windowStart: data.windowStart,
        windowEnd: data.windowEnd,
      },
      now,
    );
    if (!saved.ok) return { ok: false, code: saved.code, ...('field' in saved && saved.field ? { field: saved.field } : {}) };
    const s = await saveSmart(tx, actor, automation, data.smart, cfgCheck);
    if (!s.ok) return { ok: false, code: s.code, ...(s.field ? { field: s.field } : {}), ...(s.issues ? { issues: s.issues } : {}) };
    return { ok: true, issues: s.issues };
  });
}

/**
 * Duplique la PRÉSENTATION d'une automatisation vers une autre (message, atelier, conditions, heures silencieuses, priorité) : jamais les
 * paramètres de programmation, le salon, les rôles ni l'état d'activation de la cible.
 */
export async function duplicatePresentation(
  prisma: Db,
  actor: Actor,
  fromKey: string,
  toKey: string,
  now: Date,
  canAdvanced: boolean,
): Promise<TransferResult> {
  if (fromKey === toKey) return { ok: false, code: 'unknown_automation' };
  // Source lue, cible lue et écrite dans UNE transaction, sous le verrou de la cible : jamais de duplication à moitié appliquée.
  return runTransfer(prisma, async (tx) => {
    await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtextextended(${'automation:' + toKey}, 0))`;
    const from = await getAutomationConfig(tx, fromKey);
    const to = await getAutomationConfig(tx, toKey);
    const fromSmart = await getSmart(tx, fromKey);
    if (!from || !to || !fromSmart) return { ok: false, code: 'unknown_automation' };
    const toSmart = await getSmart(tx, toKey);
    const sourceAdvanced = from.title !== null || from.body !== null || from.color !== null || !isWorkshopEmpty(fromSmart.workshop);
    // La cible est écrasée : si elle porte des réglages avancés, les effacer exige aussi `automation.advanced`.
    const targetAdvanced =
      to.title !== null || to.body !== null || to.color !== null || (toSmart ? !isWorkshopEmpty(toSmart.workshop) : false);
    if ((sourceAdvanced || targetAdvanced) && !canAdvanced) return { ok: false, code: 'advanced_required' };
    const r = await saveAutomationConfig(tx, actor, toKey, { title: from.title, body: from.body, color: from.color }, now);
    if (!r.ok) return { ok: false, code: r.code, ...('field' in r && r.field ? { field: r.field } : {}) };
    const s = await saveSmart(
      tx,
      actor,
      toKey,
      {
        priority: fromSmart.priority,
        quietStart: fromSmart.quietStart,
        quietEnd: fromSmart.quietEnd,
        conditionMode: fromSmart.conditionMode,
        conditions: fromSmart.conditions,
        workshop: fromSmart.workshop,
      },
      r.config,
    );
    if (!s.ok) return { ok: false, code: s.code, ...(s.field ? { field: s.field } : {}), ...(s.issues ? { issues: s.issues } : {}) };
    return { ok: true, issues: s.issues };
  });
}

/** Applique un modèle enregistré à une automatisation (atelier seulement). */
export async function applyWorkshopTemplate(
  prisma: PrismaClient,
  actor: Actor,
  automation: string,
  template: WorkshopTemplateView,
  cfg: AutomationConfigView,
): Promise<TransferResult> {
  const s = await saveSmart(prisma, actor, automation, { workshop: template.workshop }, cfg);
  if (!s.ok) return { ok: false, code: s.code, ...(s.field ? { field: s.field } : {}) };
  return { ok: true, issues: s.issues };
}
