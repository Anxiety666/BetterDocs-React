import { createHash } from 'node:crypto';
import type { PrismaClient } from '@robrun/db';
import { writeAudit } from '../audit';
import { getAutomationConfig, type AutomationConfigView, type Delivery } from './config';
import { getAutomation } from './constants';

/**
 * Dérogation de diffusion : un administrateur principal PROPOSE d'envoyer le contenu COMPLET d'une automatisation sensible vers un salon
 * non réservé aux rôles autorisés ; un AUTRE administrateur principal la CONFIRME après avoir vu le contenu et les destinataires.
 * La dérogation est liée à une empreinte des réglages (salon, rôles, contenu) : toute modification l'invalide. Elle expire.
 */
export const WAIVER_PROPOSAL_HOURS = 24;
export const WAIVER_VALID_DAYS = 30;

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
      code: 'unknown' | 'not_needed' | 'no_channel' | 'already_open' | 'not_found' | 'same_admin' | 'expired' | 'changed' | 'wrong_state';
    };

const open = ['PROPOSED', 'ACTIVE'];

export async function proposeWaiver(prisma: PrismaClient, actor: Actor, automationKey: string, now: Date): Promise<WaiverResult> {
  const def = getAutomation(automationKey);
  const cfg = await getAutomationConfig(prisma, automationKey);
  if (!def || !cfg) return { ok: false, code: 'unknown' };
  if (!cfg.channelId) return { ok: false, code: 'no_channel' };
  if (cfg.delivery !== 'full') return { ok: false, code: 'not_needed' };
  const hash = hashOfConfig(cfg);
  return prisma.$transaction(async (tx) => {
    const existing = await tx.automationWaiver.findFirst({ where: { automationKey, status: { in: open } } });
    if (existing) {
      const stale = existing.expiresAt.getTime() <= now.getTime() || existing.configHash !== hash || existing.channelId !== cfg.channelId;
      if (!stale) return { ok: false as const, code: 'already_open' as const };
      await tx.automationWaiver.update({
        where: { id: existing.id },
        data: { status: 'REVOKED', revokedBy: actor.discordId, revokedAt: now },
      });
    }
    const created = await tx.automationWaiver.create({
      data: {
        automationKey,
        channelId: cfg.channelId!,
        delivery: 'full',
        configHash: hash,
        status: 'PROPOSED',
        proposedBy: actor.discordId,
        proposedAt: now,
        expiresAt: new Date(now.getTime() + WAIVER_PROPOSAL_HOURS * 3_600_000),
      },
    });
    await writeAudit(tx, {
      category: 'SYSTEM',
      action: 'automation.waiver_proposed',
      actorDiscordId: actor.discordId,
      actorName: actor.username,
      targetType: 'automation',
      targetId: automationKey,
      details: { waiverId: created.id, channelId: cfg.channelId, delivery: 'full' },
      ip: actor.ip ?? null,
    });
    return { ok: true as const, id: created.id };
  });
}

/** Confirmation par un administrateur DIFFÉRENT du proposant ; les réglages ne doivent pas avoir changé depuis la proposition. */
export async function confirmWaiver(prisma: PrismaClient, actor: Actor, waiverId: string, now: Date): Promise<WaiverResult> {
  return prisma.$transaction(async (tx) => {
    const w = await tx.automationWaiver.findUnique({ where: { id: waiverId } });
    if (!w) return { ok: false as const, code: 'not_found' as const };
    if (w.status !== 'PROPOSED') return { ok: false as const, code: 'wrong_state' as const };
    if (w.proposedBy === actor.discordId) return { ok: false as const, code: 'same_admin' as const };
    if (w.expiresAt.getTime() <= now.getTime()) return { ok: false as const, code: 'expired' as const };
    const cfg = await getAutomationConfig(tx, w.automationKey);
    const unchanged = cfg !== null && cfg.channelId === w.channelId && hashOfConfig(cfg) === w.configHash;
    if (!unchanged) return { ok: false as const, code: 'changed' as const };
    const updated = await tx.automationWaiver.updateMany({
      where: { id: w.id, status: 'PROPOSED' },
      data: {
        status: 'ACTIVE',
        confirmedBy: actor.discordId,
        confirmedAt: now,
        expiresAt: new Date(now.getTime() + WAIVER_VALID_DAYS * 86_400_000),
      },
    });
    if (updated.count !== 1) return { ok: false as const, code: 'wrong_state' as const };
    await writeAudit(tx, {
      category: 'SYSTEM',
      action: 'automation.waiver_confirmed',
      actorDiscordId: actor.discordId,
      actorName: actor.username,
      targetType: 'automation',
      targetId: w.automationKey,
      details: { waiverId: w.id, channelId: w.channelId, delivery: w.delivery },
      ip: actor.ip ?? null,
    });
    return { ok: true as const, id: w.id };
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
  status: 'PROPOSED' | 'ACTIVE';
  /** Les réglages actuels correspondent-ils à l'empreinte ? Sinon la dérogation est sans effet. */
  current: boolean;
  proposedBy: string;
  /** Début de l'empreinte des réglages : l'administrateur qui confirme doit la recopier (il a vu ce contenu-là). */
  fingerprint: string;
  proposedAt: string;
  confirmedBy: string | null;
  expiresAt: string;
}

/** Dérogations ouvertes (proposées ou actives, non expirées). */
export async function listOpenWaivers(prisma: PrismaClient, now: Date): Promise<WaiverView[]> {
  const rows = await prisma.automationWaiver.findMany({
    where: { status: { in: ['PROPOSED', 'ACTIVE'] }, expiresAt: { gt: now } },
    orderBy: { proposedAt: 'desc' },
  });
  const out: WaiverView[] = [];
  for (const w of rows) {
    const cfg = await getAutomationConfig(prisma, w.automationKey);
    out.push({
      id: w.id,
      automationKey: w.automationKey,
      channelId: w.channelId,
      status: w.status as 'PROPOSED' | 'ACTIVE',
      current: !!cfg && cfg.channelId === w.channelId && hashOfConfig(cfg) === w.configHash,
      proposedBy: w.proposedBy,
      fingerprint: w.configHash.slice(0, 12),
      proposedAt: w.proposedAt.toISOString(),
      confirmedBy: w.confirmedBy,
      expiresAt: w.expiresAt.toISOString(),
    });
  }
  return out;
}
