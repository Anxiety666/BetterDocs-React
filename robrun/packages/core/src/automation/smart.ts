import type { Db, Prisma, PrismaClient } from '@robrun/db';
import { writeAudit } from '../audit';
import { toParisLocal } from '../events/time';
import { zonedParts, CLAN_TIMEZONE } from '../contributions/period';
import { AUTOMATIONS, WEEKDAY_LABELS, getAutomation, type AutomationDef } from './constants';
import { inTransaction } from './config';
import { parseTime } from './schedule';
import { EMPTY_WORKSHOP, parseWorkshop, type Workshop } from './workshop';

/**
 * SMART AUTOMATION (phase 13.7) — réglages étendus des automatisations EXISTANTES (aucun second moteur) : nom et description, priorité,
 * nombre maximal d'exécutions, heures silencieuses, conditions d'un CATALOGUE FERMÉ combinées en ET/OU, archivage, arrêt automatique après
 * des échecs répétés. Jamais de code arbitraire : une condition est une donnée validée (type + paramètres bornés), évaluée par des fonctions pures.
 * Rien ici n'écrit de donnée financière, ne modifie un rôle ni ne sanctionne.
 */
export const PRIORITIES = ['LOW', 'NORMAL', 'HIGH'] as const;
export type Priority = (typeof PRIORITIES)[number];
export const PRIORITY_LABELS: Record<Priority, string> = {
  LOW: 'Basse : respecte les heures silencieuses',
  NORMAL: 'Normale : respecte les heures silencieuses',
  HIGH: 'Haute : ignore les heures silencieuses',
};
/** Nombre d'échecs consécutifs (exécutions planifiées) au bout duquel l'automatisation s'arrête seule. */
export const AUTO_STOP_AFTER = 5;
export const MAX_CONDITIONS = 8;

export type Condition =
  | { kind: 'weekday'; days: number[] }
  | { kind: 'hour_between'; from: string; to: string }
  | { kind: 'month_day'; from: number; to: number }
  | { kind: 'min_items'; min: number };

export const CONDITION_KINDS = [
  { kind: 'weekday', label: 'Jour de la semaine', phase: 'before', help: 'Seulement certains jours (heure de Paris).' },
  {
    kind: 'hour_between',
    label: 'Plage horaire',
    phase: 'before',
    help: 'Seulement entre deux heures (heure de Paris, peut passer minuit).',
  },
  { kind: 'month_day', label: 'Jour du mois', phase: 'before', help: 'Seulement entre deux jours du mois (1 à 31).' },
  {
    kind: 'min_items',
    label: 'Nombre minimal d’éléments',
    phase: 'after',
    help: 'Seulement s’il y a au moins N éléments à signaler (évalué après la lecture des données).',
  },
] as const;

export interface SmartView {
  key: string;
  displayName: string | null;
  description: string | null;
  priority: Priority;
  maxRuns: number | null;
  quietStart: string | null;
  quietEnd: string | null;
  conditionMode: 'AND' | 'OR';
  conditions: Condition[];
  workshop: Workshop;
  archivedAt: Date | null;
  consecutiveFailures: number;
  autoStoppedAt: Date | null;
  autoStopReason: string | null;
  updatedBy: string | null;
}

export const DEFAULT_SMART: Omit<SmartView, 'key'> = {
  displayName: null,
  description: null,
  priority: 'NORMAL',
  maxRuns: null,
  quietStart: null,
  quietEnd: null,
  conditionMode: 'AND',
  conditions: [],
  workshop: EMPTY_WORKSHOP,
  archivedAt: null,
  consecutiveFailures: 0,
  autoStoppedAt: null,
  autoStopReason: null,
  updatedBy: null,
};

// ------------------------------------------------------------------------------------------------------------ conditions (pur)

const isInt = (n: unknown, a: number, b: number): n is number => typeof n === 'number' && Number.isInteger(n) && n >= a && n <= b;

/** Valide une liste de conditions venue de l'extérieur ; renvoie la liste nettoyée ou l'index fautif. */
export function parseConditions(input: unknown): { ok: true; conditions: Condition[] } | { ok: false; index: number } {
  if (!Array.isArray(input)) return { ok: false, index: -1 };
  if (input.length > MAX_CONDITIONS) return { ok: false, index: MAX_CONDITIONS };
  const out: Condition[] = [];
  for (const [i, raw] of input.entries()) {
    const c = raw as Record<string, unknown> | null;
    if (!c || typeof c !== 'object') return { ok: false, index: i };
    if (c.kind === 'weekday') {
      const days = c.days;
      if (
        !Array.isArray(days) ||
        days.length === 0 ||
        days.length > 7 ||
        !days.every((d) => isInt(d, 1, 7)) ||
        new Set(days).size !== days.length
      )
        return { ok: false, index: i };
      out.push({ kind: 'weekday', days: [...days].sort() });
    } else if (c.kind === 'hour_between') {
      if (
        typeof c.from !== 'string' ||
        typeof c.to !== 'string' ||
        parseTime(c.from) === null ||
        parseTime(c.to) === null ||
        c.from === c.to
      )
        return { ok: false, index: i };
      out.push({ kind: 'hour_between', from: c.from, to: c.to });
    } else if (c.kind === 'month_day') {
      if (!isInt(c.from, 1, 31) || !isInt(c.to, 1, 31) || c.from > c.to) return { ok: false, index: i };
      out.push({ kind: 'month_day', from: c.from, to: c.to });
    } else if (c.kind === 'min_items') {
      if (!isInt(c.min, 1, 1000)) return { ok: false, index: i };
      out.push({ kind: 'min_items', min: c.min });
    } else return { ok: false, index: i };
  }
  return { ok: true, conditions: out };
}

/** Explication en français d'une condition (affichée dans l'éditeur, l'aperçu et le simulateur). */
export function explainCondition(c: Condition): string {
  switch (c.kind) {
    case 'weekday':
      return `le jour est ${c.days.map((d) => WEEKDAY_LABELS[d]!.toLowerCase()).join(', ')}`;
    case 'hour_between':
      return `l’heure est comprise entre ${c.from} et ${c.to} (heure de Paris)`;
    case 'month_day':
      return c.from === c.to ? `on est le ${c.from} du mois` : `on est entre le ${c.from} et le ${c.to} du mois`;
    case 'min_items':
      return `il y a au moins ${c.min} élément${c.min > 1 ? 's' : ''} à signaler`;
  }
}

function minutesOf(at: Date): number {
  const local = toParisLocal(at);
  return Number(local.slice(11, 13)) * 60 + Number(local.slice(14, 16));
}
const toMin = (s: string): number => Number(s.slice(0, 2)) * 60 + Number(s.slice(3));

/** Plage horaire (heure du clan) qui peut passer minuit ; bornes incluses. */
export function inTimeRange(at: Date, from: string, to: string): boolean {
  const m = minutesOf(at);
  const a = toMin(from);
  const b = toMin(to);
  return a <= b ? m >= a && m <= b : m >= a || m <= b;
}

export interface ConditionResult {
  condition: Condition;
  explanation: string;
  /** `true` / `false`, ou `null` quand elle ne peut être évaluée qu'après la lecture des données (nombre d'éléments inconnu). */
  met: boolean | null;
}

/**
 * Évalue les conditions à l'instant `at`. `count` (nombre d'éléments à signaler) n'est connu qu'après la lecture des données : tant qu'il est
 * absent, la condition correspondante vaut `null` (« inconnue ») et ne bloque pas. Combinaison : ET (toutes) ou OU (au moins une).
 * Aucune condition = toujours remplie.
 */
export function evaluateConditions(
  mode: 'AND' | 'OR',
  conditions: readonly Condition[],
  ctx: { at: Date; count?: number | undefined },
): { met: boolean; results: ConditionResult[] } {
  const results: ConditionResult[] = conditions.map((condition) => {
    let met: boolean | null;
    switch (condition.kind) {
      case 'weekday':
        met = condition.days.includes(zonedParts(ctx.at, CLAN_TIMEZONE).weekday || 7);
        break;
      case 'hour_between':
        met = inTimeRange(ctx.at, condition.from, condition.to);
        break;
      case 'month_day': {
        const day = Number(toParisLocal(ctx.at).slice(8, 10));
        met = day >= condition.from && day <= condition.to;
        break;
      }
      case 'min_items':
        met = ctx.count === undefined ? null : ctx.count >= condition.min;
        break;
    }
    return { condition, explanation: explainCondition(condition), met };
  });
  if (results.length === 0) return { met: true, results };
  const known = results.filter((r) => r.met !== null);
  const met =
    mode === 'AND'
      ? known.every((r) => r.met === true)
      : // OU : si une condition est inconnue, elle n'écarte pas (elle sera tranchée après la lecture des données).
        known.some((r) => r.met === true) || known.length < results.length;
  return { met, results };
}

// ------------------------------------------------------------------------------------------------------------ heures silencieuses

/** Heures silencieuses (heure du clan) : vrai si `at` tombe dans la plage ; une priorité HAUTE les ignore. */
export function inQuietHours(smart: Pick<SmartView, 'quietStart' | 'quietEnd' | 'priority'>, at: Date): boolean {
  if (smart.priority === 'HIGH' || !smart.quietStart || !smart.quietEnd || smart.quietStart === smart.quietEnd) return false;
  const m = minutesOf(at);
  const a = toMin(smart.quietStart);
  const b = toMin(smart.quietEnd);
  return a < b ? m >= a && m < b : m >= a || m < b;
}

/** Prochain instant (au plus 24 h plus tard, par pas d'une minute) qui n'est plus dans les heures silencieuses. */
export function quietEndsAt(smart: Pick<SmartView, 'quietStart' | 'quietEnd' | 'priority'>, from: Date): Date {
  let t = from.getTime();
  for (let i = 0; i < 24 * 60 && inQuietHours(smart, new Date(t)); i++) t += 60_000;
  return new Date(t);
}

// ------------------------------------------------------------------------------------------------------------ explications et incompatibilités

export interface RuleExplanation {
  when: string;
  conditions: string[];
  then: string;
  notes: string[];
}

interface CfgLike {
  params: Record<string, string | number | boolean>;
  days: readonly number[];
  windowStart: string | null;
  windowEnd: string | null;
}
type SmartLike = Pick<SmartView, 'conditionMode' | 'conditions' | 'quietStart' | 'quietEnd' | 'priority' | 'maxRuns'>;

const SCHEDULE_TEXT: Record<AutomationDef['schedule'], string> = {
  daily: 'chaque jour',
  weekly: 'chaque semaine',
  monthly: 'chaque mois',
  interval: 'à intervalle régulier',
};

/** Phrase QUAND / SI / ALORS en français pour une automatisation et ses réglages (lecture seule, aucune donnée de membre). */
export function explainRule(def: AutomationDef, cfg: CfgLike, smart: SmartLike): RuleExplanation {
  const time = typeof cfg.params.time === 'string' ? ` à ${cfg.params.time}` : '';
  const every = typeof cfg.params.everyMinutes === 'number' ? ` (vérification toutes les ${cfg.params.everyMinutes} min)` : '';
  const weekday = typeof cfg.params.weekday === 'number' ? ` le ${WEEKDAY_LABELS[cfg.params.weekday]?.toLowerCase() ?? ''}` : '';
  const notes: string[] = [];
  if (cfg.days.length) notes.push(`Jours autorisés : ${cfg.days.map((d) => WEEKDAY_LABELS[d]!.toLowerCase()).join(', ')}.`);
  if (cfg.windowStart && cfg.windowEnd) notes.push(`Plage horaire : ${cfg.windowStart}–${cfg.windowEnd}.`);
  if (smart.quietStart && smart.quietEnd)
    notes.push(
      smart.priority === 'HIGH'
        ? `Heures silencieuses ${smart.quietStart}–${smart.quietEnd} ignorées (priorité haute).`
        : `Aucun envoi pendant les heures silencieuses ${smart.quietStart}–${smart.quietEnd} : il est repoussé à la fin de la plage.`,
    );
  if (smart.maxRuns)
    notes.push(`Au plus ${smart.maxRuns} envoi${smart.maxRuns > 1 ? 's' : ''} au total, puis l’automatisation s’arrête d’elle-même.`);
  notes.push(`Après ${AUTO_STOP_AFTER} échecs consécutifs, elle s’arrête seule et attend votre reprise.`);
  return {
    when: `${SCHEDULE_TEXT[def.schedule]}${weekday}${time}${every}`.trim(),
    conditions: smart.conditions.map((c) => explainCondition(c)),
    then: `publier « ${def.label} » dans le salon choisi (confidentialité revérifiée à chaque envoi, jamais de mention de masse)`,
    notes,
  };
}

export interface ConfigIssue {
  code: string;
  level: 'error' | 'warning';
  message: string;
}

/** Détecte les configurations incompatibles ou sans effet (avant l'enregistrement). Pur. */
export function detectIssues(def: AutomationDef, cfg: CfgLike, smart: SmartLike): ConfigIssue[] {
  const out: ConfigIssue[] = [];
  const weekdayConds = smart.conditions.filter((c): c is Extract<Condition, { kind: 'weekday' }> => c.kind === 'weekday');
  if (smart.conditionMode === 'AND' && cfg.days.length > 0)
    for (const w of weekdayConds)
      if (!w.days.some((d) => cfg.days.includes(d)))
        out.push({
          code: 'days_conflict',
          level: 'error',
          message:
            'La condition « jour de la semaine » et les jours autorisés n’ont aucun jour en commun : l’automatisation ne s’exécuterait jamais.',
        });
  if (def.schedule === 'weekly' && typeof cfg.params.weekday === 'number' && smart.conditionMode === 'AND') {
    for (const w of weekdayConds)
      if (!w.days.includes(cfg.params.weekday))
        out.push({
          code: 'weekday_conflict',
          level: 'error',
          message: `Elle est prévue le ${WEEKDAY_LABELS[cfg.params.weekday]!.toLowerCase()}, jour exclu par vos conditions : elle ne s’exécuterait jamais.`,
        });
    if (cfg.days.length > 0 && !cfg.days.includes(cfg.params.weekday))
      out.push({
        code: 'days_exclude_schedule',
        level: 'error',
        message: 'Le jour de la programmation n’est pas dans les jours autorisés.',
      });
  }
  if (
    typeof cfg.params.time === 'string' &&
    parseTime(cfg.params.time) !== null &&
    smart.priority !== 'HIGH' &&
    smart.quietStart &&
    smart.quietEnd
  ) {
    const m = toMin(cfg.params.time);
    const a = toMin(smart.quietStart);
    const b = toMin(smart.quietEnd);
    const inside = a < b ? m >= a && m < b : m >= a || m < b;
    if (inside)
      out.push({
        code: 'quiet_overlap',
        level: 'warning',
        message:
          'L’heure de la programmation tombe dans les heures silencieuses : l’envoi sera repoussé à leur fin (ou passez la priorité à « haute »).',
      });
  }
  const hour = smart.conditions.find((c): c is Extract<Condition, { kind: 'hour_between' }> => c.kind === 'hour_between');
  if (hour && smart.conditionMode === 'AND' && typeof cfg.params.time === 'string' && parseTime(cfg.params.time) !== null) {
    const m = toMin(cfg.params.time);
    const a = toMin(hour.from);
    const b = toMin(hour.to);
    if (!(a <= b ? m >= a && m <= b : m >= a || m <= b))
      out.push({
        code: 'hour_conflict',
        level: 'error',
        message: 'L’heure de la programmation est hors de la plage horaire exigée par vos conditions.',
      });
  }
  if (smart.conditions.filter((c) => c.kind === 'min_items').length > 1)
    out.push({
      code: 'duplicate_min_items',
      level: 'warning',
      message: 'Plusieurs conditions « nombre minimal » : seule la plus exigeante compte.',
    });
  return out;
}

// ------------------------------------------------------------------------------------------------------------ persistance

type Row = NonNullable<Awaited<ReturnType<Db['automationSmart']['findUnique']>>>;

function toView(key: string, row: Row | null): SmartView {
  if (!row) return { key, ...DEFAULT_SMART };
  const parsed = parseConditions(row.conditions);
  return {
    key,
    displayName: row.displayName,
    description: row.description,
    priority: (PRIORITIES as readonly string[]).includes(row.priority) ? (row.priority as Priority) : 'NORMAL',
    maxRuns: row.maxRuns,
    quietStart: row.quietStart,
    quietEnd: row.quietEnd,
    conditionMode: row.conditionMode === 'OR' ? 'OR' : 'AND',
    conditions: parsed.ok ? parsed.conditions : [],
    workshop: (() => {
      const w = parseWorkshop(row.workshop);
      return w.ok ? w.workshop : EMPTY_WORKSHOP;
    })(),
    archivedAt: row.archivedAt,
    consecutiveFailures: row.consecutiveFailures,
    autoStoppedAt: row.autoStoppedAt,
    autoStopReason: row.autoStopReason,
    updatedBy: row.updatedBy,
  };
}

export async function getSmart(db: Db, key: string): Promise<SmartView | null> {
  if (!getAutomation(key)) return null;
  return toView(key, await db.automationSmart.findUnique({ where: { key } }));
}

export async function listSmart(db: Db): Promise<Map<string, SmartView>> {
  const rows = await db.automationSmart.findMany();
  const byKey = new Map<string, Row>();
  for (const row of rows) byKey.set(row.key, row);
  const out = new Map<string, SmartView>();
  for (const def of AUTOMATIONS) out.set(def.key, toView(def.key, byKey.get(def.key) ?? null));
  return out;
}

/** Une automatisation est « active » pour le moteur seulement si elle n'est ni archivée ni arrêtée automatiquement. */
export const isRunnable = (s: Pick<SmartView, 'archivedAt' | 'autoStoppedAt'>): boolean => !s.archivedAt && !s.autoStoppedAt;

export interface SmartPatch {
  displayName?: string | null | undefined;
  description?: string | null | undefined;
  priority?: Priority | undefined;
  maxRuns?: number | null | undefined;
  quietStart?: string | null | undefined;
  quietEnd?: string | null | undefined;
  conditionMode?: 'AND' | 'OR' | undefined;
  conditions?: unknown;
  workshop?: unknown;
}

// eslint-disable-next-line no-control-regex -- nettoyage volontaire des caractères de contrôle et invisibles
const CONTROL = /[\u0000-\u001f\u007f-\u009f\u200b-\u200f\u202a-\u202e\u2066-\u2069\ufeff]/gu;
const cleanText = (s: string): string => s.replace(CONTROL, ' ').trim();

export type SmartResult =
  | { ok: true; smart: SmartView; issues: ConfigIssue[] }
  | { ok: false; code: 'unknown_automation' | 'invalid'; field?: string; issues?: ConfigIssue[] };

/** Valide un patch (sans écrire). */
export function validateSmartPatch(patch: SmartPatch): { ok: true } | { ok: false; field: string } {
  if (
    patch.displayName !== undefined &&
    patch.displayName !== null &&
    (cleanText(patch.displayName).length < 1 || patch.displayName.length > 80)
  )
    return { ok: false, field: 'displayName' };
  if (patch.description !== undefined && patch.description !== null && patch.description.length > 300)
    return { ok: false, field: 'description' };
  if (patch.priority !== undefined && !(PRIORITIES as readonly string[]).includes(patch.priority)) return { ok: false, field: 'priority' };
  if (patch.maxRuns !== undefined && patch.maxRuns !== null && !isInt(patch.maxRuns, 1, 100000)) return { ok: false, field: 'maxRuns' };
  const qs = patch.quietStart;
  const qe = patch.quietEnd;
  if (qs !== undefined || qe !== undefined) {
    const bothNull = (qs ?? null) === null && (qe ?? null) === null;
    const bothSet = typeof qs === 'string' && typeof qe === 'string' && parseTime(qs) !== null && parseTime(qe) !== null && qs !== qe;
    if (!bothNull && !bothSet) return { ok: false, field: 'quietStart' };
  }
  if (patch.conditionMode !== undefined && !(['AND', 'OR'] as string[]).includes(patch.conditionMode))
    return { ok: false, field: 'conditionMode' };
  if (patch.conditions !== undefined && !parseConditions(patch.conditions).ok) return { ok: false, field: 'conditions' };
  if (patch.workshop !== undefined) {
    const w = parseWorkshop(patch.workshop);
    if (!w.ok) return { ok: false, field: `workshop.${w.field}` };
  }
  return { ok: true };
}

interface Actor {
  discordId: string;
  username: string;
  ip?: string | null;
}

/**
 * Enregistre les réglages étendus d'une automatisation. Une configuration qui ne pourrait jamais s'exécuter (erreur d'incompatibilité) est refusée ;
 * les avertissements sont renvoyés. Audit : noms de champs seulement.
 */
export async function saveSmart(prisma: Db, actor: Actor, key: string, patch: SmartPatch, cfgForChecks: CfgLike): Promise<SmartResult> {
  const def = getAutomation(key);
  if (!def) return { ok: false, code: 'unknown_automation' };
  const valid = validateSmartPatch(patch);
  if (!valid.ok) return { ok: false, code: 'invalid', field: valid.field };
  return inTransaction(prisma, async (tx) => {
    await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtextextended(${'automation:' + key}, 0))`;
    const cur = toView(key, await tx.automationSmart.findUnique({ where: { key } }));
    const conditions =
      patch.conditions === undefined
        ? cur.conditions
        : (parseConditions(patch.conditions) as { ok: true; conditions: Condition[] }).conditions;
    const next = {
      displayName: patch.displayName === undefined ? cur.displayName : patch.displayName === null ? null : cleanText(patch.displayName),
      description: patch.description === undefined ? cur.description : patch.description === null ? null : cleanText(patch.description),
      priority: patch.priority ?? cur.priority,
      maxRuns: patch.maxRuns === undefined ? cur.maxRuns : patch.maxRuns,
      quietStart: patch.quietStart === undefined ? cur.quietStart : patch.quietStart,
      quietEnd: patch.quietEnd === undefined ? cur.quietEnd : patch.quietEnd,
      conditionMode: patch.conditionMode ?? cur.conditionMode,
      conditions,
      workshop: patch.workshop === undefined ? cur.workshop : (parseWorkshop(patch.workshop) as { ok: true; workshop: Workshop }).workshop,
    };
    if (next.displayName === '') next.displayName = null;
    const issues = detectIssues(def, cfgForChecks, next);
    if (issues.some((i) => i.level === 'error')) return { ok: false as const, code: 'invalid' as const, field: 'conditions', issues };
    const data = {
      ...next,
      conditions: next.conditions as unknown as Prisma.InputJsonValue,
      workshop: next.workshop as unknown as Prisma.InputJsonValue,
      updatedBy: actor.discordId,
    };
    const row = await tx.automationSmart.upsert({ where: { key }, create: { key, ...data }, update: data });
    const changed = (Object.keys(next) as (keyof typeof next)[]).filter((f) => JSON.stringify(next[f]) !== JSON.stringify(cur[f]));
    await writeAudit(tx, {
      category: 'SYSTEM',
      action: 'automation.smart',
      actorDiscordId: actor.discordId,
      actorName: actor.username,
      targetType: 'automation',
      targetId: key,
      details: { changed },
      ip: actor.ip ?? null,
    });
    return { ok: true as const, smart: toView(key, row), issues };
  });
}

/** Archive (désactive de force) ou restaure une automatisation. Restaurer ne la réactive pas : l'administrateur décide. */
export async function setArchived(
  prisma: PrismaClient,
  actor: Actor,
  key: string,
  archived: boolean,
  now: Date,
): Promise<{ ok: true } | { ok: false; code: 'unknown_automation' }> {
  if (!getAutomation(key)) return { ok: false, code: 'unknown_automation' };
  await prisma.$transaction(async (tx) => {
    await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtextextended(${'automation:' + key}, 0))`;
    await tx.automationSmart.upsert({
      where: { key },
      create: { key, archivedAt: archived ? now : null, updatedBy: actor.discordId },
      update: { archivedAt: archived ? now : null, updatedBy: actor.discordId },
    });
    // Archiver désactive aussi la programmation : plus aucune exécution créée, aucune activation silencieuse à la restauration.
    if (archived) await tx.automationConfig.updateMany({ where: { key }, data: { enabled: false, enabledSince: null } });
    await writeAudit(tx, {
      category: 'SYSTEM',
      action: archived ? 'automation.archived' : 'automation.restored',
      actorDiscordId: actor.discordId,
      actorName: actor.username,
      targetType: 'automation',
      targetId: key,
      details: {},
      ip: actor.ip ?? null,
    });
  });
  return { ok: true };
}

/** Reprise CONTRÔLÉE après un arrêt automatique : remet le compteur à zéro ; l'automatisation reste désactivée jusqu'à une réactivation explicite. */
export async function resumeAutomation(
  prisma: PrismaClient,
  actor: Actor,
  key: string,
): Promise<{ ok: true; wasStopped: boolean } | { ok: false; code: 'unknown_automation' }> {
  if (!getAutomation(key)) return { ok: false, code: 'unknown_automation' };
  const stopped = await prisma.$transaction(async (tx) => {
    await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtextextended(${'automation:' + key}, 0))`;
    const cur = await tx.automationSmart.findUnique({ where: { key }, select: { autoStoppedAt: true } });
    await tx.automationSmart.upsert({
      where: { key },
      create: { key, updatedBy: actor.discordId },
      update: { consecutiveFailures: 0, autoStoppedAt: null, autoStopReason: null, updatedBy: actor.discordId },
    });
    // Reprise : jamais d'envoi rétroactif, `enabledSince` repart de zéro à la prochaine activation.
    await tx.automationConfig.updateMany({ where: { key }, data: { enabled: false, enabledSince: null } });
    await writeAudit(tx, {
      category: 'SYSTEM',
      action: 'automation.resumed',
      actorDiscordId: actor.discordId,
      actorName: actor.username,
      targetType: 'automation',
      targetId: key,
      details: { wasStopped: (cur?.autoStoppedAt ?? null) !== null },
      ip: actor.ip ?? null,
    });
    return (cur?.autoStoppedAt ?? null) !== null;
  });
  return { ok: true, wasStopped: stopped };
}

/**
 * Résultat d'une exécution PLANIFIÉE (appelé par le moteur) : un envoi réussi remet le compteur à zéro ; un échec l'incrémente et, au seuil,
 * arrête l'automatisation (`autoStoppedAt`) — le moteur ne planifie ni n'exécute plus rien tant qu'un administrateur n'a pas repris.
 * Atomique (une seule requête SQL) : deux échecs simultanés ne se perdent pas. Retourne `true` si l'arrêt automatique vient d'avoir lieu.
 */
export async function recordRunOutcome(db: Db, key: string, ok: boolean, code: string | null, now: Date): Promise<boolean> {
  if (ok) {
    await db.$executeRaw`UPDATE "AutomationSmart" SET "consecutiveFailures" = 0 WHERE "key" = ${key} AND "consecutiveFailures" <> 0`;
    return false;
  }
  const stopCode = (code ?? 'unknown').slice(0, 60);
  const rows = await db.$queryRaw<{ stopped: boolean }[]>`
    INSERT INTO "AutomationSmart" ("key", "consecutiveFailures", "updatedAt")
    VALUES (${key}, 1, ${now})
    ON CONFLICT ("key") DO UPDATE SET
      "consecutiveFailures" = "AutomationSmart"."consecutiveFailures" + 1,
      "autoStoppedAt" = CASE WHEN "AutomationSmart"."autoStoppedAt" IS NULL AND "AutomationSmart"."consecutiveFailures" + 1 >= ${AUTO_STOP_AFTER}
                             THEN ${now} ELSE "AutomationSmart"."autoStoppedAt" END,
      "autoStopReason" = CASE WHEN "AutomationSmart"."autoStoppedAt" IS NULL AND "AutomationSmart"."consecutiveFailures" + 1 >= ${AUTO_STOP_AFTER}
                              THEN ${stopCode} ELSE "AutomationSmart"."autoStopReason" END
    RETURNING ("autoStoppedAt" = ${now} AND "consecutiveFailures" = ${AUTO_STOP_AFTER}) AS stopped`;
  return rows[0]?.stopped === true;
}

// ------------------------------------------------------------------------------------------------------------ export / import (sans secret)

export const EXPORT_VERSION = 1;
export interface AutomationExport {
  version: number;
  automation: string;
  params: Record<string, string | number | boolean>;
  title: string | null;
  body: string | null;
  color: number | null;
  delivery: 'full' | 'anonymous';
  days: number[];
  windowStart: string | null;
  windowEnd: string | null;
  smart: {
    displayName: string | null;
    description: string | null;
    priority: Priority;
    maxRuns: number | null;
    quietStart: string | null;
    quietEnd: string | null;
    conditionMode: 'AND' | 'OR';
    conditions: Condition[];
    workshop: Workshop;
  };
}

/**
 * Exporte une configuration SANS secret et SANS identifiant propre au serveur : ni salon, ni rôle, ni identifiant d'administrateur, ni jeton.
 * Importée, elle ne peut jamais activer une automatisation ni choisir un salon.
 */
export function buildExport(
  key: string,
  cfg: {
    params: Record<string, string | number | boolean>;
    title: string | null;
    body: string | null;
    color: number | null;
    delivery: 'full' | 'anonymous';
    days: readonly number[];
    windowStart: string | null;
    windowEnd: string | null;
  },
  smart: SmartView,
): AutomationExport {
  return {
    version: EXPORT_VERSION,
    automation: key,
    params: cfg.params,
    title: cfg.title,
    body: cfg.body,
    color: cfg.color,
    delivery: cfg.delivery,
    days: [...cfg.days],
    windowStart: cfg.windowStart,
    windowEnd: cfg.windowEnd,
    smart: {
      displayName: smart.displayName,
      description: smart.description,
      priority: smart.priority,
      maxRuns: smart.maxRuns,
      quietStart: smart.quietStart,
      quietEnd: smart.quietEnd,
      conditionMode: smart.conditionMode,
      conditions: smart.conditions,
      workshop: smart.workshop,
    },
  };
}

/** Valide un export venu de l'extérieur ; renvoie le champ fautif. Toute clé inconnue est refusée (pas de donnée cachée). */
export function parseExport(input: unknown): { ok: true; data: AutomationExport } | { ok: false; field: string } {
  const o = input as Record<string, unknown> | null;
  if (!o || typeof o !== 'object' || Array.isArray(o)) return { ok: false, field: 'root' };
  const allowed = new Set([
    'version',
    'automation',
    'params',
    'title',
    'body',
    'color',
    'delivery',
    'days',
    'windowStart',
    'windowEnd',
    'smart',
  ]);
  for (const k of Object.keys(o)) if (!allowed.has(k)) return { ok: false, field: k };
  if (o.version !== EXPORT_VERSION) return { ok: false, field: 'version' };
  if (typeof o.automation !== 'string' || !getAutomation(o.automation)) return { ok: false, field: 'automation' };
  const smart = o.smart as Record<string, unknown> | null;
  if (!smart || typeof smart !== 'object') return { ok: false, field: 'smart' };
  const sp: SmartPatch = {
    displayName: (smart.displayName ?? null) as string | null,
    description: (smart.description ?? null) as string | null,
    priority: smart.priority as Priority,
    maxRuns: (smart.maxRuns ?? null) as number | null,
    quietStart: (smart.quietStart ?? null) as string | null,
    quietEnd: (smart.quietEnd ?? null) as string | null,
    conditionMode: smart.conditionMode as 'AND' | 'OR',
    conditions: smart.conditions,
    workshop: smart.workshop,
  };
  const v = validateSmartPatch(sp);
  if (!v.ok) return { ok: false, field: `smart.${v.field}` };
  const conds = parseConditions(smart.conditions);
  if (!conds.ok) return { ok: false, field: 'smart.conditions' };
  const ws = parseWorkshop(smart.workshop);
  if (!ws.ok) return { ok: false, field: `smart.workshop.${ws.field}` };
  return {
    ok: true,
    data: {
      version: EXPORT_VERSION,
      automation: o.automation,
      params: (o.params ?? {}) as AutomationExport['params'],
      title: (o.title ?? null) as string | null,
      body: (o.body ?? null) as string | null,
      color: (o.color ?? null) as number | null,
      // Échec sûr : un fichier sans mode de diffusion valide est importé en mode anonymisé (jamais en envoi complet par défaut).
      delivery: o.delivery === 'full' ? 'full' : 'anonymous',
      days: Array.isArray(o.days) ? (o.days as number[]) : [],
      windowStart: (o.windowStart ?? null) as string | null,
      windowEnd: (o.windowEnd ?? null) as string | null,
      smart: {
        displayName: sp.displayName ?? null,
        description: sp.description ?? null,
        priority: sp.priority!,
        maxRuns: sp.maxRuns ?? null,
        quietStart: sp.quietStart ?? null,
        quietEnd: sp.quietEnd ?? null,
        conditionMode: sp.conditionMode!,
        conditions: conds.conditions,
        workshop: ws.workshop,
      },
    },
  };
}
