/**
 * Lien d'invitation du bot. Deux autorisations, AUCUNE permission de serveur :
 *  - `bot` : présence du bot sur le serveur (lecture des rôles) ;
 *  - `applications.commands` : enregistrement des commandes sur ce serveur (sans elle, Discord répond « Missing Access »).
 * `permissions=0` : jamais « Administrateur » ni aucun autre droit.
 */
export const BOT_INVITE_SCOPES = ['bot', 'applications.commands'] as const;

export function botInviteUrl(clientId: string, guildId?: string): string {
  const base = `https://discord.com/oauth2/authorize?client_id=${clientId}&scope=${BOT_INVITE_SCOPES.join('%20')}&permissions=0`;
  return guildId ? `${base}&guild_id=${guildId}&disable_guild_select=true` : base;
}
