import { z } from 'zod';
import { writeAudit } from '../audit';
import { failure, type CenterActor, type CenterDeps, type CenterFailure } from '../discord-center/context';
import { isSnowflake } from '../discord/snowflake';
import { STATS_RETENTION } from './stats';

/**
 * Réglages du SERVER MANAGER. Réservés aux administrateurs principaux : l'interrupteur d'écriture et les listes de protection sont les
 * garde-fous de tout le reste (un simple détenteur de `discord.settings.manage` ne peut ni les lever ni les abaisser).
 */
export const managerSettingsSchema = z
  .object({
    writeEnabled: z.boolean(),
    protectedRoleIds: z.array(z.string()).max(100),
    protectedChannelIds: z.array(z.string()).max(100),
    statsRetentionDays: z.number().int().min(STATS_RETENTION.min).max(STATS_RETENTION.max),
  })
  .strict();
export type ManagerSettingsInput = z.infer<typeof managerSettingsSchema>;

export async function saveManagerSettings(
  deps: CenterDeps,
  actor: CenterActor,
  isOwner: boolean,
  input: ManagerSettingsInput,
): Promise<{ ok: true } | CenterFailure> {
  if (!isOwner) return failure(403, 'reserve_proprietaire', 'Seul un administrateur principal peut modifier ces réglages.');
  for (const id of [...input.protectedRoleIds, ...input.protectedChannelIds])
    if (!isSnowflake(id)) return failure(422, 'identifiant_invalide', 'Un identifiant de la liste de protection est invalide.');
  const [roles, channels] = await Promise.all([deps.discord.getGuildRoles(deps.guildId), deps.discord.listManagedChannels(deps.guildId)]);
  if (input.protectedRoleIds.some((id) => !roles.some((r) => r.id === id)))
    return failure(422, 'role_inconnu', 'Un rôle protégé n’existe pas.');
  if (input.protectedChannelIds.some((id) => !channels.some((c) => c.id === id)))
    return failure(422, 'salon_inconnu', 'Un salon protégé n’existe pas.');
  const before = await deps.prisma.managerSettings.findUnique({ where: { id: 'manager' } });
  // Retirer une protection est volontairement possible, mais tracé avec le nom des champs (jamais les identifiants).
  await deps.prisma.$transaction(async (tx) => {
    const data = { ...input, updatedBy: actor.userId };
    await tx.managerSettings.upsert({ where: { id: 'manager' }, update: data, create: { id: 'manager', ...data } });
    await writeAudit(tx, {
      category: 'SYSTEM',
      action: 'server_manager.settings.save',
      actorDiscordId: actor.discordId,
      actorName: actor.username,
      ip: actor.ip ?? null,
      targetType: 'manager_settings',
      details: { writeEnabled: input.writeEnabled, was: before?.writeEnabled ?? false },
    });
  });
  return { ok: true };
}
