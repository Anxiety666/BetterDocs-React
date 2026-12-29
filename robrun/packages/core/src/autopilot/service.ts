/**
 * SMART AUTOPILOT — services (lecture de l'état réel, application du plan, sauvegardes, suspension, maintenance).
 *
 * Aucun moteur parallèle : les écritures passent par `runWrite` (SERVER MANAGER : interrupteur général, idempotence, anti-spam,
 * journal) pour les salons, et par `saveAutomationConfig` (SMART AUTOMATION) pour les automatisations. La confidentialité du salon
 * est revérifiée (`automationTargetVerdict`) AVANT toute activation. Jamais de suppression, jamais de droit Administrateur, jamais de
 * modification d'un salon ou d'un rôle existant.
 */
import { createHash } from 'node:crypto';
import { Prisma, type PrismaClient } from '@robrun/db';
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
import { AUTOMATION_PLAN, AUTOPILOT_MODES, SLOT_BY_ID, SLOTS, slotOfAutomation, type AutopilotMode, type CategoryId } from './blueprint';
import { activatedByWaves } from './waves';
import { buildPlan, effectiveSlotAutomations, NO_CUSTOM, type InstallPlan, type AutopilotPlanInput, type PlanCustomization } from './plan';

type Db = PrismaClient;
export const AUTONOMY_LEVELS = ['MONITOR', 'ASSIST', 'CONTROLLED'] as const;
export type Autonomy = (typeof AUTONOMY_LEVELS)[number];
export const AUTONOMY_LABELS: Record<Autonomy, { label: string; help: string }> = {
  MONITOR: {
    label: 'Surveillance',
    help: 'Le bot détecte et journalise les problèmes et formule des recommandations ; il ne prépare ni ne corrige rien.',
  },
  ASSIST: {
    label: 'Assistance',
    help: 'Le bot prépare automatiquement la correction (vérifiée en direct) ; vous la validez d’un clic depuis cette page.',
  },
  CONTROLLED: {
    label: 'Autonomie contrôlée',
    help: 'Le bot applique seul les seules corrections non destructives que vous avez explicitement cochées (rattacher une automatisation à son salon d’origine, ou la désactiver), dans la limite des plafonds. Il ne crée, ne supprime et ne modifie jamais un salon ni un droit.',
  },
};
export const AUTO_KINDS = ['rebind', 'disable'] as const;
export type AutoKind = (typeof AUTO_KINDS)[number];
export const AUTO_KIND_LABELS: Record<AutoKind, string> = {
  rebind: 'Rattacher une automatisation au salon d’origine mémorisé',
  disable: 'Désactiver une automatisation dont le salon a disparu',
};

export interface AutopilotSettingsView {
  mode: AutopilotMode;
  autonomy: Autonomy;
  slotChannels: Record<string, string>;
  suspended: boolean;
  lastAnalysisAt: string | null;
  lastAppliedAt: string | null;
  emergencyStop: boolean;
  emergencyBy: string | null;
  emergencyAt: string | null;
  watchEnabled: boolean;
  watchIntervalMin: number;
  maxAutoPerHour: number;
  maxAutoPerDay: number;
  autoKinds: AutoKind[];
  lastWatchAt: string | null;
}

const asMode = (v: string): AutopilotMode => ((AUTOPILOT_MODES as readonly string[]).includes(v) ? (v as AutopilotMode) : 'BALANCED');
const asAutonomy = (v: string): Autonomy => ((AUTONOMY_LEVELS as readonly string[]).includes(v) ? (v as Autonomy) : 'ASSIST');

export async function getAutopilotSettings(prisma: Pick<Db, 'autopilotSettings'>): Promise<AutopilotSettingsView> {
  const row = await prisma.autopilotSettings.findUnique({ where: { id: 'autopilot' } });
  const raw = (row?.slotChannels ?? {}) as Record<string, unknown>;
  const slotChannels: Record<string, string> = {};
  for (const [k, v] of Object.entries(raw)) if (SLOT_BY_ID.has(k) && typeof v === 'string' && /^\d{17,20}$/.test(v)) slotChannels[k] = v;
  return {
    mode: asMode(row?.mode ?? 'BALANCED'),
    autonomy: asAutonomy(row?.autonomy ?? 'ASSIST'),
    slotChannels,
    suspended: row?.suspended === true,
    lastAnalysisAt: row?.lastAnalysisAt?.toISOString() ?? null,
    lastAppliedAt: row?.lastAppliedAt?.toISOString() ?? null,
    emergencyStop: row?.emergencyStop === true,
    emergencyBy: row?.emergencyBy ?? null,
    emergencyAt: row?.emergencyAt?.toISOString() ?? null,
    watchEnabled: row?.watchEnabled !== false,
    watchIntervalMin: row?.watchIntervalMin ?? 10,
    maxAutoPerHour: row?.maxAutoPerHour ?? 3,
    maxAutoPerDay: row?.maxAutoPerDay ?? 10,
    autoKinds: (row?.autoKinds ?? []).filter((k): k is AutoKind => (AUTO_KINDS as readonly string[]).includes(k)),
    lastWatchAt: row?.lastWatchAt?.toISOString() ?? null,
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
export interface AutopilotSettingsPatch {
  mode?: AutopilotMode;
  autonomy?: Autonomy;
  emergencyStop?: boolean;
  watchEnabled?: boolean;
  watchIntervalMin?: number;
  maxAutoPerHour?: number;
  maxAutoPerDay?: number;
  autoKinds?: AutoKind[];
}

export async function saveAutopilotSettings(
  deps: CenterDeps,
  actor: CenterActor,
  patch: AutopilotSettingsPatch,
): Promise<{ ok: true; settings: AutopilotSettingsView } | CenterFailure> {
  const bounded = (v: number | undefined, lo: number, hi: number) =>
    v === undefined ? undefined : Math.min(hi, Math.max(lo, Math.trunc(v)));
  const before = await getAutopilotSettings(deps.prisma);
  const now = deps.now();
  const data: Prisma.AutopilotSettingsUpdateInput = { updatedBy: actor.discordId };
  if (patch.mode) data.mode = patch.mode;
  if (patch.autonomy) data.autonomy = patch.autonomy;
  if (patch.watchEnabled !== undefined) data.watchEnabled = patch.watchEnabled;
  const interval = bounded(patch.watchIntervalMin, 5, 240);
  if (interval !== undefined) data.watchIntervalMin = interval;
  const perHour = bounded(patch.maxAutoPerHour, 0, 20);
  if (perHour !== undefined) data.maxAutoPerHour = perHour;
  const perDay = bounded(patch.maxAutoPerDay, 0, 100);
  if (perDay !== undefined) data.maxAutoPerDay = perDay;
  if (patch.autoKinds) data.autoKinds = { set: [...new Set(patch.autoKinds.filter((k) => (AUTO_KINDS as readonly string[]).includes(k)))] };
  if (patch.emergencyStop !== undefined) {
    data.emergencyStop = patch.emergencyStop;
    data.emergencyBy = patch.emergencyStop ? actor.discordId : null;
    data.emergencyAt = patch.emergencyStop ? now : null;
  }
  await deps.prisma.$transaction(async (tx) => {
    await tx.autopilotSettings.update({ where: { id: 'autopilot' }, data });
    await writeAudit(tx, {
      category: 'SYSTEM',
      action: patch.emergencyStop === undefined ? 'autopilot.settings' : `autopilot.emergency_${patch.emergencyStop ? 'stop' : 'resume'}`,
      actorDiscordId: actor.discordId,
      actorName: actor.username,
      ip: actor.ip ?? null,
      targetType: 'autopilot',
      targetId: 'autopilot',
      details: { fields: Object.keys(patch) },
    });
  });
  const log = (kind: string, summary: string) => logDecision(deps.prisma, { kind, actor: actor.discordId, summary }, now);
  if (patch.mode && patch.mode !== before.mode) await log('mode', `Mode ${before.mode} → ${patch.mode}.`);
  if (patch.autonomy && patch.autonomy !== before.autonomy)
    await log('autonomy', `Autonomie ${AUTONOMY_LABELS[before.autonomy].label} → ${AUTONOMY_LABELS[patch.autonomy].label}.`);
  if (patch.emergencyStop !== undefined && patch.emergencyStop !== before.emergencyStop)
    await log(
      'emergency',
      patch.emergencyStop ? 'INTERRUPTEUR D’URGENCE ACTIVÉ : plus aucune action automatique.' : 'Interrupteur d’urgence levé.',
    );
  if (patch.autoKinds)
    await log('autonomy', `Corrections automatiques autorisées : ${patch.autoKinds.length ? patch.autoKinds.join(', ') : 'aucune'}.`);
  if (perHour !== undefined || perDay !== undefined) await log('autonomy', 'Plafonds d’exécution automatique modifiés.');
  return { ok: true, settings: await getAutopilotSettings(deps.prisma) };
}

// ------------------------------------------------------------------------------------------------------------------ analyse
const unionPerms = (slotId: string, mode: AutopilotMode, custom: PlanCustomization): string[] => {
  const slot = SLOT_BY_ID.get(slotId);
  if (!slot) return [];
  const set = new Set<string>();
  for (const key of effectiveSlotAutomations(custom).get(slotId) ?? []) {
    const def = getAutomation(key);
    const entry = AUTOMATION_PLAN[key];
    if (!def || !entry) continue;
    if (custom.exclude.includes(key)) continue;
    if (AUTOPILOT_MODES.indexOf(mode) < AUTOPILOT_MODES.indexOf(entry.minMode) && !custom.include.includes(key)) continue;
    for (const p of def.audience.perms) set.add(p);
  }
  return [...set];
};

async function buildInput(
  ctx: ManagerContext,
  chan: ChannelContext,
  mode: AutopilotMode,
  optionalSlots: string[],
  custom: PlanCustomization = NO_CUSTOM,
): Promise<AutopilotPlanInput> {
  const prisma = ctx.deps.prisma;
  const site = await prisma.siteSettings.findUnique({ where: { id: 'site' }, select: { displayName: true } });
  const [configs, settings] = await Promise.all([listAutomationConfigs(prisma), getAutopilotSettings(prisma)]);
  const existingRoles = new Set(ctx.roles.map((r) => r.id));
  const holders: Record<string, string[]> = {};
  for (const slot of SLOTS) {
    const perms = slot.access === 'perms' ? unionPerms(slot.id, mode, custom) : [];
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
    custom,
    siteName: site?.displayName ?? 'ROB RUN',
  };
}

export interface AnalyzeOptions {
  mode?: AutopilotMode;
  optionalSlots?: string[];
  custom?: PlanCustomization;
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
  const input = await buildInput(loaded.ctx, chan, mode, options.optionalSlots ?? [], options.custom ?? NO_CUSTOM);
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

/** Automatisations enregistrées désactivées par la dernière application progressive, en attente de leur vague. */
export async function getDeferredAutomations(prisma: Pick<Db, 'autopilotDecision'>): Promise<string[]> {
  const row = await prisma.autopilotDecision.findFirst({
    where: { kind: 'apply' },
    orderBy: { createdAt: 'desc' },
    select: { details: true },
  });
  const d = (row?.details as { deferred?: unknown } | null)?.deferred;
  return Array.isArray(d) ? d.filter((x): x is string => typeof x === 'string' && getAutomation(x) !== undefined) : [];
}

export interface AutopilotApplyOptions {
  mode: AutopilotMode;
  /** Emplacements facultatifs cochés (aucune automatisation). */
  optionalSlots: string[];
  /** Activer les automatisations prêtes (sinon elles sont enregistrées désactivées). */
  activate: boolean;
  /**
   * Installation progressive : si présent, SEULES les automatisations dont le salon relève de ces vagues (catégories) sont activées ;
   * les autres sont enregistrées désactivées, prêtes pour une vague ultérieure. Absent = toutes les prêtes (comportement historique).
   */
  waves?: CategoryId[];
  /** Empreinte du plan montré à l'administrateur : refus si le serveur a changé depuis. */
  planHash: string;
  idempotencyKey: string;
  canAdvanced: boolean;
  /** Personnalisation montrée dans l'aperçu : elle fait partie de l'empreinte du plan. */
  custom?: PlanCustomization;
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
/**
 * Applique le plan sous un verrou advisory global : deux installations simultanées sont sérialisées, la seconde recalcule
 * alors le plan sur l'état réel (empreinte différente → 409 `plan_modifie`) et ne crée donc aucun doublon.
 */
export async function applyPlan(
  deps: CenterDeps,
  actor: CenterActor,
  isOwner: boolean,
  options: AutopilotApplyOptions,
): Promise<{ ok: true; report: ApplyReport } | CenterFailure> {
  return deps.prisma.$transaction(
    async (tx) => {
      await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${'autopilot:apply'}))`;
      return applyPlanLocked(deps, actor, isOwner, options);
    },
    { timeout: 180_000, maxWait: 60_000 },
  );
}

async function applyPlanLocked(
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
  const input = await buildInput(ctx, chan, options.mode, options.optionalSlots, options.custom ?? NO_CUSTOM);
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
  let outage: string | null = null;
  const refresh = async () => (await deps.discord.listManagedChannels(deps.guildId)).slice();

  // 1. Catégories manquantes (une seule par nom).
  const categoryIds = new Map<string, string>();
  for (const c of plan.categories) if (c.reuseId) categoryIds.set(c.id, c.reuseId);
  for (const c of plan.categories.filter((x) => !x.reuseId && toCreate.some((s) => s.category === x.id))) {
    if (outage) {
      report.skipped.push(`Catégorie « ${c.name} » : non créée (${outage}).`);
      continue;
    }
    const key = slotKey(options.idempotencyKey, `cat:${c.id}`);
    let res: Awaited<ReturnType<typeof runWrite<{ id: string }>>>;
    try {
      res = await runWrite(ctx, { area: 'CHANNEL', action: 'autopilot_category', idempotencyKey: key }, () =>
        deps.discord.createChannel(deps.guildId, { name: c.name, type: 4 }, discordReason(actor, 'SMART AUTOPILOT — catégorie')),
      );
    } catch (e) {
      outage = describeDiscordFailure(e).label;
      report.skipped.push(`Catégorie « ${c.name} » : ${outage}.`);
      continue;
    }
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
    if (outage) {
      report.channels.push({ slot: s.slot, name: s.name, id: null, action: 'create', ok: false, message: `Non créé (${outage}).` });
      continue;
    }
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
    let res: Awaited<ReturnType<typeof runWrite<{ id: string }>>>;
    try {
      res = await runWrite(ctx, { area: 'CHANNEL', action: 'autopilot_create', idempotencyKey: key }, () =>
        deps.discord.createChannel(deps.guildId, body, discordReason(actor, 'SMART AUTOPILOT — création de salon')),
      );
    } catch (e) {
      outage = describeDiscordFailure(e).label;
      report.channels.push({ slot: s.slot, name: s.name, id: null, action: 'create', ok: false, message: `${outage}.` });
      continue;
    }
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
  // Installation progressive : automatisations enregistrées DÉSACTIVÉES par une application précédente, en attente de leur vague.
  const previouslyDeferred = new Set(await getDeferredAutomations(deps.prisma));
  const currentConfigs = new Map((await listAutomationConfigs(deps.prisma)).map((c) => [c.key, c]));
  const deferred = new Set<string>();
  for (const key of previouslyDeferred) if (currentConfigs.get(key)?.enabled === false) deferred.add(key);
  for (const a of plan.automations) {
    if (a.state === 'already' && deferred.has(a.key) && options.activate && options.waves && activatedByWaves(a.key, options.waves)) {
      const cfg = currentConfigs.get(a.key);
      // Réglages conservés tels quels : seul l'état « activée » change, après revérification du salon et de l'audience.
      report.automations.push(
        await saveVerified(deps, actor, fresh, a.key, { channelId: cfg?.channelId ?? null, roleIds: cfg?.roleIds ?? [] }, true),
      );
      const now = (await listAutomationConfigs(deps.prisma)).find((c) => c.key === a.key);
      if (now?.enabled) deferred.delete(a.key);
      continue;
    }
    if (a.state !== 'ready' || !a.slot) continue;
    if (options.activate && options.waves && !activatedByWaves(a.key, options.waves)) deferred.add(a.key);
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
    report.automations.push(
      await saveVerified(deps, actor, fresh, a.key, patch, options.activate && activatedByWaves(a.key, options.waves)),
    );
  }

  await logDecision(
    deps.prisma,
    {
      kind: 'apply',
      actor: actor.discordId,
      summary: `Plan appliqué (${options.mode}) : ${report.channels.filter((c) => c.action === 'create' && c.ok).length} salon(s) créé(s), ${
        report.automations.filter((a) => a.ok).length
      } automatisation(s) configurée(s)${
        options.activate ? (options.waves ? `, activation demandée (vagues : ${options.waves.join(', ')})` : ', activation demandée') : ''
      }.`,
      details: { hash: plan.hash, snapshot: snapshot.id, deferred: [...deferred].sort() },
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
        details: { mode: options.mode, activate: options.activate, ...(options.waves ? { waves: options.waves } : {}) },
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
  | 'missed_publication'
  | 'slot_channel_gone'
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
  // Publications manquées (occurrence passée sans envoi) dans les dernières 24 h.
  const missed = await deps.prisma.automationRun.groupBy({
    by: ['automationKey'],
    where: { lastError: 'missed', scheduledFor: { gte: new Date(deps.now().getTime() - 24 * 3_600_000) } },
    _count: { _all: true },
  });
  for (const m of missed)
    issues.push({
      code: 'missed_publication',
      severity: 'warning',
      automationKey: m.automationKey,
      message: `${m._count._all} publication(s) manquée(s) ces dernières 24 h (bot arrêté ou Discord injoignable à l’heure prévue).`,
      fix: null,
    });
  // Données obsolètes : un emplacement mémorisé dont le salon n'existe plus (aucune automatisation concernée : information).
  if (chan)
    for (const [slotId, channelId] of Object.entries(settings.slotChannels))
      if (!chan.channels.some((x) => x.id === channelId))
        issues.push({
          code: 'slot_channel_gone',
          severity: 'info',
          automationKey: null,
          message: `Le salon mémorisé pour « ${SLOT_BY_ID.get(slotId)?.name ?? slotId} » n’existe plus : une nouvelle installation le recréera.`,
          fix: null,
          detail: slotId,
        });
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

const issueKey = (i: Pick<AutopilotIssue, 'code' | 'automationKey' | 'detail'>): string =>
  `${i.code}:${i.automationKey ?? (i.code === 'slot_channel_gone' || i.code === 'channel_overloaded' ? i.detail : null) ?? '-'}`;

/** Applique UNE correction non destructive depuis le site (validation humaine ou « Réparer »). */
async function applyIssueFix(
  deps: CenterDeps,
  chan: ChannelContext,
  settings: AutopilotSettingsView,
  issue: AutopilotIssue,
  who: CenterActor,
  options: { auto: boolean; allowDisable: boolean },
): Promise<StepReport | null> {
  if (!issue.automationKey || !issue.fix) return null;
  const def = getAutomation(issue.automationKey);
  if (!def) return null;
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
  if (done)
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
  return done;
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
    const done = await applyIssueFix(deps, chan, settings, issue, who, options);
    if (done) {
      out.push(done);
      await markFindingApplied(deps, issueKey(issue), who.discordId, done.ok);
    }
  }
  return out;
}

async function markFindingApplied(deps: CenterDeps, dedupeKey: string, by: string, ok: boolean): Promise<void> {
  if (!ok) return;
  await deps.prisma.autopilotFinding.updateMany({
    where: { dedupeKey, status: { in: ['OPEN', 'PREPARED'] } },
    data: { status: 'APPLIED', appliedAt: deps.now(), decidedBy: by },
  });
}

// ------------------------------------------------------------------------------------------------- surveillance permanente (bot)
export interface FindingView {
  id: string;
  code: string;
  severity: AutopilotIssueSeverity;
  automationKey: string | null;
  slot: string | null;
  message: string;
  detail: string | null;
  fix: AutoKind | null;
  status: 'OPEN' | 'PREPARED' | 'APPLIED' | 'DISMISSED' | 'RESOLVED';
  prepared: boolean;
  occurrences: number;
  firstSeenAt: string;
  lastSeenAt: string;
}

const asFinding = (r: {
  id: string;
  code: string;
  severity: string;
  automationKey: string | null;
  slot: string | null;
  message: string;
  detail: string | null;
  fix: string | null;
  status: string;
  proposal: Prisma.JsonValue | null;
  occurrences: number;
  firstSeenAt: Date;
  lastSeenAt: Date;
}): FindingView => ({
  id: r.id,
  code: r.code,
  severity: r.severity as AutopilotIssueSeverity,
  automationKey: r.automationKey,
  slot: r.slot,
  message: r.message,
  detail: r.detail,
  fix: (AUTO_KINDS as readonly string[]).includes(r.fix ?? '') ? (r.fix as AutoKind) : null,
  status: r.status as FindingView['status'],
  prepared: r.status === 'PREPARED' && r.proposal !== null,
  occurrences: r.occurrences,
  firstSeenAt: r.firstSeenAt.toISOString(),
  lastSeenAt: r.lastSeenAt.toISOString(),
});

export async function listFindings(prisma: Pick<Db, 'autopilotFinding'>, options: { all?: boolean } = {}): Promise<FindingView[]> {
  const rows = await prisma.autopilotFinding.findMany({
    where: options.all ? {} : { status: { in: ['OPEN', 'PREPARED'] } },
    orderBy: [{ lastSeenAt: 'desc' }],
    take: 100,
  });
  return rows.map(asFinding);
}

export interface WatchResult {
  ran: boolean;
  reason?: 'desactive' | 'trop_tot';
  issues: number;
  prepared: number;
  autoApplied: number;
  refused: Record<string, number>;
}

/**
 * UN passage de surveillance (appelé par la boucle du bot, jamais par un second moteur). N'utilise que les droits du rôle du bot :
 * lecture, INSERT/UPDATE colonnes limitées de `AutopilotFinding`, journal ; une correction automatique passe EXCLUSIVEMENT par la
 * fonction SQL `robrun_autopilot_autofix` (niveau CONTROLLED, interrupteur d'urgence ouvert, types cochés, plafonds).
 */
/**
 * MANDAT de l'autonomie : les corrections automatiques ne valent que tant que le DERNIER administrateur ayant réglé l'autonomie
 * (journal des décisions, ajout seul) est toujours membre du serveur ET détient encore `automation.manage` et
 * `discord.channels.manage` (ou est administrateur principal). Sinon l'autorisation est considérée comme RÉVOQUÉE : plus aucune
 * correction automatique (les corrections restent préparées, à valider par un humain).
 */
export interface AutonomyMandate {
  valid: boolean;
  holder: string | null;
  reason: 'ok' | 'aucun_mandat' | 'membre_absent' | 'droits_retires';
}
export async function autonomyMandate(deps: Pick<CenterDeps, 'prisma'>, ownerDiscordIds: readonly string[] = []): Promise<AutonomyMandate> {
  const last = await deps.prisma.autopilotDecision.findFirst({
    where: { kind: 'autonomy', auto: false },
    orderBy: { createdAt: 'desc' },
    select: { actor: true },
  });
  const holder = last?.actor ?? null;
  if (!holder) return { valid: false, holder: null, reason: 'aucun_mandat' };
  const user = await deps.prisma.user.findUnique({ where: { discordId: holder }, select: { inGuild: true, roleIds: true } });
  if (!user?.inGuild) return { valid: false, holder, reason: 'membre_absent' };
  if (ownerDiscordIds.includes(holder)) return { valid: true, holder, reason: 'ok' };
  const rows = await deps.prisma.rolePermission.findMany({
    where: { roleId: { in: user.roleIds }, permission: { in: ['automation.manage', 'discord.channels.manage'] } },
    select: { permission: true },
  });
  const held = new Set(rows.map((r) => r.permission));
  return held.has('automation.manage') && held.has('discord.channels.manage')
    ? { valid: true, holder, reason: 'ok' }
    : { valid: false, holder, reason: 'droits_retires' };
}

export async function monitorOnce(
  deps: Pick<CenterDeps, 'prisma' | 'discord' | 'guildId' | 'now'> & { ownerDiscordIds?: readonly string[] },
  options: { force?: boolean } = {},
): Promise<WatchResult> {
  const now = deps.now();
  const empty: WatchResult = { ran: false, issues: 0, prepared: 0, autoApplied: 0, refused: {} };
  const settings = await getAutopilotSettings(deps.prisma);
  if (!settings.watchEnabled && !options.force) return { ...empty, reason: 'desactive' };
  if (
    !options.force &&
    settings.lastWatchAt &&
    now.getTime() - new Date(settings.lastWatchAt).getTime() < settings.watchIntervalMin * 60_000
  )
    return { ...empty, reason: 'trop_tot' };
  await deps.prisma.autopilotSettings.update({ where: { id: 'autopilot' }, data: { lastWatchAt: now } });

  const detection = await detectAutopilotIssues(deps);
  const chan = detection.channelCount === null ? null : await tryChannelContext(deps);
  const canPrepare = !settings.emergencyStop && !settings.suspended && settings.autonomy !== 'MONITOR';
  const seen = new Set<string>();
  let prepared = 0;
  const toApply: string[] = [];
  for (const i of detection.issues) {
    const key = issueKey(i);
    seen.add(key);
    const slot = i.automationKey ? slotOfAutomation(i.automationKey) : null;
    // Proposition vérifiée EN DIRECT par le bot (le salon mémorisé existe et reste conforme) : jamais une supposition.
    let proposal: Prisma.InputJsonValue | null = null;
    let fix: AutoKind | null = null;
    if (canPrepare && i.fix && i.automationKey && chan) {
      const def = getAutomation(i.automationKey);
      if (i.fix === 'disable') {
        proposal = { kind: 'disable', verifiedAt: now.toISOString() };
        fix = 'disable';
      } else if (def && slot) {
        const target = settings.slotChannels[slot.id];
        if (target && chan.channels.some((c) => c.id === target)) {
          const v = await automationTargetVerdict(deps.prisma, chan, def, { channelId: target, roleIds: [] });
          if (v.ok) {
            proposal = { kind: 'rebind', channelId: target, verifiedAt: now.toISOString() };
            fix = 'rebind';
          }
        }
      }
    }
    const existing = await deps.prisma.autopilotFinding.findUnique({ where: { dedupeKey: key } });
    let id: string;
    if (!existing) {
      const created = await deps.prisma.autopilotFinding.create({
        data: {
          dedupeKey: key,
          code: i.code,
          severity: i.severity,
          automationKey: i.automationKey,
          slot: slot?.id ?? null,
          message: i.message.slice(0, 300),
          detail: i.detail?.slice(0, 300) ?? null,
          fix: i.fix,
          proposal: proposal ?? Prisma.DbNull,
          status: proposal ? 'PREPARED' : 'OPEN',
          firstSeenAt: now,
          lastSeenAt: now,
        },
        select: { id: true },
      });
      id = created.id;
      await logDecision(
        deps.prisma,
        {
          kind: 'issue',
          automationKey: i.automationKey,
          slot: slot?.id ?? null,
          auto: true,
          actor: 'autopilot',
          summary: i.message,
          dedupeKey: key,
        },
        now,
      );
    } else {
      id = existing.id;
      // Un constat écarté par un administrateur ne se rouvre pas ; un constat résolu qui revient se rouvre.
      if (existing.status === 'DISMISSED') continue;
      await deps.prisma.autopilotFinding.update({
        where: { id },
        data: {
          severity: i.severity,
          message: i.message.slice(0, 300),
          detail: i.detail?.slice(0, 300) ?? null,
          fix: i.fix,
          proposal: proposal ?? Prisma.DbNull,
          status:
            existing.status === 'APPLIED' || existing.status === 'RESOLVED'
              ? proposal
                ? 'PREPARED'
                : 'OPEN'
              : proposal
                ? 'PREPARED'
                : 'OPEN',
          occurrences: { increment: 1 },
          lastSeenAt: now,
          resolvedAt: null,
        },
      });
    }
    if (proposal) {
      prepared += 1;
      if (fix && settings.autonomy === 'CONTROLLED' && settings.autoKinds.includes(fix)) toApply.push(id);
      if (existing?.status !== 'PREPARED')
        await logDecision(
          deps.prisma,
          {
            kind: 'prepared',
            automationKey: i.automationKey,
            slot: slot?.id ?? null,
            auto: true,
            actor: 'autopilot',
            summary: `Correction préparée (${fix}) : ${i.message}`,
            dedupeKey: `prep:${key}`,
          },
          now,
        );
    }
  }
  // Ce qui n'est plus constaté est résolu (jamais supprimé : l'historique reste).
  const stale = await deps.prisma.autopilotFinding.findMany({
    where: { status: { in: ['OPEN', 'PREPARED'] }, dedupeKey: { notIn: [...seen] } },
    select: { id: true },
  });
  if (stale.length && detection.channelCount !== null)
    await deps.prisma.autopilotFinding.updateMany({
      where: { id: { in: stale.map((s) => s.id) } },
      data: { status: 'RESOLVED', resolvedAt: now },
    });
  // Corrections automatiques : uniquement par la fonction SQL bornée.
  let autoApplied = 0;
  const refused: Record<string, number> = {};
  if (toApply.length > 0) {
    const mandate = await autonomyMandate(deps, deps.ownerDiscordIds ?? []);
    if (!mandate.valid) {
      refused[`mandat_${mandate.reason}`] = toApply.length;
      toApply.length = 0;
      await logDecision(
        deps.prisma,
        {
          kind: 'mandate',
          auto: true,
          actor: 'autopilot',
          summary:
            mandate.reason === 'aucun_mandat'
              ? 'Corrections automatiques suspendues : aucun administrateur n’a autorisé l’autonomie.'
              : `Corrections automatiques suspendues : l’autorisation de l’administrateur qui a réglé l’autonomie n’est plus valide (${mandate.reason === 'membre_absent' ? 'il a quitté le serveur' : 'droits retirés'}). Les corrections restent préparées pour validation.`,
          dedupeKey: `mandate:${mandate.holder ?? 'none'}:${mandate.reason}`,
        },
        now,
      );
    }
  }
  let mandateChecks = 0;
  for (const id of toApply) {
    // Le mandat est revérifié avant CHAQUE correction (fenêtre de révocation minimale).
    if (mandateChecks++ > 0 && !(await autonomyMandate(deps, deps.ownerDiscordIds ?? [])).valid) {
      refused.mandat_revoque_en_cours = (refused.mandat_revoque_en_cours ?? 0) + 1;
      break;
    }
    const rows = await deps.prisma.$queryRaw<
      { r: { applied: boolean; reason?: string } }[]
    >`SELECT public."robrun_autopilot_autofix"(${id}, ${[...(deps.ownerDiscordIds ?? [])]}::text[]) AS r`;
    const r = rows[0]?.r;
    if (r?.applied) autoApplied += 1;
    else {
      const why = r?.reason ?? 'inconnu';
      refused[why] = (refused[why] ?? 0) + 1;
      if (why === 'limite_atteinte') break;
    }
  }
  await logDecision(
    deps.prisma,
    {
      kind: 'maintenance',
      auto: true,
      actor: 'autopilot',
      summary: `Surveillance : ${detection.issues.length} constat(s), ${prepared} correction(s) préparée(s), ${autoApplied} appliquée(s) automatiquement.`,
      details: { refused },
      dedupeKey: `watch:${detection.issues.length}:${prepared}:${autoApplied}`,
    },
    now,
  );
  return { ran: true, issues: detection.issues.length, prepared, autoApplied, refused };
}

/** Compatibilité : contrôle forcé depuis le site (« Contrôler maintenant »). Même code que la boucle du bot. */
export async function runMaintenance(
  deps: CenterDeps,
  options: { force?: boolean } = {},
): Promise<{ ran: boolean; detection: AutopilotDetection | null; repaired: StepReport[] }> {
  const result = await monitorOnce(deps, { force: options.force === true });
  if (!result.ran) return { ran: false, detection: null, repaired: [] };
  const detection = await detectAutopilotIssues(deps);
  return { ran: true, detection, repaired: [] };
}

/** Validation humaine d'une correction préparée (niveau ASSISTANCE) : revérifie EN DIRECT puis applique par le service habituel. */
export async function applyFinding(
  deps: CenterDeps,
  actor: CenterActor,
  id: string,
): Promise<{ ok: true; report: StepReport } | CenterFailure> {
  const row = await deps.prisma.autopilotFinding.findUnique({ where: { id } });
  if (!row || !['OPEN', 'PREPARED'].includes(row.status)) return failure(404, 'constat_introuvable', 'Constat introuvable ou déjà traité.');
  const settings = await getAutopilotSettings(deps.prisma);
  if (settings.suspended) return failure(409, 'suspendu', 'SMART AUTOPILOT est suspendu.');
  if (settings.emergencyStop) return failure(409, 'arret_urgence', 'L’interrupteur d’urgence est activé.');
  const chan = await tryChannelContext(deps);
  if (!chan) return failure(503, 'discord_injoignable', 'Discord est injoignable : correction non appliquée.');
  const detection = await detectAutopilotIssues(deps);
  const issue = detection.issues.find((i) => issueKey(i) === row.dedupeKey);
  if (!issue?.fix) {
    await deps.prisma.autopilotFinding.update({ where: { id }, data: { status: 'RESOLVED', resolvedAt: deps.now() } });
    return failure(409, 'constat_perime', 'Le problème n’existe plus : rien à corriger.');
  }
  const report = await applyIssueFix(deps, chan, settings, issue, actor, { auto: false, allowDisable: true });
  if (!report) return failure(422, 'correction_impossible', 'Aucune correction sûre n’est possible.');
  await markFindingApplied(deps, row.dedupeKey, actor.discordId, report.ok);
  return { ok: true, report };
}

export async function dismissFinding(deps: CenterDeps, actor: CenterActor, id: string): Promise<{ ok: true } | CenterFailure> {
  const r = await deps.prisma.autopilotFinding.updateMany({
    where: { id, status: { in: ['OPEN', 'PREPARED'] } },
    data: { status: 'DISMISSED', decidedBy: actor.discordId },
  });
  if (r.count === 0) return failure(404, 'constat_introuvable', 'Constat introuvable ou déjà traité.');
  await logDecision(deps.prisma, { kind: 'dismiss', actor: actor.discordId, summary: 'Constat écarté par un administrateur.' }, deps.now());
  return { ok: true };
}

// ---------------------------------------------------------------------------------------------------------------- tableau de bord
export async function getDashboard(deps: CenterDeps) {
  const [settings, supervision, runs, decisions, snapshots, bot, configs, findings] = await Promise.all([
    getAutopilotSettings(deps.prisma),
    superviseAutomations(deps.prisma, deps.now()),
    listAutomationRuns(deps.prisma, { page: 1 }).catch(() => null),
    listDecisions(deps.prisma, 30),
    listSnapshots(deps.prisma),
    readBotStatus(deps.prisma),
    listAutomationConfigs(deps.prisma),
    listFindings(deps.prisma),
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
    findings,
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
