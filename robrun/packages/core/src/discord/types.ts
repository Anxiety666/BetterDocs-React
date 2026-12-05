/** Sous-ensemble des objets de l'API Discord réellement utilisés (champs validés à l'exécution). */
export interface DiscordUser {
  id: string;
  username: string;
  global_name?: string | null;
  avatar?: string | null;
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
