import type { PrismaClient } from '@robrun/db';
import { writeAudit } from '../audit';
import type { PermissionKey } from '../permissions';
import { COMMAND_SETTINGS_DEFAULTS, validateCommandSettings, type CommandSettingsValues } from './settings-info';

type SettingsDb = Pick<PrismaClient, 'commandSettings'>;

export async function getOperationSettings(
  prisma: SettingsDb,
): Promise<CommandSettingsValues & { updatedAt: Date | null; updatedBy: string | null }> {
  const s = await prisma.commandSettings.findUnique({ where: { id: 'command' } });
  return {
    defaultCapacity: s ? s.defaultCapacity : COMMAND_SETTINGS_DEFAULTS.defaultCapacity,
    maxOpenSignups: s?.maxOpenSignups ?? COMMAND_SETTINGS_DEFAULTS.maxOpenSignups,
    recurrenceMaxCount: s?.recurrenceMaxCount ?? COMMAND_SETTINGS_DEFAULTS.recurrenceMaxCount,
    squadMaxMembers: s?.squadMaxMembers ?? COMMAND_SETTINGS_DEFAULTS.squadMaxMembers,
    defaultReminderOffsets: s?.defaultReminderOffsets ?? [],
    updatedAt: s?.updatedAt ?? null,
    updatedBy: s?.updatedBy ?? null,
  };
}

export type SaveOperationSettingsResult =
  { ok: true; settings: CommandSettingsValues } | { ok: false; code: 'forbidden' | 'invalid'; message?: string; field?: string };

/** Enregistre les réglages (droit `events.manage`). L'audit ne contient que les NOMS des champs modifiés, jamais de contenu. */
export async function saveOperationSettings(
  prisma: PrismaClient,
  actor: { discordId: string; username: string; ip?: string | null },
  perms: ReadonlySet<PermissionKey>,
  input: Partial<Record<keyof CommandSettingsValues, unknown>>,
): Promise<SaveOperationSettingsResult> {
  if (!perms.has('events.manage')) return { ok: false, code: 'forbidden' };
  const v = validateCommandSettings(input);
  if (!v.ok) return { ok: false, code: 'invalid', message: v.message, field: v.field };
  await prisma.$transaction(async (tx) => {
    const before = await getOperationSettings(tx);
    await tx.commandSettings.upsert({
      where: { id: 'command' },
      create: { id: 'command', ...v.values },
      // L'auteur n'est PAS stocké ici (donnée personnelle hors chaîne d'effacement) : le journal d'audit le garde.
      update: { ...v.values },
    });
    const changed = (Object.keys(v.values) as (keyof CommandSettingsValues)[]).filter(
      (k) => JSON.stringify(v.values[k]) !== JSON.stringify(before[k]),
    );
    await writeAudit(tx, {
      category: 'SYSTEM',
      action: 'command.settings_updated',
      actorDiscordId: actor.discordId,
      actorName: actor.username,
      targetType: 'command_settings',
      targetId: 'command',
      details: { fields: changed },
      ip: actor.ip ?? null,
    });
  });
  return { ok: true, settings: v.values };
}
