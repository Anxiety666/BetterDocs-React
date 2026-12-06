import type { PrismaClient, User } from '@robrun/db';
import { resolveAccess, policyFor, type AccessSettings } from '../access/resolve';
import type { DiscordClient } from '../discord/client';
import type { Logger } from '../logger';
import { hasAllPermissions, type PermissionKey } from '../permissions';
import { rateLimit } from '../rate-limit';
import { refreshMemberFromDiscord } from '../sync/members';
import { getCommandSpec, type CommandName, type CommandSpec } from './catalog';
import { getCommandSetting, type CommandSettingView } from './settings';

/** Environnement d'exécution d'une commande : mêmes dépendances que le site (base partagée, client Discord, configuration). */
export interface CommandEnv {
  prisma: PrismaClient;
  discord: DiscordClient;
  guildId: string;
  /** Administrateur principal (hors hiérarchie, comme sur le site). Vide = aucun. */
  /** Administrateurs principaux (configuration serveur) : toutes les permissions, à condition d'être membres du serveur. */
  ownerDiscordIds: readonly string[];
  access: AccessSettings;
  /** URL publique du site (null si non configurée). */
  siteUrl: string | null;
  logger?: Logger | undefined;
  now: () => Date;
}

export interface CommandActor {
  user: User;
  discordId: string;
  username: string;
  roleIds: string[];
  permissions: Set<PermissionKey>;
  isOwner: boolean;
}

export type DenialCode = 'disabled' | 'not_member' | 'forbidden' | 'unverifiable' | 'rate_limited';

export type Authorization =
  { ok: true; actor: CommandActor; setting: CommandSettingView; spec: CommandSpec } | { ok: false; code: DenialCode; message: string };

export const DENIAL_MESSAGES: Record<DenialCode, string> = {
  disabled: 'Cette commande est désactivée par les administrateurs du clan.',
  not_member: 'Vous n’êtes pas (ou plus) membre du serveur : cette commande vous est refusée.',
  forbidden: 'Vous n’avez pas les droits nécessaires pour utiliser cette commande.',
  unverifiable: 'Vos rôles Discord ne peuvent pas être vérifiés pour le moment. Réessayez dans quelques instants.',
  rate_limited: 'Vous utilisez les commandes trop souvent. Patientez un instant avant de réessayer.',
};

const READ_LIMIT = 30;
const WRITE_LIMIT = 15;

/**
 * Autorisation d'UNE utilisation d'une commande, refaite à CHAQUE appel (jamais mise en cache entre deux utilisations) :
 *  1. commande activée ? 2. débit par utilisateur ? 3. rôles Discord vérifiés avec la fraîcheur du site (sensible ≤ 10 s ; en
 *  direct pour une écriture) 4. permissions du site recalculées depuis les rôles ACTUELS (même `resolveAccess` que les pages).
 * Règle d'or : au moindre doute (Discord injoignable), aucun privilège.
 */
export async function authorizeCommand(
  env: CommandEnv,
  name: CommandName,
  discordId: string,
  opts: { fresh?: boolean; countRate?: boolean } = {},
): Promise<Authorization> {
  const spec = getCommandSpec(name)!;
  const setting = await getCommandSetting(env.prisma, name);
  if (!setting.enabled) return deny('disabled');

  if (opts.countRate !== false) {
    const limit = spec.writes ? WRITE_LIMIT : READ_LIMIT;
    const rate = await rateLimit(env, `discord-cmd:${spec.writes ? 'w' : 'r'}:${discordId}`, limit, 60_000);
    if (!rate.allowed)
      return { ok: false, code: 'rate_limited', message: `${DENIAL_MESSAGES.rate_limited} (réessayez dans ${rate.retryAfterSeconds} s)` };
  }

  // Membre jamais vu par la synchronisation : on le lit en direct (cela le crée) avant de calculer ses droits.
  let known = await env.prisma.user.findUnique({ where: { discordId }, select: { id: true } });
  if (!known) {
    const outcome = await refreshMemberFromDiscord(env.prisma, env.discord, env.guildId, discordId, undefined, env.now);
    if (outcome.status === 'left') return deny('not_member');
    if (outcome.status === 'unavailable') return deny('unverifiable');
    known = { id: outcome.user.id };
  }

  const access = await resolveAccess(
    {
      prisma: env.prisma,
      discord: env.discord,
      guildId: env.guildId,
      ownerDiscordIds: env.ownerDiscordIds,
      logger: env.logger,
      now: env.now,
    },
    known.id,
    policyFor([...spec.required, ...spec.considered], env.access, { fresh: opts.fresh ?? spec.writes }),
  );
  if (access.status === 'not_in_guild') return deny('not_member');
  if (access.status === 'unverifiable') return deny('unverifiable');
  if (!hasAllPermissions(access.permissions, spec.required)) return deny('forbidden');

  return {
    ok: true,
    setting,
    spec,
    actor: {
      user: access.user,
      discordId,
      username: access.user.username,
      roleIds: access.roleIds,
      permissions: access.permissions,
      isOwner: access.isOwner,
    },
  };
}

function deny(code: DenialCode): Authorization {
  return { ok: false, code, message: DENIAL_MESSAGES[code] };
}
