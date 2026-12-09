import { createHash } from 'node:crypto';
import type { PrismaClient } from '@robrun/db';
import { writeAudit } from '../audit';
import { getAutomationConfig, type AutomationConfigView, type Delivery } from './config';
import { getAutomation } from './constants';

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
      code: 'unknown' | 'not_needed' | 'no_channel' | 'already_open' | 'not_found' | 'wrong_state' | 'stale_preview';
    };

const open = ['PROPOSED', 'ACTIVE'];

export async function grantWaiver(
  prisma: PrismaClient,
  actor: Actor,
  automationKey: string,
  now: Date,
  /** Début de l'empreinte du message prévisualisé : relu DANS la transaction, sinon `stale_preview`. */
  preview: string,
): Promise<WaiverResult> {
  const def = getAutomation(automationKey);
  const cfg = await getAutomationConfig(prisma, automationKey);
  if (!def || !cfg) return { ok: false, code: 'unknown' };
  if (!cfg.channelId) return { ok: false, code: 'no_channel' };
  if (cfg.delivery !== 'full') return { ok: false, code: 'not_needed' };
  return prisma.$transaction(async (tx) => {
    const fresh = await getAutomationConfig(tx, automationKey);
    if (!fresh?.channelId || hashOfConfig(fresh).slice(0, 12) !== preview) return { ok: false as const, code: 'stale_preview' as const };
    const hash = hashOfConfig(fresh);
    const channelId = fresh.channelId;
    const existing = await tx.automationWaiver.findFirst({ where: { automationKey, status: { in: open } } });
    if (existing) {
      if (existing.status === 'ACTIVE' && existing.configHash === hash && existing.channelId === channelId)
        return { ok: false as const, code: 'already_open' as const };
      // Dérogation devenue sans effet (réglages modifiés) : remplacée.
      await tx.automationWaiver.update({
        where: { id: existing.id },
        data: { status: 'REVOKED', revokedBy: actor.discordId, revokedAt: now },
      });
    }
    const created = await tx.automationWaiver.create({
      data: {
        automationKey,
        channelId,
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
    await writeAudit(tx, {
      category: 'SYSTEM',
      action: 'automation.waiver_granted',
      actorDiscordId: actor.discordId,
      actorName: actor.username,
      targetType: 'automation',
      targetId: automationKey,
      details: { waiverId: created.id, channelId, delivery: 'full' },
      ip: actor.ip ?? null,
    });
    return { ok: true as const, id: created.id };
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
