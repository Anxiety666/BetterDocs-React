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
