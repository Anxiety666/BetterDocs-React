import type { Db, Prisma, PrismaClient } from '@robrun/db';
import { writeAudit } from '../audit';
import { isSnowflake } from '../discord/snowflake';
import { AUTOMATIONS, getAutomation, type AutomationDef, type ParamSpec } from './constants';
import { parseTime } from './schedule';

export type ParamValue = string | number | boolean;
export type Params = Record<string, ParamValue>;

export interface AutomationConfigView {
  key: string;
  enabled: boolean;
  enabledSince: Date | null;
  channelId: string | null;
  roleIds: string[];
  params: Params;
  updatedBy: string | null;
  updatedAt: Date | null;
}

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
    updatedBy: row?.updatedBy ?? null,
    updatedAt: row?.updatedAt ?? null,
  };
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
}

export type SaveConfigResult =
  | { ok: true; config: AutomationConfigView }
  | {
      ok: false;
      code: 'unknown_automation' | 'invalid_channel' | 'invalid_roles' | 'invalid_params' | 'channel_required' | 'roles_required';
      field?: string;
    };

/**
 * Enregistre la configuration d'UNE automatisation. Désactivée par défaut ; l'activation exige un salon (et des rôles si
 * l'automatisation en demande). `enabledSince` est posé à l'activation : une occurrence antérieure n'est jamais rattrapée.
 * La confidentialité du salon est vérifiée par l'appelant (Discord) ET de nouveau à chaque envoi.
 */
export async function saveAutomationConfig(
  prisma: PrismaClient,
  actor: { discordId: string; username: string; ip?: string | null },
  automationKey: string,
  patch: ConfigPatch,
  now: Date,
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
  return prisma.$transaction(async (tx) => {
    const current = view(automationKey, def, await tx.automationConfig.findUnique({ where: { key: automationKey } }));
    let params = current.params;
    if (patch.params !== undefined) {
      const checked = normalizeParams(def, patch.params);
      if (!checked.ok) return { ok: false as const, code: 'invalid_params' as const, field: checked.field };
      params = checked.params;
    }
    const next = {
      enabled: patch.enabled ?? current.enabled,
      channelId: patch.channelId === undefined ? current.channelId : patch.channelId,
      roleIds: patch.roleIds ?? current.roleIds,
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
      updatedBy: actor.discordId,
    };
    const row = await tx.automationConfig.upsert({ where: { key: automationKey }, create: { key: automationKey, ...data }, update: data });
    // Audit : identifiants et noms de champs seulement (jamais les valeurs saisies).
    const changed = [
      next.enabled !== current.enabled && 'enabled',
      next.channelId !== current.channelId && 'channelId',
      next.roleIds.join() !== current.roleIds.join() && 'roleIds',
      JSON.stringify(params) !== JSON.stringify(current.params) && 'params',
    ].filter(Boolean) as string[];
    await writeAudit(tx, {
      category: 'SYSTEM',
      action: 'automation.config',
      actorDiscordId: actor.discordId,
      actorName: actor.username,
      targetType: 'automation',
      targetId: automationKey,
      details: { changed, enabled: next.enabled },
      ip: actor.ip ?? null,
    });
    return { ok: true as const, config: view(automationKey, def, row) };
  });
}
