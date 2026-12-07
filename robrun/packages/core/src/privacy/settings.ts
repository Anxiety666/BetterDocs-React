import { Prisma, type Db, type PrismaClient } from '@robrun/db';
import { writeAudit } from '../audit';
import { attestSettingsConfirmation } from './attest';
import { PURGE_DAYS, PURGE_FLAG, previewPurge } from './purge';
import { PURGE_KINDS, type PurgeKind } from './constants';

export interface PrivacyActor {
  discordId: string;
  username: string;
  ip?: string | null;
}

export const RETENTION_FIELDS = [
  'ipRetentionDays',
  'authRetentionDays',
  'auditRetentionDays',
  'announcementRetentionDays',
  'formerMemberRetentionDays',
] as const;
export const FLAG_FIELDS = [
  'purgeIpEnabled',
  'purgeAuthEnabled',
  'purgeAuditEnabled',
  'purgeAnnouncementsEnabled',
  'anonymizeFormerEnabled',
] as const;

export interface PrivacySettingsChange {
  ipRetentionDays?: number;
  authRetentionDays?: number;
  auditRetentionDays?: number;
  announcementRetentionDays?: number;
  formerMemberRetentionDays?: number;
  coolingOffDays?: number;
  purgeIpEnabled?: boolean;
  purgeAuthEnabled?: boolean;
  purgeAuditEnabled?: boolean;
  purgeAnnouncementsEnabled?: boolean;
  anonymizeFormerEnabled?: boolean;
  auditExtensionReason?: string | null;
}

export interface PrivacySettingsDto extends Required<Omit<PrivacySettingsChange, 'auditExtensionReason'>> {
  auditExtensionReason: string | null;
  pendingChange: PrivacySettingsChange | null;
  pendingBy: string | null;
  pendingAt: string | null;
  version: number;
  updatedBy: string | null;
}

const RANGES: Record<string, [number, number]> = {
  ipRetentionDays: [30, 3650],
  authRetentionDays: [90, 3650],
  auditRetentionDays: [90, 3650],
  announcementRetentionDays: [30, 3650],
  formerMemberRetentionDays: [30, 3650],
  coolingOffDays: [0, 28],
};

export async function getPrivacySettings(db: Db): Promise<PrivacySettingsDto> {
  const s = await db.privacySettings.upsert({ where: { id: 'privacy' }, create: { id: 'privacy' }, update: {} });
  return {
    ipRetentionDays: s.ipRetentionDays,
    authRetentionDays: s.authRetentionDays,
    auditRetentionDays: s.auditRetentionDays,
    announcementRetentionDays: s.announcementRetentionDays,
    formerMemberRetentionDays: s.formerMemberRetentionDays,
    coolingOffDays: s.coolingOffDays,
    purgeIpEnabled: s.purgeIpEnabled,
    purgeAuthEnabled: s.purgeAuthEnabled,
    purgeAuditEnabled: s.purgeAuditEnabled,
    purgeAnnouncementsEnabled: s.purgeAnnouncementsEnabled,
    anonymizeFormerEnabled: s.anonymizeFormerEnabled,
    auditExtensionReason: s.auditExtensionReason,
    pendingChange: (s.pendingChange as PrivacySettingsChange | null) ?? null,
    pendingBy: s.pendingBy,
    pendingAt: s.pendingAt?.toISOString() ?? null,
    version: s.version,
    updatedBy: s.updatedBy,
  };
}

/** Validation métier (bornes, justification d'une durée d'audit prolongée). Retourne un message ou null. */
export function validateSettingsChange(current: PrivacySettingsDto, change: PrivacySettingsChange): string | null {
  const next = { ...current, ...change };
  for (const [k, [lo, hi]] of Object.entries(RANGES)) {
    const v = (next as unknown as Record<string, number>)[k]!;
    if (!Number.isInteger(v) || v < lo || v > hi) return `La valeur « ${k} » doit être comprise entre ${lo} et ${hi} jours.`;
  }
  if (next.auditRetentionDays > 365 && (next.auditExtensionReason ?? '').trim().length < 10)
    return "Une durée d'audit supérieure à 12 mois doit être justifiée (10 caractères au moins).";
  return null;
}

/** Une activation de purge ou une réduction de durée est irréversible côté données : elle exige un second administrateur. */
export function needsSecondValidation(current: PrivacySettingsDto, change: PrivacySettingsChange): boolean {
  for (const f of FLAG_FIELDS) if (change[f] === true && !current[f]) return true;
  for (const f of RETENTION_FIELDS) if (change[f] !== undefined && change[f] < current[f]) return true;
  if (change.coolingOffDays !== undefined && change.coolingOffDays < current.coolingOffDays) return true;
  return false;
}

function onlyChanged(current: PrivacySettingsDto, change: PrivacySettingsChange): PrivacySettingsChange {
  const out: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(change)) if (v !== undefined && (current as unknown as Record<string, unknown>)[k] !== v) out[k] = v;
  return out;
}

export type PrivacySettingsResult =
  | { ok: true; status: 'applied' | 'pending' }
  | { ok: false; code: 'invalid' | 'no_change' | 'nothing_pending' | 'same_person' | 'stale'; message: string }
  | { ok: false; code: 'ack_required'; message: string; previews: Record<string, number> };

const logKind = async (db: Db, kind: string, actor: PrivacyActor, details: object) =>
  db.privacyLog.create({ data: { kind, actor: actor.discordId, details: details } });

/** Modifie les réglages : application directe, ou proposition à confirmer par un AUTRE administrateur. */
export async function changePrivacySettings(
  prisma: PrismaClient,
  actor: PrivacyActor,
  change: PrivacySettingsChange,
  now: Date,
): Promise<PrivacySettingsResult> {
  return prisma.$transaction(async (tx) => {
    const current = await getPrivacySettings(tx);
    const diff = onlyChanged(current, change);
    if (Object.keys(diff).length === 0) return { ok: false, code: 'no_change', message: 'Aucune modification.' };
    const invalid = validateSettingsChange(current, diff);
    if (invalid) return { ok: false, code: 'invalid', message: invalid };
    const fields = Object.keys(diff);
    if (needsSecondValidation(current, diff)) {
      await tx.privacySettings.update({
        where: { id: 'privacy' },
        data: { pendingChange: diff as Prisma.InputJsonObject, pendingBy: actor.discordId, pendingAt: now },
      });
      await logKind(tx, 'settings.proposed', actor, { fields });
      await writeAudit(tx, {
        category: 'SYSTEM',
        action: 'privacy.settings_proposed',
        actorDiscordId: actor.discordId,
        actorName: actor.username,
        details: { fields },
        ip: actor.ip ?? null,
      });
      return { ok: true, status: 'pending' } as const;
    }
    await tx.privacySettings.update({
      where: { id: 'privacy' },
      data: { ...diff, version: { increment: 1 }, updatedBy: actor.discordId },
    });
    await logKind(tx, 'settings.changed', actor, { fields });
    await writeAudit(tx, {
      category: 'SYSTEM',
      action: 'privacy.settings_changed',
      actorDiscordId: actor.discordId,
      actorName: actor.username,
      details: { fields },
      ip: actor.ip ?? null,
    });
    return { ok: true, status: 'applied' } as const;
  });
}

/** Confirmation (par un administrateur différent du proposant) ou annulation de la proposition en attente. */
/** Catégories de purge dont la confirmation a un effet destructeur : activation, ou durée raccourcie sur une purge déjà active. */
export function destructiveKinds(current: PrivacySettingsDto, change: PrivacySettingsChange): PurgeKind[] {
  return PURGE_KINDS.filter((k) => {
    const flag = PURGE_FLAG[k];
    const days = PURGE_DAYS[k];
    const enabling = change[flag] === true && !current[flag];
    const shortening = (change[flag] ?? current[flag]) === true && change[days] !== undefined && change[days] < current[days];
    return enabling || shortening;
  });
}

/** Simulation de ce qu'une proposition supprimerait, avec les durées PROPOSÉES (lecture seule). */
export async function simulateChange(db: Db, current: PrivacySettingsDto, change: PrivacySettingsChange): Promise<Record<string, number>> {
  const out: Record<string, number> = {};
  for (const k of destructiveKinds(current, change))
    out[k] = (await previewPurge(db, k, change[PURGE_DAYS[k]] ?? current[PURGE_DAYS[k]])).count;
  return out;
}

export async function resolvePendingSettings(
  prisma: PrismaClient,
  actor: PrivacyActor,
  action: 'confirm' | 'cancel',
  now: Date,
  opts: { attestKey: string | null; acknowledged?: Record<string, number> } = { attestKey: null },
): Promise<PrivacySettingsResult> {
  void now;
  return prisma.$transaction(async (tx) => {
    const current = await getPrivacySettings(tx);
    if (!current.pendingChange || !current.pendingBy)
      return { ok: false, code: 'nothing_pending', message: 'Aucune proposition en attente.' };
    if (action === 'cancel') {
      await tx.privacySettings.update({
        where: { id: 'privacy' },
        data: { pendingChange: Prisma.DbNull, pendingBy: null, pendingAt: null },
      });
      await logKind(tx, 'settings.proposal_cancelled', actor, {});
      return { ok: true, status: 'applied' } as const;
    }
    if (current.pendingBy === actor.discordId)
      return { ok: false, code: 'same_person', message: 'La confirmation doit venir d’un autre administrateur que le proposant.' };
    const invalid = validateSettingsChange(current, current.pendingChange);
    if (invalid) return { ok: false, code: 'invalid', message: invalid };
    if (!opts.attestKey)
      return { ok: false, code: 'invalid', message: 'Clé d’attestation non configurée (PRIVACY_ATTEST_KEY) : confirmation impossible.' };
    // Confirmation explicite après SIMULATION : l'administrateur doit avoir vu (et reconnaître) le nombre exact d'éléments concernés.
    const previews = await simulateChange(tx, current, current.pendingChange);
    for (const [k, n] of Object.entries(previews))
      if (opts.acknowledged?.[k] !== n)
        return {
          ok: false,
          code: 'ack_required',
          message: 'Reconnaissez le nombre d’éléments concernés par la simulation avant de confirmer.',
          previews,
        };
    const fields = Object.keys(current.pendingChange);
    await tx.privacySettings.update({
      where: { id: 'privacy' },
      data: {
        confirmAttestation: attestSettingsConfirmation(opts.attestKey, current.pendingBy, actor.discordId, current.pendingChange),
        ...current.pendingChange,
        pendingChange: Prisma.DbNull,
        pendingBy: null,
        pendingAt: null,
        version: { increment: 1 },
        updatedBy: actor.discordId,
      },
    });
    await logKind(tx, 'settings.confirmed', actor, { fields, proposedBy: current.pendingBy });
    await writeAudit(tx, {
      category: 'SYSTEM',
      action: 'privacy.settings_confirmed',
      actorDiscordId: actor.discordId,
      actorName: actor.username,
      details: { fields },
      ip: actor.ip ?? null,
    });
    return { ok: true, status: 'applied' } as const;
  });
}
