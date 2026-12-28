import { writeAudit } from '../audit';
import { discordFailure, failure } from '../discord-center/context';
import type { DiscordChannelWrite, DiscordRoleWrite } from '../discord/types';
import { discordReason, runWrite, type ManagerContext, type ManagerResult } from './context';
import { parseBits } from './bits';
import { confidentialTicketChannelIds } from './tickets';
import { checkRoleEdit } from './role-policy';
import {
  captureSnapshot,
  checkChannelRights,
  checkOverwrite,
  diffSnapshots,
  exportSnapshot,
  parseImport,
  planRestore,
  restoreConfirmPhrase,
  snapshotDigest,
  snapshotSchema,
  type DiffEntry,
  type ExportEnvelope,
  type RestoreOp,
  type StructureSnapshot,
} from './structure';

export const MAX_BACKUPS = 60;

export interface BackupSummary {
  id: string;
  label: string;
  kind: string;
  digest: string;
  createdAt: string;
  roles: number;
  channels: number;
}

const summarize = (b: { id: string; label: string; kind: string; digest: string; createdAt: Date; snapshot: unknown }): BackupSummary => {
  const s = snapshotSchema.safeParse(b.snapshot);
  return {
    id: b.id,
    label: b.label,
    kind: b.kind,
    digest: b.digest,
    createdAt: b.createdAt.toISOString(),
    roles: s.success ? s.data.roles.length : 0,
    channels: s.success ? s.data.channels.length : 0,
  };
};

/** État actuel du serveur : seulement rôles, salons et réglages autorisés (aucun membre, message, jeton ni secret). */
export function currentSnapshot(ctx: ManagerContext): StructureSnapshot {
  return captureSnapshot({ guildId: ctx.deps.guildId, now: ctx.deps.now(), roles: ctx.roles, channels: ctx.channels });
}

export async function listBackups(ctx: ManagerContext): Promise<ManagerResult<{ backups: BackupSummary[] }>> {
  const rows = await ctx.deps.prisma.structureBackup.findMany({ orderBy: { createdAt: 'desc' }, take: MAX_BACKUPS });
  return { ok: true, backups: rows.map(summarize) };
}

async function load(ctx: ManagerContext, id: string): Promise<StructureSnapshot | null> {
  if (id === 'current') return currentSnapshot(ctx);
  if (!/^[A-Za-z0-9_-]{10,40}$/.test(id)) return null;
  const row = await ctx.deps.prisma.structureBackup.findUnique({ where: { id } });
  if (!row) return null;
  const p = snapshotSchema.safeParse(row.snapshot);
  return p.success ? p.data : null;
}

/** Sauvegarde : une copie de la structure ; ne touche pas à Discord, donc indépendante de l'interrupteur d'écriture. */
export async function createBackup(
  ctx: ManagerContext,
  label: string,
  kind: 'MANUAL' | 'AUTO' | 'PRE_RESTORE' | 'IMPORT' = 'MANUAL',
  snapshot?: StructureSnapshot,
): Promise<ManagerResult<{ backup: BackupSummary }>> {
  const clean = label
    .replace(/[\p{Cc}\p{Cf}]/gu, '')
    .trim()
    .slice(0, 80);
  if (clean.length < 2) return failure(422, 'libelle_requis', 'Donnez un nom à la sauvegarde (2 caractères minimum).');
  const snap = snapshot ?? currentSnapshot(ctx);
  const prisma = ctx.deps.prisma;
  const actor = ctx.actor;
  const row = await prisma.$transaction(async (tx) => {
    await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext('manager:backups'))`;
    const count = await tx.structureBackup.count();
    if (count >= MAX_BACKUPS && kind !== 'PRE_RESTORE') return null;
    const created = await tx.structureBackup.create({
      data: {
        label: clean,
        kind,
        digest: snapshotDigest(snap),
        snapshot: snap,
        createdByUserId: actor.userId,
      },
    });
    await writeAudit(tx, {
      category: 'SYSTEM',
      action: 'server_manager.backup.create',
      actorDiscordId: actor.discordId,
      actorName: actor.username,
      ip: actor.ip ?? null,
      targetType: 'backup',
      targetId: created.id,
      details: { kind },
    });
    return created;
  });
  if (!row) return failure(409, 'limite_sauvegardes', `Limite de ${MAX_BACKUPS} sauvegardes atteinte : supprimez-en une ancienne.`);
  return { ok: true, backup: summarize(row) };
}

export async function deleteBackup(ctx: ManagerContext, id: string): Promise<ManagerResult<object>> {
  if (!/^[A-Za-z0-9_-]{10,40}$/.test(id)) return failure(404, 'sauvegarde_introuvable', 'Sauvegarde introuvable.');
  const { prisma } = ctx.deps;
  const done = await prisma.$transaction(async (tx) => {
    const r = await tx.structureBackup.deleteMany({ where: { id } });
    if (r.count === 0) return false;
    await writeAudit(tx, {
      category: 'SYSTEM',
      action: 'server_manager.backup.delete',
      actorDiscordId: ctx.actor.discordId,
      actorName: ctx.actor.username,
      ip: ctx.actor.ip ?? null,
      targetType: 'backup',
      targetId: id,
    });
    return true;
  });
  return done ? { ok: true } : failure(404, 'sauvegarde_introuvable', 'Sauvegarde introuvable.');
}

/** Compare deux configurations (identifiant de sauvegarde ou `current`). */
export async function compareConfigs(ctx: ManagerContext, a: string, b: string): Promise<ManagerResult<{ diff: DiffEntry[] }>> {
  const [sa, sb] = await Promise.all([load(ctx, a), load(ctx, b)]);
  if (!sa || !sb) return failure(404, 'sauvegarde_introuvable', 'Une des deux configurations est introuvable.');
  return { ok: true, diff: diffSnapshots(sa, sb) };
}

/** Historique des modifications de la structure : journal d'audit du SERVER MANAGER (identifiants et actions seulement). */
export async function structureHistory(ctx: ManagerContext, take = 100) {
  const rows = await ctx.deps.prisma.auditLog.findMany({
    where: { action: { startsWith: 'server_manager.' } },
    orderBy: { createdAt: 'desc' },
    take: Math.min(Math.max(take, 1), 200),
    select: { id: true, action: true, actorName: true, targetType: true, targetId: true, createdAt: true },
  });
  const hidden = await confidentialTicketChannelIds(ctx.deps.prisma);
  return {
    ok: true as const,
    history: rows
      .filter((r) => !(r.targetId && hidden.has(r.targetId)))
      .map((r) => ({
        id: r.id,
        action: r.action,
        actor: r.actorName,
        targetType: r.targetType,
        targetId: r.targetId,
        at: r.createdAt.toISOString(),
      })),
  };
}

export async function simulateRestore(
  ctx: ManagerContext,
  backupId: string,
): Promise<ManagerResult<{ ops: RestoreOp[]; ignored: string[]; confirmPhrase: string | null }>> {
  const target = await load(ctx, backupId);
  if (!target) return failure(404, 'sauvegarde_introuvable', 'Sauvegarde introuvable.');
  if (target.guildId !== ctx.deps.guildId)
    return failure(
      409,
      'autre_serveur',
      'Cette sauvegarde vient d’un autre serveur : elle ne peut pas être restaurée ici (identifiants différents).',
    );
  const { ops, ignored } = planRestore(target, currentSnapshot(ctx));
  return { ok: true, ops, ignored, confirmPhrase: restoreConfirmPhrase(ops) };
}

export interface RestoreOutcome {
  applied: string[];
  failed: { opId: string; code: string }[];
  skipped: { opId: string; reason: string }[];
  safetyBackupId: string | null;
}

/**
 * Restauration SÉLECTIVE : seules les opérations cochées sont appliquées, chacune revalidée (hiérarchie, droits, anti-escalade) comme une
 * écriture manuelle. Une sauvegarde de sécurité de l'état actuel est créée AVANT. Une opération refusée n'arrête pas les autres.
 */
export async function restoreSelective(
  ctx: ManagerContext,
  p: { backupId: string; opIds: string[]; confirmPhrase?: string; idempotencyKey: string },
): Promise<ManagerResult<RestoreOutcome & { replay?: boolean }>> {
  const sim = await simulateRestore(ctx, p.backupId);
  if (!sim.ok) return sim;
  if (p.opIds.length === 0 || p.opIds.length > 200) return failure(422, 'selection_invalide', 'Sélectionnez entre 1 et 200 opérations.');
  const chosen = sim.ops.filter((o) => p.opIds.includes(o.opId));
  if (chosen.length !== new Set(p.opIds).size)
    return failure(409, 'simulation_perimee', 'Certaines opérations ne sont plus d’actualité : relancez la simulation.');
  const phrase = restoreConfirmPhrase(chosen);
  if (phrase && p.confirmPhrase !== phrase) return failure(422, 'confirmation_requise', `Saisissez « ${phrase} » pour confirmer.`);
  const rights = checkChannelRights(ctx.actorGuildPerms, ctx.botGuildPerms);
  if (chosen.some((o) => o.kind === 'channel') && !rights.ok)
    return failure(403, rights.code ?? 'droit_discord_manquant', rights.message ?? '');
  const target = (await load(ctx, p.backupId))!;
  const origin = await ctx.deps.prisma.structureBackup.findUnique({ where: { id: p.backupId }, select: { kind: true } });
  if (origin?.kind === 'IMPORT' && !ctx.isOwner)
    return failure(
      403,
      'import_reserve',
      'Une sauvegarde importée ne peut être restaurée que par un administrateur principal (son contenu n’est pas signé).',
    );
  const res = await runWrite(
    ctx,
    { area: 'RESTORE', action: 'apply', targetId: p.backupId.slice(0, 40), idempotencyKey: p.idempotencyKey },
    async () => {
      // Sauvegarde de sécurité créée APRÈS les contrôles de `runWrite` (interrupteur, idempotence, plafond) : un appel refusé ou rejoué n'écrit rien.
      const safety = await createBackup(ctx, `Avant restauration ${ctx.deps.now().toISOString().slice(0, 16)}`, 'PRE_RESTORE');
      if (!safety.ok) throw new Error(safety.code);
      const stale = await ctx.deps.prisma.structureBackup.findMany({
        where: { kind: 'PRE_RESTORE' },
        orderBy: { createdAt: 'desc' },
        skip: 20,
        select: { id: true },
      });
      if (stale.length > 0) await ctx.deps.prisma.structureBackup.deleteMany({ where: { id: { in: stale.map((x) => x.id) } } });
      const out: RestoreOutcome = { applied: [], failed: [], skipped: [], safetyBackupId: safety.backup.id };
      const reason = discordReason(ctx.actor, 'restauration de configuration');
      const d = ctx.deps.discord;
      const idMap = new Map<string, string>();
      for (const op of chosen) {
        try {
          if (op.kind === 'role') {
            const live = ctx.roles.find((r) => r.id === op.id);
            const verdict = checkRoleEdit({
              guildId: ctx.deps.guildId,
              actor: ctx.roleActor,
              bot: ctx.roleBot,
              target: op.action === 'update' ? (live ?? null) : null,
              newPermissions:
                op.action === 'create' ? op.role.permissions : op.fields.find((f) => f.field === 'permissions')?.to?.toString(),
              protectedRoleIds: ctx.settings.protectedRoleIds,
              action: op.action,
            });
            if (!verdict.ok) {
              out.skipped.push({ opId: op.opId, reason: verdict.message });
              continue;
            }
            if (op.action === 'create') {
              const body: DiscordRoleWrite = {
                name: op.role.name,
                color: op.role.color,
                hoist: op.role.hoist,
                mentionable: op.role.mentionable,
                permissions: op.role.permissions,
              };
              const created = await d.createRole(ctx.deps.guildId, body, reason);
              idMap.set(op.id, created.id);
            } else {
              const body: DiscordRoleWrite = {};
              for (const f of op.fields) {
                if (f.field === 'name') body.name = String(f.to);
                if (f.field === 'color') body.color = Number(f.to);
                if (f.field === 'hoist') body.hoist = Boolean(f.to);
                if (f.field === 'mentionable') body.mentionable = Boolean(f.to);
                if (f.field === 'permissions') body.permissions = String(f.to);
              }
              await d.modifyRole(ctx.deps.guildId, op.id, body, reason);
            }
          } else {
            const wanted = target.channels.find((c) => c.id === op.id);
            if (!wanted) continue;
            if (ctx.settings.protectedChannelIds.includes(op.id) && !ctx.isOwner) {
              out.skipped.push({ opId: op.opId, reason: 'Salon protégé.' });
              continue;
            }
            const overwrites: NonNullable<DiscordChannelWrite['permission_overwrites']> = [];
            let refused: string | null = null;
            for (const o of wanted.overwrites) {
              if (o.type !== 'role') continue;
              const rid = idMap.get(o.id) ?? o.id;
              const target = ctx.roles.find((r) => r.id === rid);
              if (!target && !idMap.has(o.id)) continue;
              if (
                target &&
                target.id !== ctx.deps.guildId &&
                !ctx.isOwner &&
                (target.position >= ctx.roleActor.topPosition || ctx.settings.protectedRoleIds.includes(rid))
              ) {
                refused = `Surcharge du rôle « ${target.name} » : au-dessus de votre rôle ou protégé.`;
                break;
              }
              const c = checkOverwrite(ctx.actorGuildPerms, parseBits(o.allow), parseBits(o.deny));
              if (!c.ok) {
                refused = c.message ?? 'Surcharge refusée.';
                break;
              }
              overwrites.push({ id: rid, type: 0, allow: o.allow, deny: o.deny });
            }
            if (refused) {
              out.skipped.push({ opId: op.opId, reason: refused });
              continue;
            }
            // Fusion, jamais de remplacement : on garde les surcharges existantes que la sauvegarde ne mentionne pas (membres, bot, rôles récents).
            const current = ctx.channels.find((c) => c.id === op.id);
            if (current)
              for (const cur of current.overwrites)
                if (!overwrites.some((x) => x.id === cur.id))
                  overwrites.push({ id: cur.id, type: cur.type === 'member' ? 1 : 0, allow: cur.allow, deny: cur.deny });
            const type = wanted.type;
            const parent = wanted.parentId && ctx.channels.some((c) => c.id === wanted.parentId) ? wanted.parentId : null;
            if (op.action === 'create') {
              await d.createChannel(
                ctx.deps.guildId,
                {
                  name: wanted.name,
                  type,
                  parent_id: type === 4 ? null : parent,
                  nsfw: wanted.nsfw,
                  ...(type === 0 || type === 5 || type === 15 ? { topic: wanted.topic, rate_limit_per_user: wanted.slowmode } : {}),
                  ...(type === 2 || type === 13 ? { user_limit: wanted.userLimit } : {}),
                  permission_overwrites: overwrites,
                },
                reason,
              );
            } else {
              const wantsOverwrites = op.fields.some((f) => f.field === 'overwrites');
              const body: DiscordChannelWrite = {
                name: wanted.name,
                nsfw: wanted.nsfw,
                ...(type !== 4 ? { parent_id: parent } : {}),
                ...(type === 0 || type === 5 || type === 15 ? { topic: wanted.topic, rate_limit_per_user: wanted.slowmode } : {}),
                ...(type === 2 || type === 13 ? { user_limit: wanted.userLimit } : {}),
                ...(wantsOverwrites ? { permission_overwrites: overwrites } : {}),
              };
              await d.modifyChannel(op.id, body, reason);
            }
          }
          out.applied.push(op.opId);
        } catch (e) {
          const f = discordFailure(e);
          out.failed.push({ opId: op.opId, code: f.code });
        }
      }
      return out;
    },
  );
  if (!res.ok) return res;
  if ('replay' in res && res.replay) return { ok: true, applied: [], failed: [], skipped: [], safetyBackupId: null, replay: true };
  return { ok: true, ...res.result };
}

// ---------------------------------------------------------------------------------------------------------------- export / import

export async function exportBackup(ctx: ManagerContext, id: string): Promise<ManagerResult<{ envelope: ExportEnvelope }>> {
  const s = await load(ctx, id);
  if (!s) return failure(404, 'sauvegarde_introuvable', 'Sauvegarde introuvable.');
  return { ok: true, envelope: exportSnapshot(s) };
}

/** Import d'un export : forme stricte et empreinte vérifiées, ajouté comme sauvegarde (jamais appliqué directement). */
export async function importBackup(ctx: ManagerContext, raw: unknown, label: string): Promise<ManagerResult<{ backup: BackupSummary }>> {
  const parsed = parseImport(raw);
  if (!parsed.ok) return failure(422, parsed.code, parsed.message);
  // Les surcharges de MEMBRE n'entrent jamais (identifiants personnels, comme à la capture) ; l'empreinte est recalculée sur ce qui est gardé.
  const cleaned = {
    ...parsed.snapshot,
    channels: parsed.snapshot.channels.map((c) => ({ ...c, overwrites: c.overwrites.filter((o) => o.type === 'role') })),
  };
  return createBackup(ctx, label, 'IMPORT', cleaned);
}
