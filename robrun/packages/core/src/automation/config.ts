import type { Db, Prisma } from '@robrun/db';
import { writeAudit } from '../audit';
import { isSnowflake } from '../discord/snowflake';
import { AUTOMATIONS, getAutomation, type AutomationDef, type ParamSpec } from './constants';
import { parseTime } from './schedule';
import { checkTemplate } from './template';
import { authorizeFullDelivery, configHashOf, revokeStaleWaiver } from './waivers';

export type ParamValue = string | number | boolean;
export type Params = Record<string, ParamValue>;

export interface AutomationConfigView {
  key: string;
  enabled: boolean;
  enabledSince: Date | null;
  channelId: string | null;
  roleIds: string[];
  params: Params;
  /** Réglages avancés (phase 10.3) : tous facultatifs, valeurs par défaut = comportement d'origine. */
  title: string | null;
  body: string | null;
  color: number | null;
  mentionRoleIds: string[];
  delivery: Delivery;
  days: number[];
  windowStart: string | null;
  windowEnd: string | null;
  updatedBy: string | null;
  updatedAt: Date | null;
}

export const DELIVERIES = ['full', 'anonymous'] as const;
export type Delivery = (typeof DELIVERIES)[number];
export const DELIVERY_LABELS: Record<Delivery, string> = {
  full: 'Message complet',
  anonymous: 'Anonymisé (aucune donnée, simple invitation à consulter le site)',
};

export const defaultParams = (def: AutomationDef): Params => Object.fromEntries(def.params.map((p) => [p.name, p.default]));

const AMOUNT = /^[1-9]\d{0,15}$/;

function checkParam(spec: ParamSpec, raw: unknown): { ok: true; value: ParamValue } | { ok: false } {
  switch (spec.type) {
    case 'time':
      return parseTime(raw) !== null ? { ok: true, value: raw as string } : { ok: false };
    case 'weekday':
    case 'int': {
      const n = typeof raw === 'string' && /^\d+$/.test(raw) ? Number(raw) : raw;
      const lo = spec.type === 'weekday' ? 1 : (spec.min ?? 0);
      const hi = spec.type === 'weekday' ? 7 : (spec.max ?? 1_000_000);
      return typeof n === 'number' && Number.isInteger(n) && n >= lo && n <= hi ? { ok: true, value: n } : { ok: false };
    }
    case 'amount':
      if (raw === '' || raw === null || raw === undefined) return { ok: true, value: '' };
      // Montant exact en chaîne (jamais de Number) : 1..10^15 comme le reste de l'application.
      return typeof raw === 'string' && AMOUNT.test(raw) && BigInt(raw) <= 10n ** 15n ? { ok: true, value: raw } : { ok: false };
    case 'bool':
      return typeof raw === 'boolean' ? { ok: true, value: raw } : { ok: false };
    case 'select':
      return typeof raw === 'string' && (spec.options ?? []).some((o) => o.value === raw) ? { ok: true, value: raw } : { ok: false };
  }
}

/** Valide les paramètres reçus : tout paramètre inconnu ou hors bornes est refusé ; les absents prennent la valeur par défaut. */
export function normalizeParams(def: AutomationDef, input: unknown): { ok: true; params: Params } | { ok: false; field: string } {
  const source = input && typeof input === 'object' && !Array.isArray(input) ? (input as Record<string, unknown>) : {};
  const known = new Set(def.params.map((p) => p.name));
  for (const name of Object.keys(source)) if (!known.has(name)) return { ok: false, field: name };
  const params: Params = {};
  for (const spec of def.params) {
    const raw = spec.name in source ? source[spec.name] : spec.default;
    const checked = checkParam(spec, raw);
    if (!checked.ok) return { ok: false, field: spec.name };
    params[spec.name] = checked.value;
  }
  return { ok: true, params };
}

type Row = Awaited<ReturnType<Db['automationConfig']['findUnique']>>;

function view(automationKey: string, def: AutomationDef, row: Row): AutomationConfigView {
  const stored =
    row && typeof row.params === 'object' && row.params && !Array.isArray(row.params) ? (row.params as Record<string, unknown>) : {};
  const merged = normalizeParams(def, stored);
  return {
    key: automationKey,
    enabled: row?.enabled ?? false,
    enabledSince: row?.enabledSince ?? null,
    channelId: row?.channelId ?? null,
    roleIds: row?.roleIds ?? [],
    // Un paramètre stocké devenu invalide (catalogue modifié) retombe sur les valeurs par défaut plutôt que de planter le bot.
    params: merged.ok ? merged.params : defaultParams(def),
    title: row?.title ?? null,
    body: row?.body ?? null,
    color: row?.color ?? null,
    mentionRoleIds: row?.mentionRoleIds ?? [],
    delivery: row?.delivery === 'anonymous' ? 'anonymous' : 'full',
    days: row?.days ?? [],
    windowStart: row?.windowStart ?? null,
    windowEnd: row?.windowEnd ?? null,
    updatedBy: row?.updatedBy ?? null,
    updatedAt: row?.updatedAt ?? null,
  };
}

/**
 * Exécute `fn` dans une transaction. Si `db` est DÉJÀ une transaction (appelant qui regroupe plusieurs écritures : import, duplication),
 * `fn` s'y joint : tout réussit ou tout est annulé. Les verrous advisory de transaction sont ré-entrants dans la même session.
 */
export function inTransaction<T>(db: Db, fn: (tx: Prisma.TransactionClient) => Promise<T>): Promise<T> {
  if ('$transaction' in db) return db.$transaction(fn);
  return fn(db);
}

export async function getAutomationConfig(db: Db, automationKey: string): Promise<AutomationConfigView | null> {
  const def = getAutomation(automationKey);
  if (!def) return null;
  return view(automationKey, def, await db.automationConfig.findUnique({ where: { key: automationKey } }));
}

export async function listAutomationConfigs(db: Db): Promise<AutomationConfigView[]> {
  const rows = await db.automationConfig.findMany();
  const byKey = new Map(rows.map((r) => [r.key, r]));
  return AUTOMATIONS.map((def) => view(def.key, def, byKey.get(def.key) ?? null));
}

export interface ConfigPatch {
  enabled?: boolean | undefined;
  channelId?: string | null | undefined;
  roleIds?: string[] | undefined;
  params?: unknown;
  title?: string | null | undefined;
  body?: string | null | undefined;
  color?: number | null | undefined;
  mentionRoleIds?: string[] | undefined;
  delivery?: Delivery | undefined;
  days?: number[] | undefined;
  windowStart?: string | null | undefined;
  windowEnd?: string | null | undefined;
  /** Restaure les valeurs par défaut (paramètres, textes, rôles, jours, plage, diffusion) ; l'état et le salon sont conservés. */
  reset?: boolean | undefined;
}

/** Champs de ConfigPatch réservés aux réglages avancés (permission `automation.advanced`). */
export const ADVANCED_FIELDS = [
  'title',
  'body',
  'color',
  'mentionRoleIds',
  'delivery',
  'days',
  'windowStart',
  'windowEnd',
  'reset',
] as const;
export const touchesAdvanced = (patch: ConfigPatch): boolean => ADVANCED_FIELDS.some((f) => patch[f] !== undefined);

/** Valide les réglages avancés ; renvoie le champ fautif. */
export function validateAdvanced(def: AutomationDef, patch: ConfigPatch): { ok: true } | { ok: false; field: string } {
  if (patch.title !== undefined && patch.title !== null) {
    if (patch.title.length > 100 || patch.title.trim() === '' || !checkTemplate(patch.title).ok) return { ok: false, field: 'title' };
  }
  if (patch.body !== undefined && patch.body !== null) {
    if (patch.body.length > 800 || patch.body.trim() === '' || !checkTemplate(patch.body).ok) return { ok: false, field: 'body' };
  }
  if (patch.color !== undefined && patch.color !== null && !(Number.isInteger(patch.color) && patch.color >= 0 && patch.color <= 0xffffff))
    return { ok: false, field: 'color' };
  if (patch.mentionRoleIds !== undefined) {
    const u = new Set(patch.mentionRoleIds);
    if (u.size !== patch.mentionRoleIds.length || u.size > 5 || !patch.mentionRoleIds.every(isSnowflake))
      return { ok: false, field: 'mentionRoleIds' };
  }
  if (patch.delivery !== undefined && !(DELIVERIES as readonly string[]).includes(patch.delivery)) return { ok: false, field: 'delivery' };
  if (patch.days !== undefined) {
    const u = new Set(patch.days);
    if (u.size !== patch.days.length || !patch.days.every((d) => Number.isInteger(d) && d >= 1 && d <= 7))
      return { ok: false, field: 'days' };
  }
  const ws = patch.windowStart;
  const we = patch.windowEnd;
  if (ws !== undefined || we !== undefined) {
    const a = ws === undefined ? undefined : ws;
    const b = we === undefined ? undefined : we;
    const bothNull = a === null && b === null;
    const bothSet = typeof a === 'string' && typeof b === 'string' && parseTime(a) !== null && parseTime(b) !== null && a !== b;
    if (!bothNull && !bothSet) return { ok: false, field: 'windowStart' };
  }
  void def;
  return { ok: true };
}

export type SaveConfigResult =
  | { ok: true; config: AutomationConfigView }
  | {
      ok: false;
      code:
        | 'unknown_automation'
        | 'invalid_channel'
        | 'invalid_roles'
        | 'invalid_params'
        | 'invalid_advanced'
        | 'channel_required'
        | 'roles_required'
        | 'concurrent_change';
      field?: string;
    };

/**
 * Enregistre la configuration d'UNE automatisation. Désactivée par défaut ; l'activation exige un salon (et des rôles si
 * l'automatisation en demande). `enabledSince` est posé à l'activation : une occurrence antérieure n'est jamais rattrapée.
 * La confidentialité du salon est vérifiée par l'appelant (Discord) ET de nouveau à chaque envoi.
 */
export async function saveAutomationConfig(
  prisma: Db,
  actor: { discordId: string; username: string; ip?: string | null },
  automationKey: string,
  patch: ConfigPatch,
  now: Date,
  /** Administrateur principal ayant confirmé l'envoi complet vers un salon non réservé : autorisation créée dans CETTE transaction. */
  options: { authorizeFull?: boolean; expectedHash?: string } = {},
): Promise<SaveConfigResult> {
  const def = getAutomation(automationKey);
  if (!def) return { ok: false, code: 'unknown_automation' };
  if (patch.channelId !== undefined && patch.channelId !== null && !isSnowflake(patch.channelId))
    return { ok: false, code: 'invalid_channel' };
  if (patch.roleIds !== undefined) {
    const unique = new Set(patch.roleIds);
    const bad =
      def.roles === 'none'
        ? patch.roleIds.length > 0
        : unique.size !== patch.roleIds.length || unique.size > (def.mentionRole ? 1 : 25) || !patch.roleIds.every(isSnowflake);
    if (bad) return { ok: false, code: 'invalid_roles' };
  }
  const adv = validateAdvanced(def, patch);
  if (!adv.ok) return { ok: false, code: 'invalid_advanced', field: adv.field };
  return inTransaction(prisma, async (tx) => {
    // Une automatisation à la fois : deux enregistrements simultanés se suivent (pas de doublon de dérogation).
    await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtextextended(${'automation:' + automationKey}, 0))`;
    const current = view(automationKey, def, await tx.automationConfig.findUnique({ where: { key: automationKey } }));
    let params = current.params;
    if (patch.reset === true) params = defaultParams(def);
    if (patch.params !== undefined) {
      const checked = normalizeParams(def, patch.params);
      if (!checked.ok) return { ok: false as const, code: 'invalid_params' as const, field: checked.field };
      params = checked.params;
    }
    const reset = patch.reset === true;
    const next = {
      enabled: patch.enabled ?? current.enabled,
      channelId: patch.channelId === undefined ? current.channelId : patch.channelId,
      roleIds: reset ? [] : (patch.roleIds ?? current.roleIds),
      title: reset ? null : patch.title === undefined ? current.title : patch.title,
      body: reset ? null : patch.body === undefined ? current.body : patch.body,
      color: reset ? null : patch.color === undefined ? current.color : patch.color,
      mentionRoleIds: reset ? [] : (patch.mentionRoleIds ?? current.mentionRoleIds),
      delivery: reset ? ('full' as const) : (patch.delivery ?? current.delivery),
      days: reset ? [] : (patch.days ?? current.days),
      windowStart: reset ? null : patch.windowStart === undefined ? current.windowStart : patch.windowStart,
      windowEnd: reset ? null : patch.windowEnd === undefined ? current.windowEnd : patch.windowEnd,
    };
    if (next.enabled && !next.channelId) return { ok: false as const, code: 'channel_required' as const };
    if (next.enabled && def.roles === 'required' && next.roleIds.length === 0)
      return { ok: false as const, code: 'roles_required' as const };
    const enabledSince = next.enabled ? (current.enabled ? current.enabledSince : now) : null;
    const data = {
      enabled: next.enabled,
      enabledSince,
      channelId: next.channelId,
      roleIds: next.roleIds,
      params: params as Prisma.InputJsonValue,
      title: next.title,
      body: next.body,
      color: next.color,
      mentionRoleIds: next.mentionRoleIds,
      delivery: next.delivery,
      days: [...next.days].sort(),
      windowStart: next.windowStart,
      windowEnd: next.windowEnd,
      updatedBy: actor.discordId,
    };
    const row = await tx.automationConfig.upsert({ where: { key: automationKey }, create: { key: automationKey, ...data }, update: data });
    // Ce que l'administrateur a vu et vérifié doit être exactement ce qui est enregistré (réglages modifiés entre-temps = refus).
    if (options.expectedHash !== undefined && configHashOf(automationKey, next) !== options.expectedHash)
      return { ok: false as const, code: 'concurrent_change' as const };
    // Dérogation d'envoi complet : créée ou retirée dans la MÊME transaction que la configuration (tout ou rien).
    const waiverFields = { ...next, channelId: next.channelId };
    if (options.authorizeFull === true && next.delivery === 'full' && next.channelId)
      await authorizeFullDelivery(tx, actor, automationKey, { ...waiverFields, channelId: next.channelId }, now);
    else await revokeStaleWaiver(tx, actor, automationKey, waiverFields, now);
    // Audit : identifiants et noms de champs seulement (jamais les valeurs saisies).
    const changed = [
      next.enabled !== current.enabled && 'enabled',
      next.channelId !== current.channelId && 'channelId',
      next.roleIds.join() !== current.roleIds.join() && 'roleIds',
      JSON.stringify(params) !== JSON.stringify(current.params) && 'params',
      next.title !== current.title && 'title',
      next.body !== current.body && 'body',
      next.color !== current.color && 'color',
      next.mentionRoleIds.join() !== current.mentionRoleIds.join() && 'mentionRoleIds',
      next.delivery !== current.delivery && 'delivery',
      [...next.days].sort().join() !== current.days.join() && 'days',
      (next.windowStart !== current.windowStart || next.windowEnd !== current.windowEnd) && 'window',
      reset && 'reset',
    ].filter(Boolean) as string[];
    await writeAudit(tx, {
      category: 'SYSTEM',
      action: 'automation.config',
      actorDiscordId: actor.discordId,
      actorName: actor.username,
      targetType: 'automation',
      targetId: automationKey,
      details: { changed, enabled: next.enabled, delivery: next.delivery },
      ip: actor.ip ?? null,
    });
    return { ok: true as const, config: view(automationKey, def, row) };
  });
}
