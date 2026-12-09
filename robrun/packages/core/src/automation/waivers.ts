import { createHash } from 'node:crypto';
import type { Db, Prisma, PrismaClient } from '@robrun/db';
import { writeAudit } from '../audit';
import { getAutomationConfig, type AutomationConfigView, type Delivery } from './config';

/**
 * Dérogation de diffusion : un administrateur principal AUTORISE l'envoi du message COMPLET d'une automatisation sensible vers un salon
 * non réservé, après avoir vu le contenu et les destinataires. Un seul administrateur suffit ; pas d'échéance ; révocable à tout moment.
 * Elle est liée à une empreinte des réglages (salon, rôles, contenu) : toute modification la rend sans effet. Tout est audité.
 */
export interface WaiverFields {
  channelId: string | null;
  roleIds: readonly string[];
  mentionRoleIds: readonly string[];
  delivery: Delivery;
  title: string | null;
  body: string | null;
  color: number | null;
}

/** Empreinte des réglages qui déterminent QUI reçoit QUOI. La fréquence et les seuils n'en font pas partie. */
export function configHashOf(automationKey: string, f: WaiverFields): string {
  const canonical = JSON.stringify([
    automationKey,
    f.channelId,
    f.delivery,
    [...f.roleIds].sort(),
    [...f.mentionRoleIds].sort(),
    f.title,
    f.body,
    f.color,
  ]);
  return createHash('sha256').update(canonical).digest('hex');
}

export const hashOfConfig = (cfg: AutomationConfigView): string => configHashOf(cfg.key, cfg);

interface Actor {
  discordId: string;
  username: string;
  ip?: string | null;
}

export type WaiverResult =
  | { ok: true; id: string }
  | {
      ok: false;
      code: 'not_found' | 'wrong_state';
    };

const open = ['PROPOSED', 'ACTIVE'];

type Tx = Db;

/**
 * Autorise l'envoi COMPLET pour exactement ces réglages, DANS la transaction de l'appelant (enregistrement de la configuration) :
 * une dérogation ouverte devenue sans effet est remplacée ; si une dérogation identique existe déjà, elle est conservée.
 * L'administrateur principal a vu l'avertissement et confirmé à l'enregistrement : il est à la fois demandeur et confirmant.
 */
export async function authorizeFullDelivery(
  tx: Tx,
  actor: Actor,
  automationKey: string,
  fields: WaiverFields & { channelId: string },
  now: Date,
): Promise<string> {
  const hash = configHashOf(automationKey, fields);
  const existing = await tx.automationWaiver.findFirst({ where: { automationKey, status: { in: open } } });
  if (existing) {
    if (existing.status === 'ACTIVE' && existing.configHash === hash && existing.channelId === fields.channelId) return existing.id;
    await tx.automationWaiver.update({
      where: { id: existing.id },
      data: { status: 'REVOKED', revokedBy: actor.discordId, revokedAt: now },
    });
    await auditWaiver(tx, actor, 'automation.waiver_revoked', automationKey, {
      waiverId: existing.id,
      channelId: existing.channelId,
      replaced: true,
    });
  }
  const created = await tx.automationWaiver.create({
    data: {
      automationKey,
      channelId: fields.channelId,
      delivery: 'full',
      configHash: hash,
      status: 'ACTIVE',
      proposedBy: actor.discordId,
      proposedAt: now,
      confirmedBy: actor.discordId,
      confirmedAt: now,
      expiresAt: null,
    },
  });
  await auditWaiver(tx, actor, 'automation.waiver_granted', automationKey, {
    waiverId: created.id,
    channelId: fields.channelId,
    delivery: 'full',
  });
  return created.id;
}

/** Révoque une dérogation ouverte qui ne correspond plus aux réglages enregistrés (salon, contenu ou mode changés). */
export async function revokeStaleWaiver(tx: Tx, actor: Actor, automationKey: string, fields: WaiverFields, now: Date): Promise<void> {
  const existing = await tx.automationWaiver.findFirst({ where: { automationKey, status: { in: open } } });
  if (!existing) return;
  if (
    existing.status === 'ACTIVE' &&
    existing.configHash === configHashOf(automationKey, fields) &&
    existing.channelId === fields.channelId
  )
    return;
  await tx.automationWaiver.update({ where: { id: existing.id }, data: { status: 'REVOKED', revokedBy: actor.discordId, revokedAt: now } });
  await auditWaiver(tx, actor, 'automation.waiver_revoked', automationKey, {
    waiverId: existing.id,
    channelId: existing.channelId,
    stale: true,
  });
}

async function auditWaiver(tx: Tx, actor: Actor, action: string, automationKey: string, details: Prisma.InputJsonObject): Promise<void> {
  await writeAudit(tx, {
    category: 'SYSTEM',
    action,
    actorDiscordId: actor.discordId,
    actorName: actor.username,
    targetType: 'automation',
    targetId: automationKey,
    details,
    ip: actor.ip ?? null,
  });
}

export async function revokeWaiver(prisma: PrismaClient, actor: Actor, waiverId: string, now: Date): Promise<WaiverResult> {
  return prisma.$transaction(async (tx) => {
    const w = await tx.automationWaiver.findUnique({ where: { id: waiverId } });
    if (!w) return { ok: false as const, code: 'not_found' as const };
    const updated = await tx.automationWaiver.updateMany({
      where: { id: w.id, status: { in: open } },
      data: { status: 'REVOKED', revokedBy: actor.discordId, revokedAt: now },
    });
    if (updated.count !== 1) return { ok: false as const, code: 'wrong_state' as const };
    await writeAudit(tx, {
      category: 'SYSTEM',
      action: 'automation.waiver_revoked',
      actorDiscordId: actor.discordId,
      actorName: actor.username,
      targetType: 'automation',
      targetId: w.automationKey,
      details: { waiverId: w.id, channelId: w.channelId },
      ip: actor.ip ?? null,
    });
    return { ok: true as const, id: w.id };
  });
}

export interface WaiverView {
  id: string;
  automationKey: string;
  channelId: string;
  /** Les réglages actuels correspondent-ils à l'empreinte ? Sinon la dérogation est sans effet. */
  current: boolean;
  grantedAt: string | null;
  grantedBy: string | null;
}

/** Dérogations actives (sans échéance). */
export async function listOpenWaivers(prisma: PrismaClient): Promise<WaiverView[]> {
  const rows = await prisma.automationWaiver.findMany({ where: { status: 'ACTIVE' }, orderBy: { proposedAt: 'desc' } });
  const out: WaiverView[] = [];
  for (const w of rows) {
    const cfg = await getAutomationConfig(prisma, w.automationKey);
    out.push({
      id: w.id,
      automationKey: w.automationKey,
      channelId: w.channelId,
      current: !!cfg && cfg.channelId === w.channelId && hashOfConfig(cfg) === w.configHash,
      grantedAt: w.confirmedAt?.toISOString() ?? null,
      grantedBy: w.confirmedBy,
    });
  }
  return out;
}
