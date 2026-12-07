import type { Db, PrismaClient } from '@robrun/db';
import { writeAudit } from '../audit';
import { isSnowflake } from '../discord/snowflake';
import type { ChannelKind } from './constants';

const ID = 'financial';

export interface ChannelSetting {
  enabled: boolean;
  channelId: string | null;
}
export interface FinancialNotificationSettingsDto {
  additions: ChannelSetting;
  withdrawals: ChannelSetting;
  includeReason: boolean;
  updatedBy: string | null;
  updatedAt: string | null;
}

type Row = Awaited<ReturnType<PrismaClient['financialNotificationSettings']['findUnique']>>;

export function toSettingsDto(row: Row): FinancialNotificationSettingsDto {
  const ok = (v: string | null | undefined) => (v && isSnowflake(v) ? v : null);
  const additions = ok(row?.additionsChannelId);
  const withdrawals = ok(row?.withdrawalsChannelId);
  return {
    // Une publication n'est jamais « active » sans salon valide, quoi que contienne la ligne.
    additions: { enabled: Boolean(row?.additionsEnabled && additions), channelId: additions },
    withdrawals: { enabled: Boolean(row?.withdrawalsEnabled && withdrawals), channelId: withdrawals },
    includeReason: row?.includeReason ?? false,
    updatedBy: row?.updatedBy ?? null,
    updatedAt: row?.updatedAt.toISOString() ?? null,
  };
}

/** Réglages courants. Sans ligne : tout est désactivé et aucun salon n'est choisi (jamais de valeur par défaut codée en dur). */
export async function getFinancialNotificationSettings(db: Db): Promise<FinancialNotificationSettingsDto> {
  return toSettingsDto(await db.financialNotificationSettings.findUnique({ where: { id: ID } }));
}

export const channelOf = (s: FinancialNotificationSettingsDto, kind: ChannelKind): ChannelSetting =>
  kind === 'ADDITIONS' ? s.additions : s.withdrawals;

export interface SettingsInput {
  additions: ChannelSetting;
  withdrawals: ChannelSetting;
  includeReason: boolean;
}

export type SetSettingsResult =
  { ok: true; settings: FinancialNotificationSettingsDto } | { ok: false; code: 'invalid_channel' | 'channel_required' };

/** Enregistre les réglages. Activer sans salon, ou avec un identifiant invalide, est refusé. Audit : identifiants et indicateurs seulement. */
export async function setFinancialNotificationSettings(
  prisma: PrismaClient,
  actor: { discordId: string; username: string; ip?: string | null },
  input: SettingsInput,
  now: Date,
): Promise<SetSettingsResult> {
  for (const c of [input.additions, input.withdrawals]) {
    if (c.channelId !== null && !isSnowflake(c.channelId)) return { ok: false, code: 'invalid_channel' };
    if (c.enabled && c.channelId === null) return { ok: false, code: 'channel_required' };
  }
  const data = {
    additionsChannelId: input.additions.channelId,
    withdrawalsChannelId: input.withdrawals.channelId,
    additionsEnabled: input.additions.enabled,
    withdrawalsEnabled: input.withdrawals.enabled,
    includeReason: input.includeReason,
    updatedBy: actor.username.slice(0, 100),
    updatedAt: now,
  };
  const row = await prisma.$transaction(async (tx) => {
    const saved = await tx.financialNotificationSettings.upsert({ where: { id: ID }, create: { id: ID, ...data }, update: data });
    await writeAudit(tx, {
      category: 'SYSTEM',
      action: 'finance_notification.settings_set',
      actorDiscordId: actor.discordId,
      actorName: actor.username,
      targetType: 'finance_notification_settings',
      targetId: ID,
      details: {
        additionsEnabled: input.additions.enabled,
        withdrawalsEnabled: input.withdrawals.enabled,
        includeReason: input.includeReason,
        additionsConfigured: input.additions.channelId !== null,
        withdrawalsConfigured: input.withdrawals.channelId !== null,
      },
      ip: actor.ip ?? null,
    });
    return saved;
  });
  return { ok: true, settings: toSettingsDto(row) };
}
