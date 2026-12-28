import { rebrandMessageBody, type Brand } from '../brand';
import { discordNonce, fitMessageBody } from './message-limits';
import { isSnowflake } from './snowflake';
import { parseDiscordMessage, parseGuildChannel, parseManagedChannel } from './message-data';
import type {
  DiscordApplicationInfo,
  DiscordChannelData,
  DiscordChannelWrite,
  DiscordGuildChannel,
  DiscordManagedChannel,
  DiscordRoleWrite,
  DiscordMember,
  DiscordMessageBody,
  DiscordMessageData,
  DiscordRoleData,
  DiscordUser,
  OAuthTokenResponse,
} from './types';

/** Erreur « métier » renvoyée par Discord (4xx hors limites de débit) : la requête a été comprise et refusée. */
export class DiscordApiError extends Error {
  constructor(
    public readonly status: number,
    public readonly discordCode: number | undefined,
    message: string,
    /** Appel concerné (« POST /channels/123/messages ») : méthode et chemin, sans paramètre ni secret. */
    public readonly route?: string,
    /** Détail structuré d'un 400 / 50035 (« champ : raison »), jamais de contenu de message. */
    public readonly details: readonly string[] = [],
  ) {
    super(message);
    this.name = 'DiscordApiError';
  }
}

/**
 * Discord est injoignable ou inexploitable (réseau, délai dépassé, 5xx, limite de débit trop longue, réponse invalide).
 * Les appelants doivent TRAITER CETTE ERREUR COMME « NON VÉRIFIÉ » et ne jamais accorder de privilège.
 */
export type DiscordUnavailableReason = 'network' | 'rate_limit' | 'server_error' | 'invalid_response' | 'unknown';

export class DiscordUnavailableError extends Error {
  constructor(
    message: string,
    public override readonly cause?: unknown,
    /** Cause précise (13.7.6) : jamais un « injoignable » générique. `status` = statut HTTP reçu, s'il y en a un. */
    public readonly reason: DiscordUnavailableReason = 'unknown',
    public readonly status?: number,
    public readonly route?: string,
  ) {
    super(message);
    this.name = 'DiscordUnavailableError';
  }
}

export interface DiscordClientOptions {
  apiBase: string;
  botToken?: string;
  fetch?: typeof fetch;
  sleep?: (ms: number) => Promise<void>;
  now?: () => number;
  userAgent?: string;
  /** Nombre de nouvelles tentatives sur 429 / 5xx. */
  maxRetries?: number;
  /** Attente maximale tolérée (ms) pour une limite de débit. Au-delà : DiscordUnavailableError. */
  maxWaitMs?: number;
  timeoutMs?: number;
  /** Requêtes en attente maximum par seau : au-delà, refus immédiat (évite une file qui croît sans limite). */
  maxQueuePerBucket?: number;
  /** Marque courante (phase 13.1) : appliquée aux textes des messages publiés. Absente = noms d'origine. */
  getBrand?: () => Brand;
}

/** Émoji de réaction : caractère Unicode (`id` nul) ou émoji personnalisé du serveur. */
export interface ReactionEmoji {
  name: string;
  id: string | null;
}

export interface AuditLogEntry {
  id: string;
  actionType: number;
  userId: string | null;
  targetId: string | null;
  reason: string | null;
}

interface RequestSpec {
  method: 'GET' | 'POST' | 'PUT' | 'PATCH' | 'DELETE';
  path: string;
  /** Clé de seau de débit (route normalisée + ressource principale). */
  bucketKey: string;
  auth?: { type: 'Bot' | 'Bearer'; token: string };
  form?: Record<string, string>;
  /** Corps JSON. */
  json?: unknown;
  /** Corps multipart (pièces jointes) : l'en-tête de contenu et la frontière sont posés par `fetch`. */
  multipart?: FormData;
  /** 404 attendu pour ces codes Discord => `null` plutôt qu'une erreur. */
  notFoundCodes?: number[];
  /** Motif inscrit au journal d'audit de Discord (en-tête `X-Audit-Log-Reason`, 512 caractères au plus). */
  reason?: string;
}

const UNKNOWN_MEMBER = 10007;
const UNKNOWN_GUILD = 10004;
const UNKNOWN_USER = 10013;
const UNKNOWN_CHANNEL = 10003;
const UNKNOWN_MESSAGE = 10008;

/**
 * Client REST Discord minimal avec respect des limites de débit :
 *  - sérialisation des requêtes par seau (route + ressource principale) ;
 *  - lecture de X-RateLimit-Remaining / Reset-After et attente avant la requête suivante ;
 *  - 429 : attente de Retry-After puis nouvelle tentative (bornée), pause globale si limite globale ;
 *  - 5xx / réseau / délai : nouvelles tentatives bornées avec recul, puis DiscordUnavailableError ;
 *  - 401/403 : jamais de nouvelle tentative (évite de gonfler le compteur de requêtes invalides de Discord).
 */
export class DiscordClient {
  private readonly fetchFn: typeof fetch;
  private readonly sleep: (ms: number) => Promise<void>;
  private readonly now: () => number;
  private readonly getBrand: (() => Brand) | undefined;
  private readonly opts: Required<
    Pick<DiscordClientOptions, 'apiBase' | 'userAgent' | 'maxRetries' | 'maxWaitMs' | 'timeoutMs' | 'maxQueuePerBucket'>
  > & { botToken?: string };
  private readonly queues = new Map<string, Promise<unknown>>();
  private readonly queueDepth = new Map<string, number>();
  private readonly bucketReadyAt = new Map<string, number>();
  private globalReadyAt = 0;

  constructor(options: DiscordClientOptions) {
    this.fetchFn = options.fetch ?? fetch;
    this.sleep = options.sleep ?? ((ms) => new Promise((r) => setTimeout(r, ms)));
    this.now = options.now ?? Date.now;
    this.getBrand = options.getBrand;
    this.opts = {
      apiBase: options.apiBase.replace(/\/$/, ''),
      botToken: options.botToken,
      userAgent: options.userAgent ?? 'RobRunPlatform (private, 0.1.0)',
      maxRetries: options.maxRetries ?? 2,
      maxWaitMs: options.maxWaitMs ?? 5_000,
      timeoutMs: options.timeoutMs ?? 8_000,
      maxQueuePerBucket: options.maxQueuePerBucket ?? 50,
    };
  }

  // ---------------------------------------------------------------- OAuth2 (Authorization Code)

  async exchangeCode(p: { clientId: string; clientSecret: string; code: string; redirectUri: string }): Promise<OAuthTokenResponse> {
    const data = await this.request<Record<string, unknown>>({
      method: 'POST',
      path: '/oauth2/token',
      bucketKey: 'oauth:token',
      form: {
        grant_type: 'authorization_code',
        code: p.code,
        redirect_uri: p.redirectUri,
        client_id: p.clientId,
        client_secret: p.clientSecret,
      },
    });
    if (!data || typeof data.access_token !== 'string') throw new DiscordUnavailableError('Réponse OAuth2 invalide');
    return data as unknown as OAuthTokenResponse;
  }

  /** Révocation au mieux : les jetons OAuth2 des utilisateurs ne sont jamais conservés après la connexion. */
  async revokeToken(p: { clientId: string; clientSecret: string; token: string }): Promise<void> {
    await this.request({
      method: 'POST',
      path: '/oauth2/token/revoke',
      bucketKey: 'oauth:revoke',
      form: { token: p.token, token_type_hint: 'access_token', client_id: p.clientId, client_secret: p.clientSecret },
    });
  }

  /** Scope `identify`. */
  async getCurrentUser(accessToken: string): Promise<DiscordUser> {
    const user = await this.request<DiscordUser>({
      method: 'GET',
      path: '/users/@me',
      bucketKey: 'users:@me',
      auth: { type: 'Bearer', token: accessToken },
    });
    if (!user || !isSnowflake(user.id) || typeof user.username !== 'string')
      throw new DiscordUnavailableError('Réponse /users/@me invalide');
    return user;
  }

  /** Scope `guilds.members.read`. `null` si l'utilisateur n'est pas membre du serveur. */
  async getCurrentUserGuildMember(accessToken: string, guildId: string): Promise<DiscordMember | null> {
    this.assertSnowflake(guildId);
    const member = await this.request<DiscordMember | null>({
      method: 'GET',
      path: `/users/@me/guilds/${guildId}/member`,
      bucketKey: `users:@me:guild:${guildId}`,
      auth: { type: 'Bearer', token: accessToken },
      notFoundCodes: [UNKNOWN_MEMBER, UNKNOWN_GUILD, UNKNOWN_USER],
    });
    return member === null ? null : this.validateMember(member);
  }

  // ---------------------------------------------------------------- API avec jeton du bot (lecture seule)

  /** `null` si le membre n'est (plus) sur le serveur. */
  async getGuildMember(guildId: string, userId: string): Promise<DiscordMember | null> {
    this.assertSnowflake(guildId);
    this.assertSnowflake(userId);
    const member = await this.request<DiscordMember | null>({
      method: 'GET',
      path: `/guilds/${guildId}/members/${userId}`,
      bucketKey: `guilds:${guildId}:members:get`,
      auth: this.botAuth(),
      notFoundCodes: [UNKNOWN_MEMBER, UNKNOWN_USER],
    });
    return member === null ? null : this.validateMember(member);
  }

  /** Page de membres (limite 1000, curseur `after`). Nécessite l'intent privilégié « Server Members ». */
  async listGuildMembers(guildId: string, after = '0', limit = 1000): Promise<DiscordMember[]> {
    this.assertSnowflake(guildId);
    const data = await this.request<DiscordMember[]>({
      method: 'GET',
      path: `/guilds/${guildId}/members?limit=${Math.min(Math.max(limit, 1), 1000)}&after=${encodeURIComponent(after)}`,
      bucketKey: `guilds:${guildId}:members:list`,
      auth: this.botAuth(),
    });
    if (!Array.isArray(data)) throw new DiscordUnavailableError('Liste de membres invalide');
    return data.map((m) => this.validateMember(m));
  }

  async getGuildRoles(guildId: string): Promise<DiscordRoleData[]> {
    this.assertSnowflake(guildId);
    const data = await this.request<((Partial<DiscordRoleData> & { tags?: { bot_id?: unknown }; unicode_emoji?: unknown }) | null)[]>({
      method: 'GET',
      path: `/guilds/${guildId}/roles`,
      bucketKey: `guilds:${guildId}:roles`,
      auth: this.botAuth(),
    });
    if (!Array.isArray(data)) throw new DiscordUnavailableError('Liste de rôles invalide');
    return data.map((r) => {
      if (typeof r?.id !== 'string' || !isSnowflake(r.id) || typeof r.name !== 'string') throw new DiscordUnavailableError('Rôle invalide');
      return {
        id: r.id,
        name: r.name,
        color: Number(r.color) || 0,
        position: Number(r.position) || 0,
        managed: Boolean(r.managed),
        permissions: typeof r.permissions === 'string' && /^\d{1,20}$/.test(r.permissions) ? r.permissions : '0',
        mentionable: Boolean(r.mentionable),
        hoist: Boolean(r.hoist),
        unicodeEmoji: typeof r.unicode_emoji === 'string' ? r.unicode_emoji.slice(0, 16) : null,
        botRole: typeof r.tags?.bot_id === 'string',
      };
    });
  }

  // ---------------------------------------------------------------- salons et messages (annonces, phase 6)

  /** Éléments écartés (forme inattendue) lors de la dernière lecture de la liste des salons : diagnostic seulement. */
  lastChannelListSkipped = 0;

  /** Salons textuels (texte et annonces) avec leurs surcharges de permissions. Les autres types (vocal, forum, catégorie…) sont ignorés. */
  async listGuildTextChannels(guildId: string): Promise<DiscordChannelData[]> {
    this.assertSnowflake(guildId);
    const data = await this.request<unknown[]>({
      method: 'GET',
      path: `/guilds/${guildId}/channels`,
      bucketKey: `guilds:${guildId}:channels`,
      auth: this.botAuth(),
    });
    if (!Array.isArray(data)) throw new DiscordUnavailableError('Liste de salons invalide');
    // 13.7.6 : une entrée inattendue (type récent, surcharge étrangère, nom absent) ne fait PLUS échouer toute la liste :
    // elle est écartée et comptée. Seule une réponse qui n'est pas un tableau reste une panne.
    this.lastChannelListSkipped = 0;
    const out: DiscordChannelData[] = [];
    for (const raw of data) {
      const c = raw as Record<string, unknown> | null;
      if (!c || typeof c !== 'object' || (c.type !== 0 && c.type !== 5)) continue;
      if (typeof c.id !== 'string' || !isSnowflake(c.id) || typeof c.name !== 'string') {
        this.lastChannelListSkipped++;
        continue;
      }
      const rawOverwrites = Array.isArray(c.permission_overwrites) ? c.permission_overwrites : [];
      const bits = (v: unknown) => (typeof v === 'string' && /^\d{1,20}$/.test(v) ? v : '0');
      const overwrites: DiscordChannelData['overwrites'] = [];
      let sound = true;
      for (const o of rawOverwrites) {
        const w = o as Record<string, unknown> | null;
        if (!w || typeof w.id !== 'string' || !isSnowflake(w.id) || (w.type !== 0 && w.type !== 1)) {
          sound = false;
          break;
        }
        overwrites.push({ id: w.id, type: w.type === 0 ? 'role' : 'member', allow: bits(w.allow), deny: bits(w.deny) });
      }
      // Sécurité : une surcharge illisible pourrait être un REFUS ; le salon est donc écarté (jamais présumé public), pas la liste entière.
      if (!sound) {
        this.lastChannelListSkipped++;
        continue;
      }
      out.push({
        id: c.id,
        name: c.name,
        type: c.type,
        position: Number(c.position) || 0,
        parentId: typeof c.parent_id === 'string' ? c.parent_id : null,
        overwrites,
      });
    }
    return out;
  }

  private brandBody(body: DiscordMessageBody): DiscordMessageBody {
    return this.getBrand ? rebrandMessageBody(body, this.getBrand()) : body;
  }

  /**
   * Publie un message. `nonce` + `enforce_nonce` : Discord refuse un doublon récent portant le même nonce (relance après
   * coupure). Les mentions sont toujours bornées par `allowed_mentions` fourni par l'appelant.
   */
  async createMessage(channelId: string, body: DiscordMessageBody, nonce: string): Promise<{ id: string }> {
    this.assertSnowflake(channelId);
    const data = await this.request<{ id?: unknown }>({
      method: 'POST',
      path: `/channels/${channelId}/messages`,
      bucketKey: `channels:${channelId}:messages`,
      auth: this.botAuth(),
      // Nonce réduit à 25 caractères (limite de Discord) de façon déterministe ; message borné aux limites de l'API.
      json: { ...fitMessageBody(this.brandBody(body)), nonce: discordNonce(nonce), enforce_nonce: true },
    });
    if (typeof data?.id !== 'string' || !isSnowflake(data.id)) throw new DiscordUnavailableError('Réponse message invalide');
    return { id: data.id };
  }

  /**
   * Ouvre (ou retrouve) le salon de message privé avec un membre. Un refus 403 / 50007 signifie que ses messages privés sont fermés :
   * l'appelant ne doit pas insister.
   */
  async createDmChannel(userId: string): Promise<{ id: string }> {
    this.assertSnowflake(userId);
    const data = await this.request<{ id?: unknown }>({
      method: 'POST',
      path: '/users/@me/channels',
      bucketKey: 'users:@me:channels',
      auth: this.botAuth(),
      json: { recipient_id: userId },
    });
    if (typeof data?.id !== 'string' || !isSnowflake(data.id)) throw new DiscordUnavailableError('Réponse salon privé invalide');
    return { id: data.id };
  }

  /**
   * Derniers messages d'un salon (au plus 50), réduits à ce qui sert à reconnaître un message déjà publié par le bot après une
   * coupure : auteur et texte de pied d'embed. Nécessite « Voir les anciens messages ».
   */
  async listRecentMessages(channelId: string, limit = 50): Promise<{ id: string; authorId: string; footers: string[] }[]> {
    this.assertSnowflake(channelId);
    const data = await this.request<unknown>({
      method: 'GET',
      path: `/channels/${channelId}/messages?limit=${Math.min(Math.max(limit, 1), 50)}`,
      bucketKey: `channels:${channelId}:messages:list`,
      auth: this.botAuth(),
    });
    if (!Array.isArray(data)) throw new DiscordUnavailableError('Liste de messages invalide');
    const out: { id: string; authorId: string; footers: string[] }[] = [];
    for (const raw of data as Record<string, unknown>[]) {
      const author = raw.author as { id?: unknown } | undefined;
      if (typeof raw.id !== 'string' || !isSnowflake(raw.id) || typeof author?.id !== 'string') continue;
      const embeds = Array.isArray(raw.embeds) ? (raw.embeds as { footer?: { text?: unknown } }[]) : [];
      out.push({
        id: raw.id,
        authorId: author.id,
        footers: embeds.map((e) => e.footer?.text).filter((t): t is string => typeof t === 'string'),
      });
    }
    return out;
  }

  /** `null` si le message (ou le salon) n'existe plus. */
  async editMessage(channelId: string, messageId: string, body: DiscordMessageBody): Promise<{ id: string } | null> {
    this.assertSnowflake(channelId);
    this.assertSnowflake(messageId);
    const data = await this.request<{ id?: unknown }>({
      method: 'PATCH',
      path: `/channels/${channelId}/messages/${messageId}`,
      bucketKey: `channels:${channelId}:messages:edit`,
      auth: this.botAuth(),
      json: this.brandBody(body),
      notFoundCodes: [UNKNOWN_MESSAGE, UNKNOWN_CHANNEL],
    });
    return data === null ? null : { id: messageId };
  }

  /** Suppression idempotente : un message déjà absent n'est pas une erreur. */
  async deleteMessage(channelId: string, messageId: string, reason?: string): Promise<void> {
    this.assertSnowflake(channelId);
    this.assertSnowflake(messageId);
    await this.request({
      method: 'DELETE',
      path: `/channels/${channelId}/messages/${messageId}`,
      bucketKey: `channels:${channelId}:messages:delete`,
      auth: this.botAuth(),
      notFoundCodes: [UNKNOWN_MESSAGE, UNKNOWN_CHANNEL],
      ...(reason ? { reason } : {}),
    });
  }

  // ---------------------------------------------------------------- phase 13.7.4 : réactions, épingles, modération (API officielle uniquement)

  /** Réaction du BOT (jamais au nom d'un membre). `emoji` : caractère Unicode ou `{ name, id }` d'un émoji du serveur. */
  async addReaction(channelId: string, messageId: string, emoji: ReactionEmoji): Promise<void> {
    await this.reactionRequest('PUT', channelId, messageId, emoji);
  }

  /** Retire la réaction DU BOT (une réaction de membre ne se retire pas par ce chemin). */
  async removeOwnReaction(channelId: string, messageId: string, emoji: ReactionEmoji): Promise<void> {
    await this.reactionRequest('DELETE', channelId, messageId, emoji);
  }

  private async reactionRequest(method: 'PUT' | 'DELETE', channelId: string, messageId: string, emoji: ReactionEmoji): Promise<void> {
    this.assertSnowflake(channelId);
    this.assertSnowflake(messageId);
    if (emoji.id) this.assertSnowflake(emoji.id);
    const token = emoji.id ? `${emoji.name.replace(/[^\w]/g, '')}:${emoji.id}` : emoji.name;
    if (!token || token.length > 80) throw new Error('Émoji invalide');
    await this.request({
      method,
      path: `/channels/${channelId}/messages/${messageId}/reactions/${encodeURIComponent(token)}/@me`,
      bucketKey: `channels:${channelId}:messages:reactions`,
      auth: this.botAuth(),
      notFoundCodes: [UNKNOWN_MESSAGE, UNKNOWN_CHANNEL],
    });
  }

  /** Messages épinglés (nouveaux points d'accès paginés ; nécessite « Voir le salon » et « Lire l'historique »). */
  async listPins(channelId: string): Promise<DiscordMessageData[]> {
    this.assertSnowflake(channelId);
    const data = await this.request<{ items?: { message?: unknown }[] }>({
      method: 'GET',
      path: `/channels/${channelId}/messages/pins?limit=50`,
      bucketKey: `channels:${channelId}:pins:read`,
      auth: this.botAuth(),
    });
    const items = Array.isArray(data?.items) ? data.items : [];
    return items
      .map((i) => parseDiscordMessage({ ...(i.message as object), pinned: true }))
      .filter((m): m is DiscordMessageData => m !== null);
  }

  async pinMessage(channelId: string, messageId: string, reason?: string): Promise<void> {
    await this.pinRequest('PUT', channelId, messageId, reason);
  }

  async unpinMessage(channelId: string, messageId: string, reason?: string): Promise<void> {
    await this.pinRequest('DELETE', channelId, messageId, reason);
  }

  private async pinRequest(method: 'PUT' | 'DELETE', channelId: string, messageId: string, reason?: string): Promise<void> {
    this.assertSnowflake(channelId);
    this.assertSnowflake(messageId);
    await this.request({
      method,
      path: `/channels/${channelId}/messages/pins/${messageId}`,
      bucketKey: `channels:${channelId}:pins:write`,
      auth: this.botAuth(),
      notFoundCodes: [UNKNOWN_MESSAGE, UNKNOWN_CHANNEL],
      ...(reason ? { reason } : {}),
    });
  }

  /** Exclusion temporaire (timeout) : `until` = fin ; `null` la lève. Discord plafonne à 28 jours. */
  async timeoutMember(guildId: string, userId: string, until: Date | null, reason: string): Promise<void> {
    this.assertSnowflake(guildId);
    this.assertSnowflake(userId);
    await this.request({
      method: 'PATCH',
      path: `/guilds/${guildId}/members/${userId}`,
      bucketKey: `guilds:${guildId}:members:moderate`,
      auth: this.botAuth(),
      json: { communication_disabled_until: until ? until.toISOString() : null },
      reason,
    });
  }

  async kickMember(guildId: string, userId: string, reason: string): Promise<void> {
    this.assertSnowflake(guildId);
    this.assertSnowflake(userId);
    await this.request({
      method: 'DELETE',
      path: `/guilds/${guildId}/members/${userId}`,
      bucketKey: `guilds:${guildId}:members:moderate`,
      auth: this.botAuth(),
      notFoundCodes: [UNKNOWN_MEMBER],
      reason,
    });
  }

  /** `deleteSeconds` : 0 à 604 800 (7 jours) de messages du membre à supprimer. */
  async banMember(guildId: string, userId: string, reason: string, deleteSeconds = 0): Promise<void> {
    this.assertSnowflake(guildId);
    this.assertSnowflake(userId);
    await this.request({
      method: 'PUT',
      path: `/guilds/${guildId}/bans/${userId}`,
      bucketKey: `guilds:${guildId}:bans`,
      auth: this.botAuth(),
      json: { delete_message_seconds: Math.min(Math.max(Math.trunc(deleteSeconds), 0), 604_800) },
      reason,
    });
  }

  async unbanMember(guildId: string, userId: string, reason: string): Promise<void> {
    this.assertSnowflake(guildId);
    this.assertSnowflake(userId);
    await this.request({
      method: 'DELETE',
      path: `/guilds/${guildId}/bans/${userId}`,
      bucketKey: `guilds:${guildId}:bans`,
      auth: this.botAuth(),
      notFoundCodes: [10026],
      reason,
    });
  }

  // ---------------------------------------------------------------- SERVER MANAGER (phase 13.7.5) : rôles, salons, membres

  /** Structure complète du serveur : catégories, texte, annonces, vocal, scène, forums (jamais de fils ni de message). */
  async listManagedChannels(guildId: string): Promise<DiscordManagedChannel[]> {
    this.assertSnowflake(guildId);
    const data = await this.request<unknown[]>({
      method: 'GET',
      path: `/guilds/${guildId}/channels`,
      bucketKey: `guilds:${guildId}:channels`,
      auth: this.botAuth(),
    });
    if (!Array.isArray(data)) throw new DiscordUnavailableError('Liste de salons invalide');
    return data.map(parseManagedChannel).filter((c): c is DiscordManagedChannel => c !== null);
  }

  async createRole(guildId: string, body: DiscordRoleWrite, reason: string): Promise<{ id: string }> {
    this.assertSnowflake(guildId);
    const r = await this.request<{ id?: unknown }>({
      method: 'POST',
      path: `/guilds/${guildId}/roles`,
      bucketKey: `guilds:${guildId}:roles:write`,
      auth: this.botAuth(),
      json: body,
      reason,
    });
    if (!r || typeof r.id !== 'string' || !isSnowflake(r.id)) throw new DiscordUnavailableError('Réponse de création de rôle invalide');
    return { id: r.id };
  }

  async modifyRole(guildId: string, roleId: string, body: DiscordRoleWrite, reason: string): Promise<void> {
    this.assertSnowflake(guildId);
    this.assertSnowflake(roleId);
    await this.request({
      method: 'PATCH',
      path: `/guilds/${guildId}/roles/${roleId}`,
      bucketKey: `guilds:${guildId}:roles:write`,
      auth: this.botAuth(),
      json: body,
      reason,
    });
  }

  async deleteRole(guildId: string, roleId: string, reason: string): Promise<void> {
    this.assertSnowflake(guildId);
    this.assertSnowflake(roleId);
    await this.request({
      method: 'DELETE',
      path: `/guilds/${guildId}/roles/${roleId}`,
      bucketKey: `guilds:${guildId}:roles:write`,
      auth: this.botAuth(),
      reason,
    });
  }

  /** Repositionne des rôles (liste d'identifiants et de positions). */
  async reorderRoles(guildId: string, positions: { id: string; position: number }[], reason: string): Promise<void> {
    this.assertSnowflake(guildId);
    for (const p of positions) this.assertSnowflake(p.id);
    await this.request({
      method: 'PATCH',
      path: `/guilds/${guildId}/roles`,
      bucketKey: `guilds:${guildId}:roles:write`,
      auth: this.botAuth(),
      json: positions.map((p) => ({ id: p.id, position: p.position })),
      reason,
    });
  }

  async addMemberRole(guildId: string, userId: string, roleId: string, reason: string): Promise<void> {
    this.assertSnowflake(guildId);
    this.assertSnowflake(userId);
    this.assertSnowflake(roleId);
    await this.request({
      method: 'PUT',
      path: `/guilds/${guildId}/members/${userId}/roles/${roleId}`,
      bucketKey: `guilds:${guildId}:members:roles`,
      auth: this.botAuth(),
      reason,
    });
  }

  async removeMemberRole(guildId: string, userId: string, roleId: string, reason: string): Promise<void> {
    this.assertSnowflake(guildId);
    this.assertSnowflake(userId);
    this.assertSnowflake(roleId);
    await this.request({
      method: 'DELETE',
      path: `/guilds/${guildId}/members/${userId}/roles/${roleId}`,
      bucketKey: `guilds:${guildId}:members:roles`,
      auth: this.botAuth(),
      reason,
    });
  }

  async createChannel(guildId: string, body: DiscordChannelWrite, reason: string): Promise<{ id: string }> {
    this.assertSnowflake(guildId);
    const r = await this.request<{ id?: unknown }>({
      method: 'POST',
      path: `/guilds/${guildId}/channels`,
      bucketKey: `guilds:${guildId}:channels:write`,
      auth: this.botAuth(),
      json: body,
      reason,
    });
    if (!r || typeof r.id !== 'string' || !isSnowflake(r.id)) throw new DiscordUnavailableError('Réponse de création de salon invalide');
    return { id: r.id };
  }

  async modifyChannel(channelId: string, body: DiscordChannelWrite, reason: string): Promise<void> {
    this.assertSnowflake(channelId);
    await this.request({
      method: 'PATCH',
      path: `/channels/${channelId}`,
      bucketKey: `channels:${channelId}:write`,
      auth: this.botAuth(),
      json: body,
      reason,
    });
  }

  async deleteChannel(channelId: string, reason: string): Promise<void> {
    this.assertSnowflake(channelId);
    await this.request({
      method: 'DELETE',
      path: `/channels/${channelId}`,
      bucketKey: `channels:${channelId}:write`,
      auth: this.botAuth(),
      notFoundCodes: [UNKNOWN_CHANNEL],
      reason,
    });
  }

  /** Repositionne des salons (et les rattache à une catégorie). */
  async reorderChannels(
    guildId: string,
    positions: { id: string; position: number; parent_id?: string | null }[],
    reason: string,
  ): Promise<void> {
    this.assertSnowflake(guildId);
    for (const p of positions) this.assertSnowflake(p.id);
    await this.request({
      method: 'PATCH',
      path: `/guilds/${guildId}/channels`,
      bucketKey: `guilds:${guildId}:channels:write`,
      auth: this.botAuth(),
      json: positions,
      reason,
    });
  }

  async setChannelOverwrite(
    channelId: string,
    overwriteId: string,
    body: { type: 0 | 1; allow: string; deny: string },
    reason: string,
  ): Promise<void> {
    this.assertSnowflake(channelId);
    this.assertSnowflake(overwriteId);
    await this.request({
      method: 'PUT',
      path: `/channels/${channelId}/permissions/${overwriteId}`,
      bucketKey: `channels:${channelId}:perms`,
      auth: this.botAuth(),
      json: body,
      reason,
    });
  }

  async deleteChannelOverwrite(channelId: string, overwriteId: string, reason: string): Promise<void> {
    this.assertSnowflake(channelId);
    this.assertSnowflake(overwriteId);
    await this.request({
      method: 'DELETE',
      path: `/channels/${channelId}/permissions/${overwriteId}`,
      bucketKey: `channels:${channelId}:perms`,
      auth: this.botAuth(),
      reason,
    });
  }

  /** Déplace un membre en vocal (droit « Déplacer des membres » requis) ; `null` le déconnecte. */
  async moveMemberVoice(guildId: string, userId: string, channelId: string | null, reason: string): Promise<void> {
    this.assertSnowflake(guildId);
    this.assertSnowflake(userId);
    if (channelId !== null) this.assertSnowflake(channelId);
    await this.request({
      method: 'PATCH',
      path: `/guilds/${guildId}/members/${userId}`,
      bucketKey: `guilds:${guildId}:members:voice`,
      auth: this.botAuth(),
      json: { channel_id: channelId },
      reason,
      notFoundCodes: [UNKNOWN_MEMBER],
    });
  }

  /** Journal d'audit officiel du serveur (nécessite « Voir le journal du serveur »). Réduit à ce qui s'affiche. */
  async listAuditLog(guildId: string, opts: { limit?: number; actionType?: number } = {}): Promise<AuditLogEntry[]> {
    this.assertSnowflake(guildId);
    const q = new URLSearchParams({ limit: String(Math.min(Math.max(opts.limit ?? 50, 1), 100)) });
    if (opts.actionType !== undefined && Number.isInteger(opts.actionType)) q.set('action_type', String(opts.actionType));
    const data = await this.request<{ audit_log_entries?: unknown[] }>({
      method: 'GET',
      path: `/guilds/${guildId}/audit-logs?${q.toString()}`,
      bucketKey: `guilds:${guildId}:audit`,
      auth: this.botAuth(),
    });
    return (Array.isArray(data?.audit_log_entries) ? data.audit_log_entries : []).flatMap((raw) => {
      const e = raw as Record<string, unknown>;
      if (typeof e.id !== 'string' || !isSnowflake(e.id) || typeof e.action_type !== 'number') return [];
      const id = (v: unknown) => (typeof v === 'string' && isSnowflake(v) ? v : null);
      return [
        {
          id: e.id,
          actionType: e.action_type,
          userId: id(e.user_id),
          targetId: id(e.target_id),
          reason: typeof e.reason === 'string' ? e.reason.slice(0, 300) : null,
        },
      ];
    });
  }

  // ---------------------------------------------------------------- DISCORD CONTROL CENTER (phase 13.7.3) : lecture à la demande

  /** Catégories, salons texte/annonces et forums du serveur (jamais les salons vocaux ni les messages privés). */
  async listGuildChannelsAll(guildId: string): Promise<DiscordGuildChannel[]> {
    this.assertSnowflake(guildId);
    const data = await this.request<unknown[]>({
      method: 'GET',
      path: `/guilds/${guildId}/channels`,
      bucketKey: `guilds:${guildId}:channels`,
      auth: this.botAuth(),
    });
    if (!Array.isArray(data)) throw new DiscordUnavailableError('Liste de salons invalide');
    return data.map(parseGuildChannel).filter((c): c is DiscordGuildChannel => c !== null);
  }

  /** Fils ACTIFS visibles par le bot (un fil privé n'y figure que si le bot en est membre : aucun contournement). */
  async listActiveThreads(guildId: string): Promise<DiscordGuildChannel[]> {
    this.assertSnowflake(guildId);
    const data = await this.request<{ threads?: unknown[] }>({
      method: 'GET',
      path: `/guilds/${guildId}/threads/active`,
      bucketKey: `guilds:${guildId}:threads`,
      auth: this.botAuth(),
    });
    if (!data || !Array.isArray(data.threads)) throw new DiscordUnavailableError('Liste de fils invalide');
    return data.threads.map(parseGuildChannel).filter((c): c is DiscordGuildChannel => c !== null);
  }

  /** `null` si le salon n'existe pas (ou plus). */
  async getChannel(channelId: string): Promise<DiscordGuildChannel | null> {
    this.assertSnowflake(channelId);
    const data = await this.request<unknown>({
      method: 'GET',
      path: `/channels/${channelId}`,
      bucketKey: `channels:${channelId}`,
      auth: this.botAuth(),
      notFoundCodes: [UNKNOWN_CHANNEL],
    });
    return data === null ? null : parseGuildChannel(data);
  }

  /**
   * Messages d'un salon, du plus récent au plus ancien, avec pagination par curseur (`before` : plus anciens, `after` : plus récents).
   * Un message dont la forme est inexploitable est ignoré. Nécessite « Voir le salon » et « Lire l'historique des messages ».
   */
  async listChannelMessages(
    channelId: string,
    opts: { limit?: number; before?: string; after?: string } = {},
  ): Promise<DiscordMessageData[]> {
    this.assertSnowflake(channelId);
    const q = new URLSearchParams({ limit: String(Math.min(Math.max(opts.limit ?? 50, 1), 100)) });
    if (opts.before) {
      this.assertSnowflake(opts.before);
      q.set('before', opts.before);
    } else if (opts.after) {
      this.assertSnowflake(opts.after);
      q.set('after', opts.after);
    }
    const data = await this.request<unknown>({
      method: 'GET',
      path: `/channels/${channelId}/messages?${q.toString()}`,
      bucketKey: `channels:${channelId}:messages:read`,
      auth: this.botAuth(),
    });
    if (!Array.isArray(data)) throw new DiscordUnavailableError('Liste de messages invalide');
    return data.map((m) => parseDiscordMessage(m)).filter((m): m is DiscordMessageData => m !== null);
  }

  /** Un message précis ; `null` s'il n'existe plus. */
  async getChannelMessage(channelId: string, messageId: string): Promise<DiscordMessageData | null> {
    this.assertSnowflake(channelId);
    this.assertSnowflake(messageId);
    const data = await this.request<unknown>({
      method: 'GET',
      path: `/channels/${channelId}/messages/${messageId}`,
      bucketKey: `channels:${channelId}:messages:one`,
      auth: this.botAuth(),
      notFoundCodes: [UNKNOWN_MESSAGE, UNKNOWN_CHANNEL],
    });
    return data === null ? null : parseDiscordMessage(data);
  }

  /** Émojis personnalisés du serveur (utilisables par le bot : disponibles, sans restriction de rôle ou rôle détenu). */
  async listGuildEmojis(guildId: string): Promise<{ id: string; name: string; animated: boolean; available: boolean; roles: string[] }[]> {
    this.assertSnowflake(guildId);
    const data = await this.request<unknown[]>({
      method: 'GET',
      path: `/guilds/${guildId}/emojis`,
      bucketKey: `guilds:${guildId}:emojis`,
      auth: this.botAuth(),
    });
    if (!Array.isArray(data)) throw new DiscordUnavailableError('Liste d\u2019émojis invalide');
    return data.flatMap((raw) => {
      const e = raw as Record<string, unknown>;
      if (typeof e.id !== 'string' || !isSnowflake(e.id) || typeof e.name !== 'string') return [];
      return [
        {
          id: e.id,
          name: e.name.slice(0, 40),
          animated: e.animated === true,
          available: e.available !== false,
          roles: Array.isArray(e.roles) ? e.roles.filter((r): r is string => typeof r === 'string' && isSnowflake(r)) : [],
        },
      ];
    });
  }

  /**
   * Publie un message avec pièces jointes éventuelles (multipart : `payload_json` + `files[n]`). Même garde-fous que
   * `createMessage` (nonce, limites, `allowed_mentions` fourni par l'appelant).
   */
  async createMessageWithFiles(
    channelId: string,
    body: DiscordMessageBody,
    nonce: string,
    files: readonly { name: string; type: string; data: Uint8Array }[],
  ): Promise<{ id: string }> {
    this.assertSnowflake(channelId);
    const payload = {
      ...fitMessageBody(this.brandBody(body)),
      nonce: discordNonce(nonce),
      enforce_nonce: true,
      attachments: files.map((f, i) => ({ id: i, filename: f.name })),
    };
    const form = new FormData();
    form.append('payload_json', JSON.stringify(payload));
    files.forEach((f, i) => form.append(`files[${i}]`, new Blob([Buffer.from(f.data)], { type: f.type }), f.name));
    const data = await this.request<{ id?: unknown }>({
      method: 'POST',
      path: `/channels/${channelId}/messages`,
      bucketKey: `channels:${channelId}:messages`,
      auth: this.botAuth(),
      multipart: form,
    });
    if (typeof data?.id !== 'string' || !isSnowflake(data.id)) throw new DiscordUnavailableError('Réponse message invalide');
    return { id: data.id };
  }

  // ---------------------------------------------------------------- diagnostic (commande `doctor`)

  /** Application associée au jeton du bot (identifiant, drapeaux d'intents, URI de redirection si exposées). `null` si le jeton est refusé. */
  async getBotApplication(): Promise<DiscordApplicationInfo | null> {
    try {
      const data = await this.request<Record<string, unknown>>({
        method: 'GET',
        path: '/oauth2/applications/@me',
        bucketKey: 'oauth2:applications:@me',
        auth: this.botAuth(),
      });
      if (typeof data?.id !== 'string' || !isSnowflake(data.id)) throw new DiscordUnavailableError('Réponse application invalide');
      return {
        id: data.id,
        name: typeof data.name === 'string' ? data.name : '',
        flags: Number(data.flags) || 0,
        botPublic: typeof data.bot_public === 'boolean' ? data.bot_public : null,
        botRequireCodeGrant: typeof data.bot_require_code_grant === 'boolean' ? data.bot_require_code_grant : null,
        redirectUris: Array.isArray(data.redirect_uris) ? data.redirect_uris.filter((u): u is string => typeof u === 'string') : null,
      };
    } catch (err) {
      if (err instanceof DiscordApiError && (err.status === 401 || err.status === 403)) return null;
      throw err;
    }
  }

  /** Identité du bot (`GET /users/@me` avec le jeton du bot). `null` si le jeton est refusé. */
  async getBotUser(): Promise<DiscordUser | null> {
    try {
      const user = await this.request<DiscordUser>({ method: 'GET', path: '/users/@me', bucketKey: 'users:@me:bot', auth: this.botAuth() });
      if (!user || !isSnowflake(user.id) || typeof user.username !== 'string')
        throw new DiscordUnavailableError('Réponse /users/@me invalide');
      return user;
    } catch (err) {
      if (err instanceof DiscordApiError && err.status === 401) return null;
      throw err;
    }
  }

  /** Serveur accessible au bot ? `null` si le bot n'en est pas membre (404 / 403). */
  async getGuildInfo(guildId: string): Promise<{ id: string; name: string; ownerId: string | null } | null> {
    this.assertSnowflake(guildId);
    try {
      const data = await this.request<Record<string, unknown>>({
        method: 'GET',
        path: `/guilds/${guildId}`,
        bucketKey: `guilds:${guildId}:info`,
        auth: this.botAuth(),
        notFoundCodes: [UNKNOWN_GUILD],
      });
      if (data === null) return null;
      if (typeof data.id !== 'string' || !isSnowflake(data.id)) throw new DiscordUnavailableError('Réponse serveur invalide');
      return {
        id: data.id,
        name: typeof data.name === 'string' ? data.name : '',
        ownerId: typeof data.owner_id === 'string' && isSnowflake(data.owner_id) ? data.owner_id : null,
      };
    } catch (err) {
      if (err instanceof DiscordApiError && err.status === 403) return null;
      throw err;
    }
  }

  /**
   * Teste le couple identifiant/secret client SANS code valide : Discord répond 400 `invalid_grant` si le couple est
   * accepté (le code factice est refusé), 401 `invalid_client` s'il est refusé.
   */
  async probeClientCredentials(p: { clientId: string; clientSecret: string; redirectUri: string }): Promise<'valid' | 'invalid'> {
    try {
      await this.request({
        method: 'POST',
        path: '/oauth2/token',
        bucketKey: 'oauth:token',
        form: {
          grant_type: 'authorization_code',
          code: 'robrun-diagnostic-invalid-code',
          redirect_uri: p.redirectUri,
          client_id: p.clientId,
          client_secret: p.clientSecret,
        },
      });
      return 'valid';
    } catch (err) {
      if (err instanceof DiscordApiError) {
        if (err.status === 401) return 'invalid';
        if (err.status === 400) return 'valid';
      }
      throw err;
    }
  }

  // ---------------------------------------------------------------- commandes d'application (phase 4)

  /**
   * Remplace en bloc les commandes du serveur (`PUT`, idempotent : les commandes absentes de la liste sont supprimées, celles
   * présentes sont créées ou mises à jour). Ne demande aucun droit de serveur : seul le jeton du bot et l'autorisation
   * `applications.commands` donnée à l'invitation sont nécessaires.
   */
  async overwriteGuildCommands(
    applicationId: string,
    guildId: string,
    commands: readonly unknown[],
  ): Promise<{ id: string; name: string }[]> {
    this.assertSnowflake(applicationId);
    this.assertSnowflake(guildId);
    const data = await this.request<{ id?: unknown; name?: unknown }[]>({
      method: 'PUT',
      path: `/applications/${applicationId}/guilds/${guildId}/commands`,
      bucketKey: `applications:${applicationId}:guilds:${guildId}:commands`,
      auth: this.botAuth(),
      json: commands,
    });
    if (!Array.isArray(data)) throw new DiscordUnavailableError('Réponse des commandes invalide');
    return data.map((c) => ({ id: String(c.id), name: String(c.name) }));
  }

  // ---------------------------------------------------------------- interne

  private botAuth(): { type: 'Bot'; token: string } {
    if (!this.opts.botToken) throw new Error('Jeton de bot non configuré');
    return { type: 'Bot', token: this.opts.botToken };
  }

  private assertSnowflake(id: string): void {
    // Empêche toute injection de chemin dans l'URL de l'API.
    if (!isSnowflake(id)) throw new Error('Identifiant Discord invalide');
  }

  private validateMember(m: DiscordMember | null | undefined): DiscordMember {
    if (!m || !Array.isArray(m.roles) || !m.roles.every(isSnowflake)) throw new DiscordUnavailableError('Membre invalide');
    if (m.user && (!isSnowflake(m.user.id) || typeof m.user.username !== 'string'))
      throw new DiscordUnavailableError('Utilisateur invalide');
    return m;
  }

  private request<T>(spec: RequestSpec): Promise<T | null> {
    const depth = this.queueDepth.get(spec.bucketKey) ?? 0;
    if (depth >= this.opts.maxQueuePerBucket) {
      return Promise.reject(new DiscordUnavailableError('Trop de requêtes Discord en attente'));
    }
    this.queueDepth.set(spec.bucketKey, depth + 1);
    // Chaînage par seau : une seule requête simultanée par seau, dans l'ordre d'arrivée.
    const previous = this.queues.get(spec.bucketKey) ?? Promise.resolve();
    const run = previous.catch(() => undefined).then(() => this.execute<T>(spec));
    this.queues.set(spec.bucketKey, run);
    const cleanup = () => {
      const left = (this.queueDepth.get(spec.bucketKey) ?? 1) - 1;
      if (left <= 0) this.queueDepth.delete(spec.bucketKey);
      else this.queueDepth.set(spec.bucketKey, left);
      if (this.queues.get(spec.bucketKey) === run) this.queues.delete(spec.bucketKey);
    };
    run.then(cleanup, cleanup);
    return run;
  }

  private async execute<T>(spec: RequestSpec): Promise<T | null> {
    let attempt = 0;
    for (;;) {
      await this.waitForBudget(spec.bucketKey);

      let response: Response;
      try {
        response = await this.send(spec);
      } catch (err) {
        if (attempt++ < this.opts.maxRetries) {
          await this.sleep(Math.min(250 * 2 ** attempt, 2_000));
          continue;
        }
        throw new DiscordUnavailableError(
          'Discord est injoignable',
          err,
          'network',
          undefined,
          `${spec.method} ${spec.path.split('?')[0]}`,
        );
      }

      this.recordRateLimit(spec.bucketKey, response);

      if (response.status === 429) {
        const body = (await response.json().catch(() => ({}))) as { retry_after?: number; global?: boolean };
        const retryAfterMs = Math.ceil((Number(response.headers.get('retry-after')) || Number(body.retry_after) || 1) * 1000);
        if (body.global || response.headers.get('x-ratelimit-global')) this.globalReadyAt = this.now() + retryAfterMs;
        else this.bucketReadyAt.set(spec.bucketKey, this.now() + retryAfterMs);
        if (retryAfterMs > this.opts.maxWaitMs || attempt++ >= this.opts.maxRetries) {
          throw new DiscordUnavailableError(
            'Limite de requêtes Discord atteinte',
            undefined,
            'rate_limit',
            429,
            `${spec.method} ${spec.path.split('?')[0]}`,
          );
        }
        continue; // l'attente a lieu dans waitForBudget
      }

      if (response.status >= 500) {
        if (attempt++ < this.opts.maxRetries) {
          await this.sleep(Math.min(250 * 2 ** attempt, 2_000));
          continue;
        }
        throw new DiscordUnavailableError(
          `Discord a répondu ${response.status}`,
          undefined,
          'server_error',
          response.status,
          `${spec.method} ${spec.path.split('?')[0]}`,
        );
      }

      if (response.ok) {
        if (response.status === 204) return null;
        try {
          return (await response.json()) as T;
        } catch (err) {
          throw new DiscordUnavailableError(
            'Réponse Discord illisible',
            err,
            'invalid_response',
            response.status,
            `${spec.method} ${spec.path.split('?')[0]}`,
          );
        }
      }

      const body = (await response.json().catch(() => ({}))) as {
        code?: number;
        message?: string;
        error?: string;
        error_description?: string;
        errors?: unknown;
      };
      if (response.status === 404 && spec.notFoundCodes && (body.code === undefined || spec.notFoundCodes.includes(body.code))) {
        return null;
      }
      throw new DiscordApiError(
        response.status,
        body.code,
        body.message ?? body.error_description ?? body.error ?? `Erreur Discord ${response.status}`,
        `${spec.method} ${spec.path.split('?')[0]}`,
        body.code === 50035 ? flattenFormErrors(body.errors) : [],
      );
    }
  }

  private async waitForBudget(bucketKey: string): Promise<void> {
    const readyAt = Math.max(this.globalReadyAt, this.bucketReadyAt.get(bucketKey) ?? 0);
    const wait = readyAt - this.now();
    if (wait <= 0) return;
    if (wait > this.opts.maxWaitMs) throw new DiscordUnavailableError('Limite de requêtes Discord atteinte', undefined, 'rate_limit', 429);
    await this.sleep(wait);
  }

  private recordRateLimit(bucketKey: string, response: Response): void {
    const remaining = response.headers.get('x-ratelimit-remaining');
    const resetAfter = response.headers.get('x-ratelimit-reset-after');
    if (remaining !== null && resetAfter !== null && Number(remaining) === 0) {
      this.bucketReadyAt.set(bucketKey, this.now() + Math.ceil(Number(resetAfter) * 1000));
    }
  }

  private async send(spec: RequestSpec): Promise<Response> {
    const headers: Record<string, string> = { 'User-Agent': this.opts.userAgent, Accept: 'application/json' };
    if (spec.auth) headers.Authorization = `${spec.auth.type} ${spec.auth.token}`;
    if (spec.reason) headers['X-Audit-Log-Reason'] = encodeURIComponent(Array.from(spec.reason).slice(0, 400).join(''));
    let body: string | undefined;
    let multipart: FormData | undefined;
    if (spec.form) {
      headers['Content-Type'] = 'application/x-www-form-urlencoded';
      body = new URLSearchParams(spec.form).toString();
    } else if (spec.multipart) {
      multipart = spec.multipart;
    } else if (spec.json !== undefined) {
      headers['Content-Type'] = 'application/json';
      body = JSON.stringify(spec.json);
    }
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), this.opts.timeoutMs);
    try {
      return await this.fetchFn(`${this.opts.apiBase}${spec.path}`, {
        method: spec.method,
        headers,
        body: multipart ?? body,
        signal: controller.signal,
        redirect: 'error',
      });
    } finally {
      clearTimeout(timer);
    }
  }
}

/**
 * Détail d'une erreur 50035 « Invalid Form Body » : l'arbre `errors` de Discord est aplati en « chemin : raison »
 * (ex. « nonce : Must be 25 or fewer in length. »). Seuls les chemins et les messages de Discord sont conservés.
 */
export function flattenFormErrors(errors: unknown, path = '', out: string[] = []): string[] {
  if (out.length >= 10 || typeof errors !== 'object' || errors === null) return out;
  const node = errors as Record<string, unknown>;
  if (Array.isArray(node._errors)) {
    for (const e of node._errors) {
      const msg = typeof e === 'object' && e !== null ? (e as { message?: unknown }).message : undefined;
      if (typeof msg === 'string')
        out.push(
          `${path || 'corps'} : ${Array.from(msg, (ch) => (/\p{C}/u.test(ch) ? ' ' : ch))
            .join('')
            .slice(0, 160)}`,
        );
    }
  }
  for (const [key, value] of Object.entries(node)) if (key !== '_errors') flattenFormErrors(value, path ? `${path}.${key}` : key, out);
  return out;
}
