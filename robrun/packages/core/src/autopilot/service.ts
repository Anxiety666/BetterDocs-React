/**
 * SMART AUTOPILOT — services (lecture de l'état réel, application du plan, sauvegardes, suspension, maintenance).
 *
 * Aucun moteur parallèle : les écritures passent par `runWrite` (SERVER MANAGER : interrupteur général, idempotence, anti-spam,
 * journal) pour les salons, et par `saveAutomationConfig` (SMART AUTOMATION) pour les automatisations. La confidentialité du salon
 * est revérifiée (`automationTargetVerdict`) AVANT toute activation. Jamais de suppression, jamais de droit Administrateur, jamais de
 * modification d'un salon ou d'un rôle existant.
 */
import { createHash } from 'node:crypto';
import type { Prisma, PrismaClient } from '@robrun/db';
import { writeAudit } from '../audit';
import { readBotStatus } from '../bot-status/heartbeat';
import { loadChannelContext, type ChannelContext } from '../announcements/discord-sync';
import { automationTargetVerdict, rolesHoldingAll } from '../automation/audience';
import { missingBotPermissions } from '../announcements/discord-permissions';
import { AUTOMATIONS, getAutomation } from '../automation/constants';
import { listAutomationConfigs, saveAutomationConfig, type AutomationConfigView, type ConfigPatch } from '../automation/config';
import { superviseAutomations } from '../automation/smart-ops';
import { listAutomationRuns } from '../automation/admin';
import { failure, type CenterActor, type CenterDeps, type CenterFailure } from '../discord-center/context';
import { bitOf, parseBits } from '../discord-manager/bits';
import { discordReason, loadManagerContext, runWrite, type ManagerContext } from '../discord-manager/context';
import { checkChannelRights, checkOverwrite } from '../discord-manager/structure';
import { describeDiscordFailure } from '../discord/failure';
import type { DiscordChannelWrite } from '../discord/types';
import { AUTOMATION_PLAN, AUTOPILOT_MODES, SLOT_BY_ID, SLOTS, slotOfAutomation, type AutopilotMode } from './blueprint';
import { buildPlan, type InstallPlan, type AutopilotPlanInput } from './plan';

type Db = PrismaClient;
export const AUTONOMY_LEVELS = ['OFF', 'PROPOSE', 'SAFE'] as const;
export type Autonomy = (typeof AUTONOMY_LEVELS)[number];
export const AUTONOMY_LABELS: Record<Autonomy, { label: string; help: string }> = {
  OFF: { label: 'Constats seulement', help: 'Les problèmes sont détectés et journalisés ; rien n’est proposé ni corrigé.' },
  PROPOSE: {
    label: 'Proposer',
    help: 'Les problèmes sont détectés et chaque correction est proposée avec son explication ; rien n’est corrigé sans vous.',
  },
  SAFE: {
    label: 'Corrections non sensibles',
    help: 'Corrige seul ce qui est sans risque et réversible : rattacher une automatisation à son salon d’origine, ou la désactiver quand son salon a disparu. Ne crée, ne supprime et ne modifie jamais un salon ni un droit.',
  },
};

export interface AutopilotSettingsView {
  mode: AutopilotMode;
  autonomy: Autonomy;
  slotChannels: Record<string, string>;
  suspended: boolean;
  lastAnalysisAt: string | null;
  lastAppliedAt: string | null;
}

const asMode = (v: string): AutopilotMode => ((AUTOPILOT_MODES as readonly string[]).includes(v) ? (v as AutopilotMode) : 'BALANCED');
const asAutonomy = (v: string): Autonomy => ((AUTONOMY_LEVELS as readonly string[]).includes(v) ? (v as Autonomy) : 'PROPOSE');

export async function getAutopilotSettings(prisma: Pick<Db, 'autopilotSettings'>): Promise<AutopilotSettingsView> {
  const row = await prisma.autopilotSettings.findUnique({ where: { id: 'autopilot' } });
  const raw = (row?.slotChannels ?? {}) as Record<string, unknown>;
  const slotChannels: Record<string, string> = {};
  for (const [k, v] of Object.entries(raw)) if (SLOT_BY_ID.has(k) && typeof v === 'string' && /^\d{17,20}$/.test(v)) slotChannels[k] = v;
  return {
    mode: asMode(row?.mode ?? 'BALANCED'),
    autonomy: asAutonomy(row?.autonomy ?? 'PROPOSE'),
    slotChannels,
    suspended: row?.suspended === true,
    lastAnalysisAt: row?.lastAnalysisAt?.toISOString() ?? null,
    lastAppliedAt: row?.lastAppliedAt?.toISOString() ?? null,
  };
}

// ------------------------------------------------------------------------------------------------------------------ journal
export interface DecisionInput {
  kind: string;
  automationKey?: string | null;
  slot?: string | null;
  auto?: boolean;
  actor: string;
  summary: string;
  details?: Record<string, unknown>;
  dedupeKey?: string;
}

/** Journal des décisions (ajout seul). `dedupeKey` : aucune ligne identique dans les 6 dernières heures. */
export async function logDecision(prisma: Pick<Db, 'autopilotDecision'>, d: DecisionInput, now: Date): Promise<boolean> {
  if (d.dedupeKey) {
    const recent = await prisma.autopilotDecision.findFirst({
      where: { dedupeKey: d.dedupeKey, createdAt: { gte: new Date(now.getTime() - 6 * 3_600_000) } },
      select: { id: true },
    });
    if (recent) return false;
  }
  await prisma.autopilotDecision.create({
    data: {
      kind: d.kind,
      automationKey: d.automationKey ?? null,
      slot: d.slot ?? null,
      auto: d.auto === true,
      actor: d.actor.slice(0, 40),
      summary: d.summary.slice(0, 400),
      details: (d.details ?? {}) as Prisma.InputJsonValue,
      dedupeKey: d.dedupeKey ?? null,
      createdAt: now,
    },
  });
  return true;
}

export async function listDecisions(prisma: Pick<Db, 'autopilotDecision'>, limit = 40) {
  const rows = await prisma.autopilotDecision.findMany({ orderBy: { createdAt: 'desc' }, take: Math.min(limit, 100) });
  return rows.map((r) => ({
    id: r.id,
    at: r.createdAt.toISOString(),
    kind: r.kind,
    automationKey: r.automationKey,
    slot: r.slot,
    auto: r.auto,
    actor: r.actor,
    summary: r.summary,
  }));
}

// ---------------------------------------------------------------------------------------------------------- réglages (mode, autonomie)
export async function saveAutopilotSettings(
  deps: CenterDeps,
  actor: CenterActor,
  patch: { mode?: AutopilotMode; autonomy?: Autonomy },
): Promise<{ ok: true; settings: AutopilotSettingsView } | CenterFailure> {
  const data: { mode?: string; autonomy?: string; updatedBy: string } = { updatedBy: actor.discordId };
  if (patch.mode) data.mode = patch.mode;
  if (patch.autonomy) data.autonomy = patch.autonomy;
  const before = await getAutopilotSettings(deps.prisma);
  await deps.prisma.$transaction(async (tx) => {
    await tx.autopilotSettings.update({ where: { id: 'autopilot' }, data });
    await writeAudit(tx, {
      category: 'SYSTEM',
      action: 'autopilot.settings',
      actorDiscordId: actor.discordId,
      actorName: actor.username,
      ip: actor.ip ?? null,
      targetType: 'autopilot',
      targetId: 'autopilot',
      details: { fields: Object.keys(patch) },
    });
  });
  if (patch.mode && patch.mode !== before.mode)
    await logDecision(deps.prisma, { kind: 'mode', actor: actor.discordId, summary: `Mode ${before.mode} → ${patch.mode}.` }, deps.now());
  if (patch.autonomy && patch.autonomy !== before.autonomy)
    await logDecision(
      deps.prisma,
      { kind: 'autonomy', actor: actor.discordId, summary: `Autonomie ${before.autonomy} → ${patch.autonomy}.` },
      deps.now(),
    );
  return { ok: true, settings: await getAutopilotSettings(deps.prisma) };
}

// ------------------------------------------------------------------------------------------------------------------ analyse
const unionPerms = (slotId: string, mode: AutopilotMode): string[] => {
  const slot = SLOT_BY_ID.get(slotId);
  if (!slot) return [];
  const set = new Set<string>();
  for (const key of slot.automations) {
    const def = getAutomation(key);
    const entry = AUTOMATION_PLAN[key];
    if (!def || !entry) continue;
    if (AUTOPILOT_MODES.indexOf(mode) < AUTOPILOT_MODES.indexOf(entry.minMode)) continue;
    for (const p of def.audience.perms) set.add(p);
  }
  return [...set];
};

async function buildInput(
  ctx: ManagerContext,
  chan: ChannelContext,
  mode: AutopilotMode,
  optionalSlots: string[],
): Promise<AutopilotPlanInput> {
  const prisma = ctx.deps.prisma;
  const [configs, settings] = await Promise.all([listAutomationConfigs(prisma), getAutopilotSettings(prisma)]);
  const existingRoles = new Set(ctx.roles.map((r) => r.id));
  const holders: Record<string, string[]> = {};
  for (const slot of SLOTS) {
    const perms = slot.access === 'perms' ? unionPerms(slot.id, mode) : [];
    holders[slot.id] = perms.length ? (await rolesHoldingAll(prisma, perms)).filter((id) => existingRoles.has(id)) : [];
  }
  return {
    mode,
    guildId: ctx.deps.guildId,
    now: ctx.deps.now(),
    channels: ctx.channels,
    roles: ctx.roles,
    chan,
    configs: new Map(configs.map((c) => [c.key, c])),
    bound: settings.slotChannels,
    holders,
    optionalSlots: optionalSlots.filter((s) => SLOT_BY_ID.has(s)),
  };
}

export interface AnalyzeOptions {
  mode?: AutopilotMode;
  optionalSlots?: string[];
}

/** Analyse EN DIRECT du serveur autorisé et plan d'installation (aucune écriture sur Discord ; seule la date d'analyse est enregistrée). */
export async function analyzeServer(
  deps: CenterDeps,
  actor: CenterActor,
  isOwner: boolean,
  options: AnalyzeOptions = {},
): Promise<{ ok: true; plan: InstallPlan; settings: AutopilotSettingsView; writeEnabled: boolean } | CenterFailure> {
  const loaded = await loadManagerContext(deps, actor, isOwner);
  if (!loaded.ok) return loaded;
  let chan: ChannelContext;
  try {
    chan = await loadChannelContext(deps.discord, deps.guildId);
  } catch (e) {
    const f = describeDiscordFailure(e);
    return failure(503, 'discord_indisponible', `${f.label} : ${f.what} ${f.how}`, { echec: f });
  }
  const settings = await getAutopilotSettings(deps.prisma);
  const mode = options.mode ?? settings.mode;
  const input = await buildInput(loaded.ctx, chan, mode, options.optionalSlots ?? []);
  const plan = buildPlan(input);
  await deps.prisma.autopilotSettings.update({ where: { id: 'autopilot' }, data: { lastAnalysisAt: deps.now() } });
  return {
    ok: true,
    plan,
    settings: { ...settings, lastAnalysisAt: deps.now().toISOString() },
    writeEnabled: loaded.ctx.settings.writeEnabled,
  };
}

// ------------------------------------------------------------------------------------------------------------------ sauvegardes
interface SnapshotRow {
  key: string;
  enabled: boolean;
  channelId: string | null;
  roleIds: string[];
  params: unknown;
  title: string | null;
  body: string | null;
  color: number | null;
  mentionRoleIds: string[];
  delivery: string;
  days: number[];
  windowStart: string | null;
  windowEnd: string | null;
}
const toRow = (c: AutomationConfigView): SnapshotRow => ({
  key: c.key,
  enabled: c.enabled,
  channelId: c.channelId,
  roleIds: c.roleIds,
  params: c.params,
  title: c.title,
  body: c.body,
  color: c.color,
  mentionRoleIds: c.mentionRoleIds,
  delivery: c.delivery,
  days: c.days,
  windowStart: c.windowStart,
  windowEnd: c.windowEnd,
});

export async function createSnapshot(
  deps: Pick<CenterDeps, 'prisma' | 'now'>,
  label: string,
  kind: 'MANUAL' | 'PRE_APPLY' | 'PRE_SUSPEND' | 'PRE_RESTORE',
  actorId: string,
): Promise<{ id: string; automations: number }> {
  const configs = await listAutomationConfigs(deps.prisma);
  const rows = configs.map(toRow);
  const snap = await deps.prisma.autopilotSnapshot.create({
    data: {
      label: label.slice(0, 120),
      kind,
      data: { version: 1, automations: rows } as unknown as Prisma.InputJsonValue,
      createdBy: actorId,
      createdAt: deps.now(),
    },
  });
  // Conserve les 30 plus récentes : une sauvegarde de configuration est légère, mais le stock reste borné.
  const old = await deps.prisma.autopilotSnapshot.findMany({ orderBy: { createdAt: 'desc' }, skip: 30, select: { id: true } });
  if (old.length) await deps.prisma.autopilotSnapshot.deleteMany({ where: { id: { in: old.map((o) => o.id) } } });
  return { id: snap.id, automations: rows.length };
}

export async function listSnapshots(prisma: Pick<Db, 'autopilotSnapshot'>) {
  const rows = await prisma.autopilotSnapshot.findMany({ orderBy: { createdAt: 'desc' }, take: 30 });
  return rows.map((r) => ({
    id: r.id,
    label: r.label,
    kind: r.kind,
    at: r.createdAt.toISOString(),
    automations: Array.isArray((r.data as { automations?: unknown }).automations)
      ? (r.data as { automations: unknown[] }).automations.length
      : 0,
  }));
}

export interface StepReport {
  key: string;
  ok: boolean;
  message: string;
}

/** Contexte de salons, ou null quand Discord est injoignable (l'appelant décide : jamais de décision sans données). */
async function tryChannelContext(deps: Pick<CenterDeps, 'discord' | 'guildId'>): Promise<ChannelContext | null> {
  try {
    return await loadChannelContext(deps.discord, deps.guildId);
  } catch {
    return null;
  }
}

const actorLite = (a: CenterActor) => ({ discordId: a.discordId, username: a.username, ip: a.ip ?? null });

/** Réactive seulement si le salon est toujours conforme (revérifié) ; sinon la configuration est restaurée DÉSACTIVÉE. */
async function saveVerified(
  deps: CenterDeps,
  actor: CenterActor,
  chan: ChannelContext | null,
  key: string,
  patch: ConfigPatch,
  wantEnabled: boolean,
): Promise<StepReport> {
  const def = getAutomation(key);
  if (!def) return { key, ok: false, message: 'Automatisation inconnue.' };
  let enable = wantEnabled;
  let note = '';
  const channelId = patch.channelId ?? null;
  if (enable) {
    if (!channelId || !chan) {
      enable = false;
      note = ' (laissée désactivée : salon indisponible)';
    } else {
      const verdict = await automationTargetVerdict(deps.prisma, chan, def, { channelId, roleIds: patch.roleIds ?? [] });
      if (!verdict.ok) {
        enable = false;
        note = ` (laissée désactivée : ${verdict.code})`;
      }
    }
  }
  const res = await saveAutomationConfig(deps.prisma, actorLite(actor), key, { ...patch, enabled: enable }, deps.now());
  if (!res.ok) return { key, ok: false, message: `Refusé : ${res.code}${res.field ? ` (${res.field})` : ''}` };
  return { key, ok: true, message: `${enable ? 'Activée' : 'Enregistrée'}${note}` };
}

export async function restoreSnapshot(
  deps: CenterDeps,
  actor: CenterActor,
  snapshotId: string,
  canAdvanced: boolean,
): Promise<{ ok: true; reports: StepReport[] } | CenterFailure> {
  const snap = await deps.prisma.autopilotSnapshot.findUnique({ where: { id: snapshotId } });
  if (!snap) return failure(404, 'sauvegarde_introuvable', 'Cette sauvegarde n’existe pas.');
  const rows = ((snap.data as { automations?: SnapshotRow[] }).automations ?? []).filter((r) => getAutomation(r.key));
  await createSnapshot(deps, `Avant restauration de « ${snap.label} »`, 'PRE_RESTORE', actor.discordId);
  const chan = await tryChannelContext(deps);
  const reports: StepReport[] = [];
  for (const r of rows) {
    const patch: ConfigPatch = {
      channelId: r.channelId,
      roleIds: r.roleIds,
      params: r.params,
      ...(canAdvanced
        ? {
            title: r.title,
            body: r.body,
            color: r.color,
            mentionRoleIds: r.mentionRoleIds,
            delivery: r.delivery === 'anonymous' ? ('anonymous' as const) : ('full' as const),
            days: r.days,
            windowStart: r.windowStart,
            windowEnd: r.windowEnd,
          }
        : {}),
    };
    reports.push(await saveVerified(deps, actor, chan, r.key, patch, r.enabled));
  }
  await deps.prisma.autopilotSettings.update({ where: { id: 'autopilot' }, data: { suspended: false, updatedBy: actor.discordId } });
  await logDecision(
    deps.prisma,
    {
      kind: 'restore',
      actor: actor.discordId,
      summary: `Configuration restaurée depuis « ${snap.label} » (${rows.length} automatisations).`,
    },
    deps.now(),
  );
  await deps.prisma.auditLog
    .create({
      data: {
        category: 'SYSTEM',
        action: 'autopilot.restore',
        actorDiscordId: actor.discordId,
        actorName: actor.username.slice(0, 100),
        targetType: 'autopilot',
        targetId: snapshotId,
      },
    })
    .catch(() => undefined);
  return { ok: true, reports };
}

// ------------------------------------------------------------------------------------------------------------------ suspension
export async function suspendAll(deps: CenterDeps, actor: CenterActor): Promise<{ ok: true; suspended: number } | CenterFailure> {
  const configs = await listAutomationConfigs(deps.prisma);
  const active = configs.filter((c) => c.enabled);
  await createSnapshot(deps, 'Avant suspension générale', 'PRE_SUSPEND', actor.discordId);
  let n = 0;
  for (const c of active) {
    const r = await saveAutomationConfig(deps.prisma, actorLite(actor), c.key, { enabled: false }, deps.now());
    if (r.ok) n++;
  }
  await deps.prisma.autopilotSettings.update({ where: { id: 'autopilot' }, data: { suspended: true, updatedBy: actor.discordId } });
  await logDecision(
    deps.prisma,
    {
      kind: 'suspend',
      actor: actor.discordId,
      summary: `Toutes les automatisations suspendues (${n} désactivées). Reprise : restaurer « Avant suspension générale ».`,
    },
    deps.now(),
  );
  return { ok: true, suspended: n };
}

// ---------------------------------------------------------------------------------------------------------------- application
const BITS = () => ({
  view: bitOf('VIEW_CHANNEL'),
  send: bitOf('SEND_MESSAGES'),
  embed: bitOf('EMBED_LINKS'),
  history: bitOf('READ_MESSAGE_HISTORY'),
});

export interface AutopilotApplyOptions {
  mode: AutopilotMode;
  /** Emplacements facultatifs cochés (aucune automatisation). */
  optionalSlots: string[];
  /** Activer les automatisations prêtes (sinon elles sont enregistrées désactivées). */
  activate: boolean;
  /** Empreinte du plan montré à l'administrateur : refus si le serveur a changé depuis. */
  planHash: string;
  idempotencyKey: string;
  canAdvanced: boolean;
}

export interface ApplyReport {
  planHash: string;
  createdCategories: { name: string; id: string }[];
  channels: { slot: string; name: string; id: string | null; action: string; ok: boolean; message: string }[];
  automations: StepReport[];
  snapshotId: string | null;
  skipped: string[];
}

const slotKey = (idem: string, part: string) => createHash('sha256').update(`${idem}:${part}`).digest('hex').slice(0, 40);

/**
 * Applique le plan RECALCULÉ en direct. Ordre : sauvegarde de configuration → catégories et salons manquants (une écriture par élément,
 * surcharges incluses à la création) → association des automatisations dont le salon est conforme (revérifié) → liaisons mémorisées.
 * Une seconde application retrouve les salons déjà liés : aucun doublon. Aucun salon n'est supprimé ni modifié.
 */
export async function applyPlan(
  deps: CenterDeps,
  actor: CenterActor,
  isOwner: boolean,
  options: AutopilotApplyOptions,
): Promise<{ ok: true; report: ApplyReport } | CenterFailure> {
  const loaded = await loadManagerContext(deps, actor, isOwner);
  if (!loaded.ok) return loaded;
  const ctx = loaded.ctx;
  let chan: ChannelContext;
  try {
    chan = await loadChannelContext(deps.discord, deps.guildId);
  } catch (e) {
    const f = describeDiscordFailure(e);
    return failure(503, 'discord_indisponible', `${f.label} : ${f.what} ${f.how}`, { echec: f });
  }
  const input = await buildInput(ctx, chan, options.mode, options.optionalSlots);
  const plan = buildPlan(input);
  if (plan.hash !== options.planHash)
    return failure(
      409,
      'plan_modifie',
      'Le serveur ou la configuration a changé depuis l’aperçu : relancez l’analyse pour revoir le plan.',
    );
  const settings = await getAutopilotSettings(deps.prisma);
  if (settings.suspended && options.activate)
    return failure(409, 'suspendu', 'Les automatisations sont suspendues : restaurez une configuration avant d’en activer.');

  const toCreate = plan.slots.filter((s) => s.action === 'create');
  const needsDiscord = toCreate.length > 0;
  if (needsDiscord) {
    const rights = checkChannelRights(ctx.actorGuildPerms, ctx.botGuildPerms);
    if (!rights.ok) return failure(403, rights.code ?? 'droit_discord_manquant', rights.message ?? 'Droit Discord manquant.');
    if (!ctx.settings.writeEnabled)
      return failure(
        409,
        'ecritures_desactivees',
        'Les écritures sur Discord sont désactivées : activez-les dans les réglages du SERVER MANAGER avant de créer des salons.',
      );
    if (ctx.channels.length + toCreate.length + plan.totals.createCategories > 500)
      return failure(422, 'limite_discord', 'Discord limite à 500 salons.');
    if (toCreate.length + plan.totals.createCategories > 30)
      return failure(422, 'trop_d_operations', 'Plus de 30 créations d’un coup : choisissez le mode Essentiel ou appliquez en deux fois.');
  }

  const snapshot = await createSnapshot(deps, 'Avant installation SMART AUTOPILOT', 'PRE_APPLY', actor.discordId);
  const report: ApplyReport = {
    planHash: plan.hash,
    createdCategories: [],
    channels: [],
    automations: [],
    snapshotId: snapshot.id,
    skipped: [],
  };
  const B = BITS();
  const botRole = ctx.roles.filter((r) => ctx.botRoleIds.includes(r.id)).sort((a, b) => b.position - a.position)[0] ?? null;
  const topActor = ctx.roleActor.topPosition;
  const everyone = deps.guildId;
  const bound: Record<string, string> = { ...settings.slotChannels };
  const refresh = async () => (await deps.discord.listManagedChannels(deps.guildId)).slice();

  // 1. Catégories manquantes (une seule par nom).
  const categoryIds = new Map<string, string>();
  for (const c of plan.categories) if (c.reuseId) categoryIds.set(c.id, c.reuseId);
  for (const c of plan.categories.filter((x) => !x.reuseId && toCreate.some((s) => s.category === x.id))) {
    const key = slotKey(options.idempotencyKey, `cat:${c.id}`);
    const res = await runWrite(ctx, { area: 'CHANNEL', action: 'autopilot_category', idempotencyKey: key }, () =>
      deps.discord.createChannel(deps.guildId, { name: c.name, type: 4 }, discordReason(actor, 'SMART AUTOPILOT — catégorie')),
    );
    if (!res.ok) {
      report.skipped.push(`Catégorie « ${c.name} » : ${res.message}`);
      continue;
    }
    let id: string | null = 'result' in res ? res.result.id : null;
    id ??= (await refresh()).find((x) => x.type === 4 && x.name === c.name)?.id ?? null;
    if (id) {
      categoryIds.set(c.id, id);
      report.createdCategories.push({ name: c.name, id });
    }
  }

  // 2. Salons manquants.
  for (const s of plan.slots) {
    if (s.action === 'reuse' && s.channelId) {
      bound[s.slot] = s.channelId;
      report.channels.push({
        slot: s.slot,
        name: s.name,
        id: s.channelId,
        action: 'reuse',
        ok: true,
        message: 'Salon existant réutilisé.',
      });
      continue;
    }
    if (s.action !== 'create') continue;
    const slot = SLOT_BY_ID.get(s.slot)!;
    const body: DiscordChannelWrite = {
      name: s.name.toLowerCase().replace(/\s+/g, '-').slice(0, 100),
      type: 0,
      topic: slot.topic.slice(0, 1024),
    };
    const parent = categoryIds.get(s.category);
    if (parent) body.parent_id = parent;
    const overwrites: NonNullable<DiscordChannelWrite['permission_overwrites']> = [];
    const warnings: string[] = [];
    const deny = (bits: bigint) => bits.toString();
    // Le bot doit toujours pouvoir publier dans le salon qu'on crée (jamais d'Administrateur).
    const botAllow = B.view | B.send | B.embed | B.history;
    if (botRole && checkOverwrite(ctx.actorGuildPerms, botAllow, 0n).ok && (isOwner || botRole.position < topActor)) {
      overwrites.push({ id: botRole.id, type: 0, allow: botAllow.toString(), deny: '0' });
    } else {
      warnings.push('droits du bot non posés sur le salon (hiérarchie ou droits insuffisants) : accordez-les manuellement');
    }
    if (s.access === 'perms') {
      overwrites.push({ id: everyone, type: 0, allow: '0', deny: deny(B.view) });
      const viewAllow = B.view | B.history;
      for (const rid of s.viewerRoleIds) {
        const role = ctx.roles.find((r) => r.id === rid);
        if (!role) continue;
        if (!isOwner && role.position >= topActor && rid !== everyone) {
          warnings.push(`rôle « ${role.name} » au-dessus du vôtre : à ajouter vous-même`);
          continue;
        }
        if (checkOverwrite(ctx.actorGuildPerms, viewAllow, 0n).ok)
          overwrites.push({ id: rid, type: 0, allow: viewAllow.toString(), deny: '0' });
      }
    } else {
      // Flux public : lecture seule pour les membres, le bot publie.
      overwrites.push({ id: everyone, type: 0, allow: '0', deny: deny(B.send) });
    }
    body.permission_overwrites = overwrites;
    const key = slotKey(options.idempotencyKey, `slot:${s.slot}`);
    const res = await runWrite(ctx, { area: 'CHANNEL', action: 'autopilot_create', idempotencyKey: key }, () =>
      deps.discord.createChannel(deps.guildId, body, discordReason(actor, 'SMART AUTOPILOT — création de salon')),
    );
    if (!res.ok) {
      report.channels.push({ slot: s.slot, name: s.name, id: null, action: 'create', ok: false, message: res.message });
      continue;
    }
    let id: string | null = 'result' in res ? res.result.id : null;
    id ??= (await refresh()).find((x) => (x.type === 0 || x.type === 5) && x.name === body.name)?.id ?? null;
    if (id) bound[s.slot] = id;
    report.channels.push({
      slot: s.slot,
      name: s.name,
      id,
      action: 'create',
      ok: id !== null,
      message: warnings.length ? `Créé. Attention : ${warnings.join(' ; ')}.` : 'Créé.',
    });
  }

  // 3. Liaisons mémorisées (jamais de salon supprimé par cette étape).
  await deps.prisma.autopilotSettings.update({
    where: { id: 'autopilot' },
    data: { slotChannels: bound, mode: options.mode, lastAppliedAt: deps.now(), updatedBy: actor.discordId },
  });

  // 4. Automatisations : contexte relu APRÈS création, confidentialité revérifiée avant toute activation.
  const fresh = await tryChannelContext(deps);
  for (const a of plan.automations) {
    if (a.state !== 'ready' || !a.slot) continue;
    const channelId = bound[a.slot];
    if (!channelId) {
      report.automations.push({ key: a.key, ok: false, message: 'Salon non disponible : non configurée.' });
      continue;
    }
    const patch: ConfigPatch = {
      channelId,
      params: a.params,
      ...(options.canAdvanced
        ? {
            title: a.title,
            body: a.body,
            color: a.color,
            delivery: 'full' as const,
            days: a.days,
            windowStart: a.windowStart,
            windowEnd: a.windowEnd,
          }
        : {}),
    };
    report.automations.push(await saveVerified(deps, actor, fresh, a.key, patch, options.activate));
  }

  await logDecision(
    deps.prisma,
    {
      kind: 'apply',
      actor: actor.discordId,
      summary: `Plan appliqué (${options.mode}) : ${report.channels.filter((c) => c.action === 'create' && c.ok).length} salon(s) créé(s), ${
        report.automations.filter((a) => a.ok).length
      } automatisation(s) configurée(s)${options.activate ? ', activation demandée' : ''}.`,
      details: { hash: plan.hash, snapshot: snapshot.id },
    },
    deps.now(),
  );
  await deps.prisma.auditLog
    .create({
      data: {
        category: 'SYSTEM',
        action: 'autopilot.apply',
        actorDiscordId: actor.discordId,
        actorName: actor.username.slice(0, 100),
        targetType: 'autopilot',
        targetId: 'autopilot',
        details: { mode: options.mode, activate: options.activate },
        ip: actor.ip ?? null,
      },
    })
    .catch(() => undefined);
  return { ok: true, report };
}

// ------------------------------------------------------------------------------------------------------------------ maintenance
export type AutopilotIssueSeverity = 'critical' | 'warning' | 'info';
export type AutopilotIssueCode =
  | 'discord_unreachable'
  | 'channel_missing'
  | 'bot_cannot_post'
  | 'audience_not_allowed'
  | 'enabled_without_channel'
  | 'roles_required_missing'
  | 'repeated_failures'
  | 'channel_overloaded'
  | 'bot_offline'
  | 'association_missing';
export interface AutopilotIssue {
  code: AutopilotIssueCode;
  severity: AutopilotIssueSeverity;
  automationKey: string | null;
  message: string;
  /** Correction possible sans risque (réversible, sans droit ni salon touché). */
  fix: 'rebind' | 'disable' | null;
  detail?: string;
}

export interface AutopilotDetection {
  issues: AutopilotIssue[];
  /** Salons lus ; null si Discord est injoignable. */
  channelCount: number | null;
}

/** Détection seule : aucune écriture. */
export async function detectAutopilotIssues(deps: Pick<CenterDeps, 'prisma' | 'discord' | 'guildId' | 'now'>): Promise<AutopilotDetection> {
  const issues: AutopilotIssue[] = [];
  const settings = await getAutopilotSettings(deps.prisma);
  const [configs, supervision, bot] = await Promise.all([
    listAutomationConfigs(deps.prisma),
    superviseAutomations(deps.prisma, deps.now()),
    readBotStatus(deps.prisma),
  ]);
  if (bot.state === 'disconnected' && configs.some((c) => c.enabled))
    issues.push({
      code: 'bot_offline',
      severity: 'critical',
      automationKey: null,
      message: 'Le bot ne répond pas : aucune automatisation ne peut publier.',
      fix: null,
      detail: bot.reason,
    });
  let chan: ChannelContext | null = null;
  try {
    chan = await loadChannelContext(deps.discord, deps.guildId);
  } catch (e) {
    const f = describeDiscordFailure(e);
    issues.push({
      code: 'discord_unreachable',
      severity: 'critical',
      automationKey: null,
      message: `${f.label} : ${f.what}`,
      fix: null,
      detail: `${f.how}${f.status ? ` (HTTP ${f.status})` : ''}`,
    });
  }
  const supByKey = new Map(supervision.map((s) => [s.key, s]));
  const perChannel = new Map<string, number>();
  for (const c of configs) {
    const def = getAutomation(c.key);
    if (!def) continue;
    if (c.enabled && !c.channelId) {
      issues.push({
        code: 'enabled_without_channel',
        severity: 'critical',
        automationKey: c.key,
        message: 'Activée sans salon : rien ne peut être publié.',
        fix: 'disable',
      });
      continue;
    }
    if (c.enabled && def.roles === 'required' && c.roleIds.length === 0)
      issues.push({
        code: 'roles_required_missing',
        severity: 'warning',
        automationKey: c.key,
        message: 'Rôles obligatoires non choisis.',
        fix: 'disable',
      });
    if (!c.channelId) {
      const slot = slotOfAutomation(c.key);
      const target = slot ? settings.slotChannels[slot.id] : undefined;
      if (target && chan?.channels.some((x) => x.id === target))
        issues.push({
          code: 'association_missing',
          severity: 'info',
          automationKey: c.key,
          message: `Pas de salon associé alors que « ${slot!.name} » est déjà créé.`,
          fix: 'rebind',
        });
    } else if (chan) {
      const channel = chan.channels.find((x) => x.id === c.channelId);
      if (!channel) {
        const slot = slotOfAutomation(c.key);
        const target = slot ? settings.slotChannels[slot.id] : undefined;
        const rebindable = target && target !== c.channelId && chan.channels.some((x) => x.id === target);
        issues.push({
          code: 'channel_missing',
          severity: c.enabled ? 'critical' : 'warning',
          automationKey: c.key,
          message: 'Le salon associé est supprimé ou inaccessible.',
          fix: rebindable ? 'rebind' : c.enabled ? 'disable' : null,
        });
      } else if (c.enabled) {
        perChannel.set(c.channelId, (perChannel.get(c.channelId) ?? 0) + 1);
        const missing = missingBotPermissions(chan.perm, channel, { id: chan.botId, roleIds: chan.botRoleIds });
        if (missing.length > 0)
          issues.push({
            code: 'bot_cannot_post',
            severity: 'critical',
            automationKey: c.key,
            message: `Le bot ne peut plus publier dans ce salon (droits manquants : ${missing.map((m) => String(m)).join(', ')}).`,
            fix: null,
          });
        else {
          const v = await automationTargetVerdict(deps.prisma, chan, def, { channelId: c.channelId, roleIds: c.roleIds });
          if (!v.ok && v.code === 'audience_not_allowed')
            issues.push({
              code: 'audience_not_allowed',
              severity: 'warning',
              automationKey: c.key,
              message: 'Le salon est visible par des rôles sans droit sur ces informations.',
              fix: null,
              detail: v.leaks.slice(0, 3).join(', '),
            });
        }
      }
    }
    const sup = supByKey.get(c.key);
    if (sup && (sup.autoStop || sup.consecutiveFailures >= 2))
      issues.push({
        code: 'repeated_failures',
        severity: sup.autoStop ? 'critical' : 'warning',
        automationKey: c.key,
        message: sup.autoStop ? `Arrêtée automatiquement : ${sup.autoStop.label}.` : `${sup.consecutiveFailures} échecs consécutifs.`,
        fix: null,
        detail: sup.autoStop?.advice ?? undefined,
      });
  }
  for (const [channelId, n] of perChannel)
    if (n >= 8)
      issues.push({
        code: 'channel_overloaded',
        severity: 'info',
        automationKey: null,
        message: `${n} automatisations actives publient dans le même salon : risque de publications redondantes (plafond de 10 messages par heure).`,
        fix: null,
        detail: channelId,
      });
  return { issues, channelCount: chan?.channels.length ?? null };
}

/** Rattache les automatisations à leur salon mémorisé (ou les désactive si leur salon a disparu). `auto` : décision prise sans administrateur. */
export async function repairAssociations(
  deps: CenterDeps,
  actor: CenterActor | null,
  options: { auto: boolean; allowDisable: boolean },
): Promise<StepReport[]> {
  const detection = await detectAutopilotIssues(deps);
  const out: StepReport[] = [];
  const settings = await getAutopilotSettings(deps.prisma);
  const chan = await tryChannelContext(deps);
  if (!chan) return out;
  const who: CenterActor = actor ?? { userId: 'autopilot', discordId: 'autopilot', username: 'SMART AUTOPILOT' };
  for (const issue of detection.issues) {
    if (!issue.automationKey || !issue.fix) continue;
    const def = getAutomation(issue.automationKey);
    if (!def) continue;
    const slot = slotOfAutomation(issue.automationKey);
    const target = slot ? settings.slotChannels[slot.id] : undefined;
    let done: StepReport | null = null;
    if (issue.fix === 'rebind' && target) {
      const v = await automationTargetVerdict(deps.prisma, chan, def, { channelId: target, roleIds: [] });
      if (v.ok) {
        const r = await saveAutomationConfig(deps.prisma, actorLite(who), issue.automationKey, { channelId: target }, deps.now());
        done = { key: issue.automationKey, ok: r.ok, message: r.ok ? 'Rattachée au salon prévu.' : `Refusé : ${r.code}` };
      } else done = { key: issue.automationKey, ok: false, message: `Salon prévu non conforme (${v.code}) : non rattachée.` };
    }
    if (!done && issue.fix === 'disable' && options.allowDisable) {
      const r = await saveAutomationConfig(deps.prisma, actorLite(who), issue.automationKey, { enabled: false }, deps.now());
      done = {
        key: issue.automationKey,
        ok: r.ok,
        message: r.ok ? 'Désactivée : son salon est introuvable (réversible).' : `Refusé : ${r.code}`,
      };
    }
    if (done) {
      out.push(done);
      await logDecision(
        deps.prisma,
        {
          kind: 'repair',
          automationKey: issue.automationKey,
          slot: slot?.id ?? null,
          auto: options.auto,
          actor: who.discordId,
          summary: `${issue.message} → ${done.message}`,
        },
        deps.now(),
      );
    }
  }
  return out;
}

const MAINTENANCE_MIN_INTERVAL_MS = 5 * 60_000;

/** Détection + journal (dédoublonné) + corrections non sensibles si l'autonomie `SAFE` est choisie. Espacée de 5 minutes au moins. */
export async function runMaintenance(
  deps: CenterDeps,
  options: { force?: boolean } = {},
): Promise<{ ran: boolean; detection: AutopilotDetection | null; repaired: StepReport[] }> {
  const settings = await getAutopilotSettings(deps.prisma);
  const last = await deps.prisma.autopilotDecision.findFirst({
    where: { kind: 'maintenance' },
    orderBy: { createdAt: 'desc' },
    select: { createdAt: true },
  });
  if (!options.force && last && deps.now().getTime() - last.createdAt.getTime() < MAINTENANCE_MIN_INTERVAL_MS)
    return { ran: false, detection: null, repaired: [] };
  const detection = await detectAutopilotIssues(deps);
  await deps.prisma.autopilotDecision.create({
    data: {
      kind: 'maintenance',
      actor: 'autopilot',
      auto: true,
      summary: `Contrôle : ${detection.issues.length} constat(s).`,
      details: {},
      createdAt: deps.now(),
    },
  });
  for (const i of detection.issues)
    await logDecision(
      deps.prisma,
      {
        kind: 'issue',
        automationKey: i.automationKey,
        auto: true,
        actor: 'autopilot',
        summary: i.message,
        dedupeKey: `${i.code}:${i.automationKey ?? '-'}`,
      },
      deps.now(),
    );
  let repaired: StepReport[] = [];
  if (settings.autonomy === 'SAFE' && !settings.suspended && detection.issues.some((i) => i.fix))
    repaired = await repairAssociations(deps, null, { auto: true, allowDisable: true });
  return { ran: true, detection, repaired };
}

// ---------------------------------------------------------------------------------------------------------------- tableau de bord
export async function getDashboard(deps: CenterDeps) {
  const [settings, supervision, runs, decisions, snapshots, bot, configs] = await Promise.all([
    getAutopilotSettings(deps.prisma),
    superviseAutomations(deps.prisma, deps.now()),
    listAutomationRuns(deps.prisma, { page: 1 }).catch(() => null),
    listDecisions(deps.prisma, 30),
    listSnapshots(deps.prisma),
    readBotStatus(deps.prisma),
    listAutomationConfigs(deps.prisma),
  ]);
  const cfgByKey = new Map(configs.map((c) => [c.key, c]));
  const rows = AUTOMATIONS.map((def) => {
    const sup = supervision.find((s) => s.key === def.key);
    const cfg = cfgByKey.get(def.key);
    const slot = slotOfAutomation(def.key);
    return {
      key: def.key,
      label: def.label,
      group: def.group,
      slot: slot?.id ?? null,
      state: sup?.state ?? 'disabled',
      enabled: cfg?.enabled === true,
      channelId: cfg?.channelId ?? null,
      next: sup?.next?.at ?? null,
      failures: sup?.consecutiveFailures ?? 0,
      autoStopped: sup?.autoStop !== null && sup?.autoStop !== undefined,
      lastRun: sup?.lastRun ?? null,
    };
  });
  return {
    settings,
    rows,
    runs: runs ? { items: (runs as { items?: unknown[] }).items?.slice(0, 15) ?? [] } : { items: [] },
    decisions,
    snapshots,
    bot: { state: bot.state, reason: bot.reason, lastHeartbeatAt: bot.lastHeartbeatAt },
    totals: {
      active: rows.filter((r) => r.enabled).length,
      inactive: rows.filter((r) => !r.enabled).length,
      attention: rows.filter((r) => r.state === 'attention' || r.state === 'stopped').length,
    },
  };
}

export const __test = { unionPerms, parseBits };
