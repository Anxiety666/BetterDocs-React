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
  /** Fin d'une exclusion temporaire (ISO), absente si aucune. */
  communication_disabled_until?: string | null;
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
  /** Affiché séparément dans la liste des membres. */
  hoist?: boolean;
  /** Icône Unicode du rôle (si le serveur le permet). */
  unicodeEmoji?: string | null;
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
  allowed_mentions: { parse: 'everyone'[]; roles: string[]; users?: string[]; replied_user?: boolean };
  /** Rangées de boutons (opérations du clan). */
  components?: unknown[];
  /** Réponse à un message précis (DISCORD CONTROL CENTER). */
  message_reference?: { message_id: string; fail_if_not_exists: false };
  /** Sondage Discord natif (phase 13.7.4) : 2 à 10 réponses, durée 1 à 768 heures. */
  poll?: DiscordPollBody;
}

export interface DiscordPollBody {
  question: { text: string };
  answers: { poll_media: { text: string; emoji?: { name: string } } }[];
  /** Heures (1 à 768). */
  duration: number;
  allow_multiselect: boolean;
  layout_type: 1;
}

/** Type d'un salon du serveur tel que défini par Discord (0 texte, 4 catégorie, 5 annonces, 15 forum, 10/11/12 fils). */
export type DiscordChannelKind = 0 | 4 | 5 | 15 | 10 | 11 | 12;

/** Salon, catégorie, forum ou fil du serveur (module DISCORD CONTROL CENTER). Aucun salon vocal ni message privé. */
export interface DiscordGuildChannel {
  id: string;
  name: string;
  type: DiscordChannelKind;
  position: number;
  parentId: string | null;
  topic: string | null;
  nsfw: boolean;
  slowmode: number;
  lastMessageId: string | null;
  overwrites: DiscordChannelOverwrite[];
  /** Fils seulement. */
  archived?: boolean;
  locked?: boolean;
}

export interface DiscordMessageAuthor {
  id: string;
  username: string;
  displayName: string;
  /** Hachage d'avatar (jamais une URL) ; l'URL est construite par `avatarUrl`. */
  avatar: string | null;
  bot: boolean;
}

export interface DiscordAttachmentData {
  id: string;
  filename: string;
  /** https://cdn.discordapp.com ou media.discordapp.net uniquement. */
  url: string | null;
  contentType: string | null;
  size: number;
  width: number | null;
  height: number | null;
}

export interface DiscordEmbedData {
  title: string | null;
  description: string | null;
  url: string | null;
  color: number | null;
  authorName: string | null;
  footerText: string | null;
  imageUrl: string | null;
  thumbnailUrl: string | null;
  fields: { name: string; value: string; inline: boolean }[];
}

export interface DiscordReactionData {
  name: string;
  /** Identifiant d'un émoji personnalisé ; null pour un émoji standard. */
  emojiId: string | null;
  animated: boolean;
  count: number;
}

/** Message lu sur Discord, réduit à ce qui s'affiche (aucune donnée n'est conservée par le site). */
export interface DiscordMessageData {
  id: string;
  channelId: string;
  type: number;
  content: string;
  timestamp: string;
  editedTimestamp: string | null;
  pinned: boolean;
  author: DiscordMessageAuthor;
  attachments: DiscordAttachmentData[];
  embeds: DiscordEmbedData[];
  reactions: DiscordReactionData[];
  /** Identifiant du message cité (réponse). */
  replyToId: string | null;
  /** Message cité, résumé (jamais récursif). */
  replyTo: { id: string; authorName: string; content: string } | null;
  mentionsEveryone: boolean;
  hasThread: boolean;
  /** Sondage joint au message (résumé affichable). */
  poll: DiscordPollData | null;
}

export interface DiscordPollData {
  question: string;
  answers: { text: string; count: number | null }[];
  multiselect: boolean;
  expiresAt: string | null;
  finalized: boolean;
}

/** Salon de STRUCTURE du serveur (SERVER MANAGER, phase 13.7.5) : texte, vocal, catégorie, annonces, scène, forum. Aucun contenu de message. */
export interface DiscordManagedChannel {
  id: string;
  name: string;
  /** 0 texte, 2 vocal, 4 catégorie, 5 annonces, 13 scène, 15 forum. */
  type: 0 | 2 | 4 | 5 | 13 | 15;
  position: number;
  parentId: string | null;
  topic: string | null;
  nsfw: boolean;
  slowmode: number;
  /** Vocal : limite de participants (0 = illimité). */
  userLimit: number;
  bitrate: number;
  overwrites: DiscordChannelOverwrite[];
}

/** Corps de création/modification d'un rôle (champs autorisés seulement ; jamais d'icône binaire ici). */
export interface DiscordRoleWrite {
  name?: string;
  /** Masque de permissions en décimal (chaîne). */
  permissions?: string;
  color?: number;
  hoist?: boolean;
  mentionable?: boolean;
  /** Émoji Unicode de l'icône du rôle (le serveur doit avoir le niveau de boost requis). */
  unicode_emoji?: string | null;
}

/** Corps de création/modification d'un salon de structure. */
export interface DiscordChannelWrite {
  name?: string;
  type?: 0 | 2 | 4 | 5 | 13 | 15;
  topic?: string | null;
  parent_id?: string | null;
  nsfw?: boolean;
  rate_limit_per_user?: number;
  user_limit?: number;
  bitrate?: number;
  position?: number;
  permission_overwrites?: { id: string; type: 0 | 1; allow: string; deny: string }[];
}
