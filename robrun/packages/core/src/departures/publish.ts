import { checkPublishTarget, loadChannelContext } from '../announcements/discord-sync';
import type { DiscordClient } from '../discord/client';

export const DEPARTURE_PUBLISH_REFUSALS = {
  channel_not_found: 'Le salon Discord des départs est introuvable (supprimé ou inaccessible au bot).',
  missing_permissions: 'Le bot ne peut pas publier dans ce salon (il lui faut : voir le salon, envoyer des messages, intégrer des liens).',
  channel_not_private: 'Ce salon n’est pas autorisé pour la publication.',
  mention_not_allowed: 'Ce rôle ne peut pas être notifié : il doit être « mentionnable » et ne pas être un rôle de bot ni @everyone.',
  unavailable: 'Discord est injoignable pour le moment : réessayez dans un instant.',
} as const;
export type DeparturePublishRefusal = keyof typeof DEPARTURE_PUBLISH_REFUSALS;

/** Le bot peut-il publier dans ce salon (et notifier ce rôle) ? Contrôle fait à la planification ET refait à chaque envoi. */
export async function checkDeparturePublish(
  discord: DiscordClient,
  guildId: string,
  channelId: string,
  mentionRoleId: string | null,
): Promise<{ ok: true } | { ok: false; code: DeparturePublishRefusal; message: string }> {
  let ctx;
  try {
    ctx = await loadChannelContext(discord, guildId);
  } catch {
    return { ok: false, code: 'unavailable', message: DEPARTURE_PUBLISH_REFUSALS.unavailable };
  }
  const check = checkPublishTarget(ctx, channelId, { targetRoleIds: [], mentionRoleId });
  return check.ok ? { ok: true } : { ok: false, code: check.code, message: DEPARTURE_PUBLISH_REFUSALS[check.code] };
}
