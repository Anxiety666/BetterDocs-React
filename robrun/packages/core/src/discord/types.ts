/** Sous-ensemble des objets de l'API Discord réellement utilisés (champs validés à l'exécution). */
export interface DiscordUser {
  id: string;
  username: string;
  global_name?: string | null;
  avatar?: string | null;
  bot?: boolean;
}

export interface DiscordMember {
  user?: DiscordUser;
  roles: string[];
  nick?: string | null;
  joined_at?: string;
}

export interface DiscordRoleData {
  id: string;
  name: string;
  color: number;
  position: number;
  managed: boolean;
  /** Masque de bits des permissions (décimal en chaîne, comme l'API Discord). */
  permissions?: string;
  mentionable?: boolean;
  /** Rôle propre à un bot (`tags.bot_id`). Les autres rôles « gérés » (Booster, abonnements…) sont portés par de vrais membres. */
  botRole?: boolean;
}

export interface OAuthTokenResponse {
  access_token: string;
  token_type: string;
  expires_in: number;
  scope: string;
}

export interface DiscordApplicationInfo {
  id: string;
  name: string;
  /** Drapeaux de l'application (GATEWAY_GUILD_MEMBERS = 1 << 14, …_LIMITED = 1 << 15, GATEWAY_PRESENCE = 1 << 12, GATEWAY_MESSAGE_CONTENT = 1 << 18). */
  flags: number;
  botPublic: boolean | null;
  botRequireCodeGrant: boolean | null;
  /** `null` si Discord ne les expose pas pour cette application. */
  redirectUris: string[] | null;
}

export interface DiscordChannelOverwrite {
  id: string;
  type: 'role' | 'member';
  allow: string;
  deny: string;
}

/** Salon textuel (0) ou d'annonces (5) du serveur. */
export interface DiscordChannelData {
  id: string;
  name: string;
  type: 0 | 5;
  position: number;
  parentId: string | null;
  overwrites: DiscordChannelOverwrite[];
}

/** Corps d'un message envoyé par le bot : jamais de mention hors `allowed_mentions`. */
export interface DiscordMessageBody {
  content?: string;
  embeds: unknown[];
  allowed_mentions: { parse: []; roles: string[]; users?: string[] };
  /** Rangées de boutons (opérations du clan). */
  components?: unknown[];
}
