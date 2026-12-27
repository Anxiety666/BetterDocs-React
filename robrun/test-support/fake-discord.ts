/**
 * Faux serveur Discord pour les TESTS AUTOMATISÉS uniquement : implémente en mémoire les quelques routes
 * utilisées par la plateforme. Il ne remplace en rien un test avec de vrais identifiants Discord.
 */
export const GUILD_ID = '111111111111111111';
export const OWNER_ID = '900000000000000001';

export interface FakeMember {
  id: string;
  username: string;
  global_name?: string | null;
  avatar?: string | null;
  roles: string[];
  /** Date d'arrivée (ISO), comme le champ `joined_at` de l'API Discord. */
  joined_at?: string;
  /** Fin d'une exclusion temporaire (ISO), comme `communication_disabled_until`. */
  timeoutUntil?: string | null;
}
export interface FakeRole {
  id: string;
  name: string;
  color: number;
  position: number;
  managed: boolean;
  /** Masque de permissions (décimal, comme l'API). */
  permissions?: string;
  mentionable?: boolean;
  hoist?: boolean;
  unicode_emoji?: string | null;
  tags?: { bot_id?: string };
}
export interface FakeChannel {
  id: string;
  name: string;
  type: 0 | 5 | 2 | 4 | 15 | 10 | 11 | 12;
  position: number;
  parentId?: string | null;
  topic?: string | null;
  archived?: boolean;
  locked?: boolean;
  nsfw?: boolean;
  slowmode?: number;
  userLimit?: number;
  bitrate?: number;
  overwrites: { id: string; type: 0 | 1; allow: string; deny: string }[];
}
export interface FakeMessage {
  id: string;
  channelId: string;
  nonce: string | null;
  content?: string;
  embeds: unknown[];
  allowed_mentions?: unknown;
  components?: unknown[];
  edits: number;
  /** DISCORD CONTROL CENTER : auteur (défaut = le bot), date, pièces jointes, réactions, réponse. */
  authorId?: string;
  timestamp?: string;
  editedTimestamp?: string | null;
  attachments?: { id: string; filename: string; url: string; content_type?: string; size: number }[];
  reactions?: { emoji: { id: string | null; name: string }; count: number }[];
  replyTo?: string | null;
  mentionEveryone?: boolean;
  pinned?: boolean;
  pinnedAt?: string;
  poll?: Record<string, unknown>;
  /** Réactions : `me` = posée par le bot. */
  reactionList?: { emoji: { id: string | null; name: string }; count: number; me: boolean }[];
}

/** Permissions de base de @everyone dans le faux serveur : voir les salons, écrire, intégrer des liens, lire l'historique. */
export const DEFAULT_EVERYONE_PERMISSIONS = String((1n << 10n) | (1n << 11n) | (1n << 14n) | (1n << 16n));

export class FakeDiscord {
  members = new Map<string, FakeMember>();
  roles = new Map<string, FakeRole>();
  /** code OAuth2 -> utilisateur */
  codes = new Map<string, string>();
  /** access_token -> utilisateur */
  tokens = new Map<string, string>();
  revoked: string[] = [];
  /** Simule une panne totale (réseau). */
  down = false;
  /** Réponse HTTP forcée pour toutes les requêtes (ex. 500, 401). */
  forceStatus: number | null = null;
  calls: { method: string; path: string; auth: string | null }[] = [];
  /** Nombre de PROCHAINES écritures de messages qui sont traitées par Discord mais dont la réponse est perdue (coupure réseau). */
  loseMessageResponses = 0;
  private seq = 0;

  // --- Réglages facultatifs pour la commande de diagnostic (par défaut : tout est accepté, comme avant).
  /** Si défini, seul ce jeton de bot est accepté (sinon 401). */
  botToken: string | null = null;
  /** Si défini, le couple client_id / client_secret attendu par /oauth2/token (sinon 401 invalid_client). */
  oauthClient: { id: string; secret: string } | null = null;
  /** Application associée au bot (GET /oauth2/applications/@me). */
  application = {
    id: '222222222222222222',
    name: 'ROB RUN (test)',
    flags: 1 << 14,
    bot_public: false,
    bot_require_code_grant: false,
    redirect_uris: null as string[] | null,
  };
  /** Le bot est-il membre du serveur ? */
  botInGuild = true;
  /** Commandes enregistrées sur le serveur (PUT /applications/{app}/guilds/{guild}/commands). */
  guildCommands: { id: string; name: string; [k: string]: unknown }[] = [];
  /** Si défini : refus de l'enregistrement des commandes (ex. 403 « Missing Access », bot invité sans `applications.commands`). */
  commandsStatus: number | null = null;

  // --- Salons et messages (publication des annonces, phase 6).
  channels = new Map<string, FakeChannel>();
  messages = new Map<string, FakeMessage>();
  /** Permissions de @everyone (rôle dont l'identifiant est celui du serveur). */
  everyonePermissions = DEFAULT_EVERYONE_PERMISSIONS;
  /** Rôles détenus par le bot sur le serveur. */
  botRoles: string[] = [];
  /** Réponse HTTP forcée pour les écritures de messages d'un salon (ex. 403 / code 50013 : droits manquants). */
  channelWriteErrors = new Map<string, { status: number; code: number }>();
  private msgSeq = 0;

  // --- Phase 13.7.4 : modération (kick, ban, exclusion temporaire), journal d'audit, propriétaire du serveur.
  guildOwnerId: string | null = '999000000000000001';
  bans = new Map<string, { reason: string | null }>();
  /** Actions de modération reçues (le motif est celui de l'en-tête `X-Audit-Log-Reason`, décodé). */
  moderationLog: {
    action: 'timeout' | 'kick' | 'ban' | 'unban' | 'delete_message';
    targetId: string;
    reason: string | null;
    until?: string | null;
  }[] = [];
  auditEntries: { id: string; action_type: number; user_id: string; target_id: string | null; reason: string | null }[] = [];
  /** Droits « de serveur » refusés au bot même si son rôle les porte (simule un retrait en cours de session). */
  denyBotGuildPerms = new Set<'kick' | 'ban' | 'timeout' | 'audit'>();

  /** Droits du bot au niveau du serveur (rôles du bot + @everyone). */
  /** Déplacements/déconnexions vocaux demandés par le bot (test uniquement). */
  voiceMoves: { targetId: string; channelId: string | null }[] = [];

  private botGuildPerms(): bigint {
    let p = BigInt(this.everyonePermissions);
    for (const id of this.botRoles) p |= BigInt(this.roles.get(id)?.permissions ?? '0');
    return p & (1n << 3n) ? (1n << 64n) - 1n : p;
  }
  private botTop(): number {
    return Math.max(-1, ...this.botRoles.map((id) => this.roles.get(id)?.position ?? -1));
  }
  private memberTop(m: FakeMember): number {
    return Math.max(-1, ...m.roles.map((id) => this.roles.get(id)?.position ?? -1));
  }

  // --- Messages privés (phase 11) : salon privé par membre ; « fermés » = 403 / 50007 comme l'API réelle.
  dmChannels = new Map<string, string>();
  dmClosed = new Set<string>();
  /** Réponse HTTP forcée à l'ouverture d'un salon privé (ex. 503 : Discord indisponible). */
  dmOpenError: { status: number; code?: number } | null = null;
  /** Messages privés reçus par un membre. */
  dmMessagesTo(userId: string): FakeMessage[] {
    const ch = this.dmChannels.get(userId);
    return ch ? this.messagesIn(ch) : [];
  }

  addRole(
    id: string,
    name: string,
    position = 1,
    extra: { permissions?: string; mentionable?: boolean; managed?: boolean; tags?: { bot_id?: string } } = {},
  ): FakeRole {
    const role: FakeRole = { id, name, color: 0, position, managed: false, permissions: '0', mentionable: false, ...extra };
    this.roles.set(id, role);
    return role;
  }

  /** Émojis personnalisés du faux serveur. */
  emojis: { id: string; name: string; animated: boolean; available: boolean; roles: string[] }[] = [];

  /** Ajoute un message d'un membre (conversation fictive) ; retourne son identifiant. */
  postAs(
    channelId: string,
    authorId: string,
    content: string,
    extra: Partial<Pick<FakeMessage, 'attachments' | 'reactions' | 'replyTo' | 'embeds' | 'timestamp' | 'mentionEveryone'>> = {},
  ): string {
    const id = String(700000000000000000n + BigInt(++this.msgSeq));
    this.messages.set(id, {
      id,
      channelId,
      nonce: null,
      content,
      embeds: extra.embeds ?? [],
      edits: 0,
      authorId,
      timestamp: extra.timestamp ?? new Date(Date.UTC(2026, 11, 26, 8, 0, this.msgSeq)).toISOString(),
      ...(extra.attachments ? { attachments: extra.attachments } : {}),
      ...(extra.reactions ? { reactions: extra.reactions } : {}),
      ...(extra.replyTo ? { replyTo: extra.replyTo } : {}),
      ...(extra.mentionEveryone ? { mentionEveryone: true } : {}),
    });
    return id;
  }

  private auditReason(headers: Headers): string | null {
    const raw = headers.get('x-audit-log-reason');
    return raw === null ? null : decodeURIComponent(raw);
  }

  /** Règles de Discord : droit de serveur du bot, jamais le propriétaire ni un rôle supérieur ou égal au plus haut rôle du bot. */
  private moderationGuard(targetId: string, action: 'kick' | 'ban' | 'timeout'): Response | null {
    const bit = action === 'kick' ? 1n << 1n : action === 'ban' ? 1n << 2n : 1n << 40n;
    const denied = (m: string) => json({ message: m, code: 50013 }, 403);
    if (this.denyBotGuildPerms.has(action) || !(this.botGuildPerms() & bit)) return denied('Missing Permissions');
    if (targetId === this.guildOwnerId || targetId === this.application.id) return denied('Missing Permissions');
    const target = this.members.get(targetId);
    if (target && this.memberTop(target) >= this.botTop()) return denied('Missing Permissions');
    return null;
  }

  private messageJson(x: FakeMessage, withRef = true): Record<string, unknown> {
    const botId = this.application.id;
    const author = x.authorId && x.authorId !== botId ? this.members.get(x.authorId) : undefined;
    return {
      id: x.id,
      channel_id: x.channelId,
      type: x.replyTo ? 19 : 0,
      author: author
        ? { id: author.id, username: author.username, global_name: author.global_name, avatar: author.avatar, bot: false }
        : { id: x.authorId ?? botId, username: 'El Zobbot', bot: true },
      content: x.content ?? '',
      timestamp: x.timestamp ?? new Date(Date.UTC(2026, 11, 26, 8, 0, 0)).toISOString(),
      edited_timestamp: x.editedTimestamp ?? (x.edits > 0 ? new Date(Date.UTC(2026, 11, 26, 9, 0, 0)).toISOString() : null),
      pinned: x.pinned === true,
      ...(x.poll ? { poll: x.poll } : {}),
      mention_everyone: x.mentionEveryone === true,
      embeds: x.embeds,
      attachments: x.attachments ?? [],
      reactions: x.reactionList ? x.reactionList.map((r) => ({ emoji: r.emoji, count: r.count, me: r.me })) : (x.reactions ?? []),
      ...(x.replyTo
        ? {
            message_reference: { message_id: x.replyTo, channel_id: x.channelId },
            ...(withRef && this.messages.get(x.replyTo)
              ? { referenced_message: this.messageJson(this.messages.get(x.replyTo)!, false) }
              : {}),
          }
        : {}),
    };
  }

  addChannel(id: string, name: string, overwrites: FakeChannel['overwrites'] = [], type: FakeChannel['type'] = 0): FakeChannel {
    const channel: FakeChannel = { id, name, type, position: this.channels.size, overwrites };
    this.channels.set(id, channel);
    return channel;
  }

  messagesIn(channelId: string): FakeMessage[] {
    return [...this.messages.values()].filter((m) => m.channelId === channelId);
  }

  addMember(m: Partial<FakeMember> & { id: string }): FakeMember {
    const member: FakeMember = { username: `user${m.id.slice(-4)}`, global_name: null, avatar: null, roles: [], ...m };
    this.members.set(member.id, member);
    return member;
  }

  /** Crée un code d'autorisation valable pour l'utilisateur (même s'il n'est pas membre du serveur). */
  issueCode(userId: string): string {
    const code = `code-${++this.seq}`;
    this.codes.set(code, userId);
    return code;
  }

  private userOf(m: FakeMember | undefined, userId: string) {
    return {
      id: userId,
      username: m?.username ?? `outsider${userId.slice(-4)}`,
      global_name: m?.global_name ?? null,
      avatar: m?.avatar ?? null,
    };
  }

  /** `fetch` injectable : réponse construite en mémoire, panne simulée par une exception réseau. */
  fetch: typeof fetch = (input, init) => {
    try {
      const response = this.route(input, init);
      if (
        this.loseMessageResponses > 0 &&
        (init?.method ?? 'GET') === 'POST' &&
        /\/channels\/\d+\/messages$/.test(String(typeof input === 'string' ? input : input instanceof URL ? input.pathname : input.url))
      ) {
        this.loseMessageResponses--;
        return Promise.reject(new TypeError('fetch failed')); // le message est bien créé côté Discord, mais l'appelant ne le sait pas
      }
      return Promise.resolve(response);
    } catch (error) {
      return Promise.reject(error instanceof Error ? error : new Error(String(error)));
    }
  };

  // --- SERVER MANAGER (13.7.5) : écritures de rôles et de salons, avec les refus réels de Discord (droit manquant, hiérarchie).
  /** Journal des écritures de structure reçues (méthode, chemin, motif d'audit). */
  structureLog: { method: string; path: string; reason: string | null }[] = [];
  /** Droits « de serveur » refusés au bot même si son rôle les porte. */
  denyBotStructure = new Set<'roles' | 'channels'>();

  private botCan(bit: bigint, kind: 'roles' | 'channels'): boolean {
    return !this.denyBotStructure.has(kind) && (this.botGuildPerms() & bit) === bit;
  }

  private routeManager(method: string, path: string, headers: Headers, init: RequestInit | undefined, bot: boolean): Response | null {
    if (method === 'GET') return null;
    const denied = () => json({ message: 'Missing Permissions', code: 50013 }, 403);
    type Body = Record<string, string | number | boolean | null | undefined | { id: string; type: 0 | 1; allow: string; deny: string }[]>;
    const body = (): Body => JSON.parse(bodyText(init) || '{}') as Body;
    const str = (v: unknown, d: string): string => (typeof v === 'string' || typeof v === 'number' ? String(v) : d);
    const log = () => this.structureLog.push({ method, path, reason: this.auditReason(headers) });
    const nextId = () => String(950000000000000000n + BigInt(++this.seq));
    const MANAGE_ROLES = 1n << 28n;
    const MANAGE_CHANNELS = 1n << 4n;
    let m = /^\/guilds\/(\d+)\/roles$/.exec(path);
    if (m && (method === 'POST' || method === 'PATCH')) {
      if (!bot) return json({ message: '401: Unauthorized', code: 0 }, 401);
      if (!this.botCan(MANAGE_ROLES, 'roles')) return denied();
      if (method === 'POST') {
        const b = body();
        const id = nextId();
        const perms = BigInt(str(b.permissions, '0'));
        if (perms & ~this.botGuildPerms() && !(this.botGuildPerms() & (1n << 3n))) return denied();
        this.roles.set(id, {
          id,
          name: str(b.name, 'nouveau rôle'),
          color: Number(b.color ?? 0),
          position: 1,
          managed: false,
          permissions: String(perms),
          mentionable: b.mentionable === true,
          hoist: b.hoist === true,
          unicode_emoji: typeof b.unicode_emoji === 'string' ? b.unicode_emoji : null,
        });
        log();
        return json(this.roles.get(id));
      }
      const list = JSON.parse(bodyText(init) || '[]') as { id: string; position: number }[];
      for (const it of list) {
        const r = this.roles.get(it.id);
        if (!r || r.position >= this.botTop() || it.position >= this.botTop()) return denied();
      }
      for (const it of list) this.roles.get(it.id)!.position = it.position;
      log();
      return json([...this.roles.values()]);
    }
    m = /^\/guilds\/(\d+)\/roles\/(\d+)$/.exec(path);
    if (m && (method === 'PATCH' || method === 'DELETE')) {
      if (!bot) return json({ message: '401: Unauthorized', code: 0 }, 401);
      if (!this.botCan(MANAGE_ROLES, 'roles')) return denied();
      const role = m[2] === GUILD_ID ? undefined : this.roles.get(m[2]!);
      if (m[2] === GUILD_ID && method === 'PATCH') {
        this.everyonePermissions = String(BigInt(str(body().permissions, this.everyonePermissions)));
        log();
        return json({ id: GUILD_ID, name: '@everyone' });
      }
      if (!role) return json({ message: 'Unknown Role', code: 10011 }, 404);
      if (role.position >= this.botTop() || role.managed) return denied();
      if (method === 'DELETE') {
        this.roles.delete(role.id);
        for (const mem of this.members.values()) mem.roles = mem.roles.filter((x) => x !== role.id);
        log();
        return new Response(null, { status: 204 });
      }
      const b = body();
      if (b.permissions !== undefined) {
        const perms = BigInt(str(b.permissions, '0'));
        if (perms & ~this.botGuildPerms() && !(this.botGuildPerms() & (1n << 3n))) return denied();
        role.permissions = String(perms);
      }
      if (typeof b.name === 'string') role.name = b.name;
      if (typeof b.color === 'number') role.color = b.color;
      if (typeof b.hoist === 'boolean') role.hoist = b.hoist;
      if (typeof b.mentionable === 'boolean') role.mentionable = b.mentionable;
      if ('unicode_emoji' in b) role.unicode_emoji = (b.unicode_emoji as string | null) ?? null;
      log();
      return json(role);
    }
    m = /^\/guilds\/(\d+)\/members\/(\d+)\/roles\/(\d+)$/.exec(path);
    if (m && (method === 'PUT' || method === 'DELETE')) {
      if (!bot) return json({ message: '401: Unauthorized', code: 0 }, 401);
      if (!this.botCan(MANAGE_ROLES, 'roles')) return denied();
      const member = this.members.get(m[2]!);
      const role = this.roles.get(m[3]!);
      if (!member) return json({ message: 'Unknown Member', code: 10007 }, 404);
      if (!role) return json({ message: 'Unknown Role', code: 10011 }, 404);
      if (role.position >= this.botTop() || role.managed || this.memberTop(member) >= this.botTop()) return denied();
      member.roles = method === 'PUT' ? [...new Set([...member.roles, role.id])] : member.roles.filter((x) => x !== role.id);
      log();
      return new Response(null, { status: 204 });
    }
    m = /^\/guilds\/(\d+)\/channels$/.exec(path);
    if (m && (method === 'POST' || method === 'PATCH')) {
      if (!bot) return json({ message: '401: Unauthorized', code: 0 }, 401);
      if (!this.botCan(MANAGE_CHANNELS, 'channels')) return denied();
      if (method === 'POST') {
        const b = body();
        const id = nextId();
        const ch = this.addChannel(
          id,
          str(b.name, 'salon'),
          Array.isArray(b.permission_overwrites) ? b.permission_overwrites : [],
          typeof b.type === 'number' ? (b.type as FakeChannel['type']) : 0,
        );
        ch.parentId = (b.parent_id as string | null | undefined) ?? null;
        ch.topic = (b.topic as string | null | undefined) ?? null;
        ch.nsfw = b.nsfw === true;
        ch.slowmode = Number(b.rate_limit_per_user ?? 0);
        ch.userLimit = Number(b.user_limit ?? 0);
        log();
        return json({ id, name: ch.name, type: ch.type });
      }
      const list = JSON.parse(bodyText(init) || '[]') as { id: string; position: number; parent_id?: string | null }[];
      for (const it of list) {
        const c = this.channels.get(it.id);
        if (!c) return json({ message: 'Unknown Channel', code: 10003 }, 404);
        c.position = it.position;
        if ('parent_id' in it) c.parentId = it.parent_id ?? null;
      }
      log();
      return new Response(null, { status: 204 });
    }
    m = /^\/channels\/(\d+)$/.exec(path);
    if (m && (method === 'PATCH' || method === 'DELETE')) {
      if (!bot) return json({ message: '401: Unauthorized', code: 0 }, 401);
      if (!this.botCan(MANAGE_CHANNELS, 'channels')) return denied();
      const c = this.channels.get(m[1]!);
      if (!c) return json({ message: 'Unknown Channel', code: 10003 }, 404);
      if (method === 'DELETE') {
        this.channels.delete(c.id);
        for (const o of this.channels.values()) if (o.parentId === c.id) o.parentId = null;
        log();
        return json({ id: c.id });
      }
      const b = body();
      if (typeof b.name === 'string') c.name = b.name;
      if ('topic' in b) c.topic = (b.topic as string | null) ?? null;
      if ('parent_id' in b) c.parentId = (b.parent_id as string | null) ?? null;
      if (typeof b.nsfw === 'boolean') c.nsfw = b.nsfw;
      if (typeof b.rate_limit_per_user === 'number') c.slowmode = b.rate_limit_per_user;
      if (typeof b.user_limit === 'number') c.userLimit = b.user_limit;
      if (Array.isArray(b.permission_overwrites)) c.overwrites = b.permission_overwrites;
      log();
      return json({ id: c.id, name: c.name });
    }
    m = /^\/channels\/(\d+)\/permissions\/(\d+)$/.exec(path);
    if (m && (method === 'PUT' || method === 'DELETE')) {
      if (!bot) return json({ message: '401: Unauthorized', code: 0 }, 401);
      if (!this.botCan(MANAGE_ROLES, 'roles')) return denied();
      const c = this.channels.get(m[1]!);
      if (!c) return json({ message: 'Unknown Channel', code: 10003 }, 404);
      c.overwrites = c.overwrites.filter((o) => o.id !== m[2]);
      if (method === 'PUT') {
        const b = body();
        c.overwrites.push({ id: m[2]!, type: b.type === 1 ? 1 : 0, allow: str(b.allow, '0'), deny: str(b.deny, '0') });
      }
      log();
      return new Response(null, { status: 204 });
    }
    return null;
  }

  private route = (input: string | URL | Request, init?: RequestInit): Response => {
    const url = new URL(typeof input === 'string' ? input : input instanceof URL ? input.toString() : input.url);
    const method = init?.method ?? 'GET';
    const headers = new Headers(init?.headers);
    const auth = headers.get('authorization');
    const path = url.pathname.replace(/^\/api\/v\d+/, '') + url.search;
    this.calls.push({ method, path, auth });
    if (this.down) throw new TypeError('fetch failed');
    if (this.forceStatus) return json({ message: 'forced' }, this.forceStatus);

    if (path === '/oauth2/token' && method === 'POST') {
      const form = new URLSearchParams(bodyText(init));
      if (this.oauthClient && (form.get('client_id') !== this.oauthClient.id || form.get('client_secret') !== this.oauthClient.secret)) {
        return json({ error: 'invalid_client' }, 401);
      }
      const userId = this.codes.get(form.get('code') ?? '');
      if (!userId || form.get('client_secret') === null) return json({ error: 'invalid_grant' }, 400);
      this.codes.delete(form.get('code')!); // un code est à usage unique
      const token = `access-${++this.seq}`;
      this.tokens.set(token, userId);
      return json({ access_token: token, token_type: 'Bearer', expires_in: 604800, scope: 'identify guilds.members.read' });
    }
    if (path === '/oauth2/token/revoke' && method === 'POST') {
      this.revoked.push(new URLSearchParams(bodyText(init)).get('token') ?? '');
      return json({});
    }

    if (path === '/gateway') return json({ url: 'wss://gateway.discord.test' });
    const botOk = auth?.startsWith('Bot ') && (this.botToken === null || auth.slice(4) === this.botToken);
    if (auth?.startsWith('Bot ') && !botOk) return json({ message: '401: Unauthorized', code: 0 }, 401);
    if (path === '/oauth2/applications/@me' && botOk) return json(this.application);
    if (path === '/users/@me' && botOk) return json({ id: this.application.id, username: 'rob-run-bot', bot: true });
    if (path === '/users/@me/channels' && method === 'POST' && botOk) {
      if (this.dmOpenError) return json({ message: 'Error', code: this.dmOpenError.code ?? 0 }, this.dmOpenError.status);
      const body = JSON.parse(bodyText(init) || '{}') as { recipient_id?: unknown };
      const rid = body.recipient_id;
      if (typeof rid !== 'string' || !/^\d{17,20}$/.test(rid)) return json({ message: 'Invalid Form Body', code: 50035 }, 400);
      if (this.dmClosed.has(rid)) return json({ message: 'Cannot send messages to this user', code: 50007 }, 403);
      let ch = this.dmChannels.get(rid);
      if (!ch) {
        ch = String(900000000000000000n + BigInt(this.dmChannels.size + 1));
        this.dmChannels.set(rid, ch);
      }
      return json({ id: ch, type: 1 });
    }
    const guildMatch = /^\/guilds\/(\d+)$/.exec(path);
    if (guildMatch && botOk) {
      if (guildMatch[1] !== GUILD_ID || !this.botInGuild) return json({ message: 'Missing Access', code: 50001 }, 403);
      return json({ id: GUILD_ID, name: 'Serveur de test', ...(this.guildOwnerId ? { owner_id: this.guildOwnerId } : {}) });
    }

    const bearer = auth?.startsWith('Bearer ') ? this.tokens.get(auth.slice(7)) : undefined;
    if (path === '/users/@me') {
      if (!bearer) return json({ message: '401: Unauthorized', code: 0 }, 401);
      return json(this.userOf(this.members.get(bearer), bearer));
    }
    let m = /^\/users\/@me\/guilds\/(\d+)\/member$/.exec(path);
    if (m) {
      if (!bearer) return json({ message: '401: Unauthorized', code: 0 }, 401);
      const member = this.members.get(bearer);
      if (m[1] !== GUILD_ID || !member) return json({ message: 'Unknown Member', code: 10007 }, 404);
      return json({ user: this.userOf(member, bearer), roles: member.roles, nick: null, joined_at: member.joined_at });
    }

    const bot = auth?.startsWith('Bot ');
    m = /^\/guilds\/(\d+)\/members\/(\d+)$/.exec(path);
    if (m && (method === 'PATCH' || method === 'DELETE')) {
      if (!bot) return json({ message: '401: Unauthorized', code: 0 }, 401);
      // Déplacement / déconnexion vocale (PATCH { channel_id }) : droit MOVE_MEMBERS du bot, aucun effet de modération.
      if (method === 'PATCH' && Object.prototype.hasOwnProperty.call(JSON.parse(bodyText(init) || '{}'), 'channel_id')) {
        if (!(this.botGuildPerms() & (1n << 24n))) return json({ message: 'Missing Permissions', code: 50013 }, 403);
        if (!this.members.has(m[2]!)) return json({ message: 'Unknown Member', code: 10007 }, 404);
        this.voiceMoves.push({ targetId: m[2]!, channelId: (JSON.parse(bodyText(init)) as { channel_id: string | null }).channel_id });
        return new Response(null, { status: 204 });
      }
      const refused = this.moderationGuard(m[2]!, method === 'PATCH' ? 'timeout' : 'kick');
      if (refused) return refused;
      const target = this.members.get(m[2]!);
      if (!target) return json({ message: 'Unknown Member', code: 10007 }, 404);
      const reason = this.auditReason(headers);
      if (method === 'PATCH') {
        const body = JSON.parse(bodyText(init) || '{}') as { communication_disabled_until?: string | null };
        const until = body.communication_disabled_until ?? null;
        if (until && new Date(until).getTime() - Date.now() > 28 * 86_400_000)
          return json({ message: 'Invalid Form Body', code: 50035 }, 400);
        target.timeoutUntil = until;
        this.moderationLog.push({ action: 'timeout', targetId: target.id, reason, until });
        this.auditEntries.push({
          id: String(800000000000000000n + BigInt(++this.seq)),
          action_type: 24,
          user_id: this.application.id,
          target_id: target.id,
          reason,
        });
        return json({ user: this.userOf(target, target.id), roles: target.roles, communication_disabled_until: until });
      }
      this.members.delete(target.id);
      this.moderationLog.push({ action: 'kick', targetId: target.id, reason });
      this.auditEntries.push({
        id: String(800000000000000000n + BigInt(++this.seq)),
        action_type: 20,
        user_id: this.application.id,
        target_id: target.id,
        reason,
      });
      return new Response(null, { status: 204 });
    }
    if (m) {
      if (!bot) return json({ message: '401: Unauthorized', code: 0 }, 401);
      if (m[2] === this.application.id && !this.members.has(m[2]))
        return json({ user: { id: m[2], username: 'rob-run-bot', bot: true }, roles: this.botRoles });
      const member = this.members.get(m[2]!);
      if (!member) return json({ message: 'Unknown Member', code: 10007 }, 404);
      return json({
        user: this.userOf(member, member.id),
        roles: member.roles,
        joined_at: member.joined_at,
        communication_disabled_until: member.timeoutUntil ?? null,
      });
    }
    m = /^\/guilds\/(\d+)\/members\?/.exec(path);
    if (m) {
      if (!bot) return json({ message: '401: Unauthorized', code: 0 }, 401);
      const after = BigInt(url.searchParams.get('after') ?? '0');
      const limit = Number(url.searchParams.get('limit') ?? 1000);
      const list = [...this.members.values()]
        .filter((x) => BigInt(x.id) > after)
        .sort((a, b) => (BigInt(a.id) < BigInt(b.id) ? -1 : 1))
        .slice(0, limit);
      return json(list.map((x) => ({ user: this.userOf(x, x.id), roles: x.roles, joined_at: x.joined_at })));
    }
    m = /^\/applications\/(\d+)\/guilds\/(\d+)\/commands$/.exec(path);
    if (m) {
      if (!bot) return json({ message: '401: Unauthorized', code: 0 }, 401);
      if (this.commandsStatus) return json({ message: 'Missing Access', code: 50001 }, this.commandsStatus);
      if (method === 'PUT') {
        const list = JSON.parse(bodyText(init) || '[]') as { name: string }[];
        this.guildCommands = list.map((c, i) => ({ ...c, id: `55000000000000${String(i).padStart(4, '0')}` }));
      }
      return json(this.guildCommands);
    }
    const managed = this.routeManager(method, path, headers, init, bot === true);
    if (managed) return managed;
    m = /^\/guilds\/(\d+)\/roles$/.exec(path);
    if (m) {
      if (!bot) return json({ message: '401: Unauthorized', code: 0 }, 401);
      return json([
        {
          id: GUILD_ID,
          name: '@everyone',
          color: 0,
          position: 0,
          managed: false,
          permissions: this.everyonePermissions,
          mentionable: false,
        },
        ...this.roles.values(),
      ]);
    }
    m = /^\/guilds\/(\d+)\/channels$/.exec(path);
    if (m && method === 'GET') {
      if (!bot) return json({ message: '401: Unauthorized', code: 0 }, 401);
      return json(
        [...this.channels.values()]
          .map((c) => ({
            id: c.id,
            name: c.name,
            type: c.type,
            position: c.position,
            parent_id: c.parentId ?? null,
            topic: c.topic ?? null,
            permission_overwrites: c.overwrites,
            nsfw: c.nsfw === true,
            rate_limit_per_user: c.slowmode ?? 0,
            user_limit: c.userLimit ?? 0,
            bitrate: c.bitrate ?? 64000,
          }))
          .filter((c) => ![10, 11, 12].includes(c.type)),
      );
    }
    m = /^\/guilds\/(\d+)\/threads\/active$/.exec(path);
    if (m && method === 'GET') {
      if (!bot) return json({ message: '401: Unauthorized', code: 0 }, 401);
      return json({
        threads: [...this.channels.values()]
          .filter((c) => [10, 11, 12].includes(c.type) && !c.archived)
          .map((c) => ({
            id: c.id,
            name: c.name,
            type: c.type,
            position: c.position,
            parent_id: c.parentId ?? null,
            thread_metadata: { archived: false, locked: c.locked === true },
          })),
      });
    }
    m = /^\/guilds\/(\d+)\/bans\/(\d+)$/.exec(path);
    if (m && (method === 'PUT' || method === 'DELETE')) {
      if (!bot) return json({ message: '401: Unauthorized', code: 0 }, 401);
      const reason = this.auditReason(headers);
      if (method === 'PUT') {
        const refused = this.moderationGuard(m[2]!, 'ban');
        if (refused) return refused;
        this.bans.set(m[2]!, { reason });
        this.members.delete(m[2]!);
        this.moderationLog.push({ action: 'ban', targetId: m[2]!, reason });
        this.auditEntries.push({
          id: String(800000000000000000n + BigInt(++this.seq)),
          action_type: 22,
          user_id: this.application.id,
          target_id: m[2]!,
          reason,
        });
        return new Response(null, { status: 204 });
      }
      if (this.denyBotGuildPerms.has('ban') || !(this.botGuildPerms() & (1n << 2n)))
        return json({ message: 'Missing Permissions', code: 50013 }, 403);
      if (!this.bans.delete(m[2]!)) return json({ message: 'Unknown Ban', code: 10026 }, 404);
      this.moderationLog.push({ action: 'unban', targetId: m[2]!, reason });
      this.auditEntries.push({
        id: String(800000000000000000n + BigInt(++this.seq)),
        action_type: 23,
        user_id: this.application.id,
        target_id: m[2]!,
        reason,
      });
      return new Response(null, { status: 204 });
    }
    m = /^\/guilds\/(\d+)\/audit-logs(?:\?.*)?$/.exec(path);
    if (m && method === 'GET') {
      if (!bot) return json({ message: '401: Unauthorized', code: 0 }, 401);
      if (this.denyBotGuildPerms.has('audit') || !(this.botGuildPerms() & (1n << 7n)))
        return json({ message: 'Missing Permissions', code: 50013 }, 403);
      const type = url.searchParams.get('action_type');
      const list = this.auditEntries
        .filter((e) => type === null || String(e.action_type) === type)
        .slice(-Number(url.searchParams.get('limit') ?? 50))
        .reverse();
      return json({ audit_log_entries: list });
    }
    m = /^\/channels\/(\d+)\/messages\/pins(?:\/(\d+))?(?:\?.*)?$/.exec(path);
    if (m) {
      if (!bot) return json({ message: '401: Unauthorized', code: 0 }, 401);
      const channelId = m[1]!;
      if (!this.channels.has(channelId)) return json({ message: 'Unknown Channel', code: 10003 }, 404);
      const forced = this.channelWriteErrors.get(channelId);
      if (forced && method !== 'GET') return json({ message: 'Missing Permissions', code: forced.code }, forced.status);
      if (method === 'GET' && !m[2]) {
        const items = this.messagesIn(channelId)
          .filter((x) => x.pinned)
          .map((x) => ({ pinned_at: x.pinnedAt ?? new Date().toISOString(), message: this.messageJson(x) }));
        return json({ items, has_more: false });
      }
      const msg = m[2] ? this.messages.get(m[2]) : undefined;
      if (msg?.channelId !== channelId) return json({ message: 'Unknown Message', code: 10008 }, 404);
      if (method === 'PUT') {
        if (!msg.pinned && this.messagesIn(channelId).filter((x) => x.pinned).length >= 50)
          return json({ message: 'Maximum number of pins reached (50)', code: 30003 }, 400);
        msg.pinned = true;
        msg.pinnedAt = new Date().toISOString();
        return new Response(null, { status: 204 });
      }
      if (method === 'DELETE') {
        msg.pinned = false;
        return new Response(null, { status: 204 });
      }
    }
    m = /^\/channels\/(\d+)\/messages\/(\d+)\/reactions\/([^/]+)\/@me$/.exec(path);
    if (m && (method === 'PUT' || method === 'DELETE')) {
      if (!bot) return json({ message: '401: Unauthorized', code: 0 }, 401);
      const forced = this.channelWriteErrors.get(m[1]!);
      if (forced) return json({ message: 'Missing Permissions', code: forced.code }, forced.status);
      const msg = this.messages.get(m[2]!);
      if (!msg || msg.channelId !== m[1]) return json({ message: 'Unknown Message', code: 10008 }, 404);
      const raw = decodeURIComponent(m[3]!);
      const [name, id] = raw.includes(':') ? (raw.split(':') as [string, string]) : [raw, null];
      if (id && !this.emojis.some((e) => e.id === id)) return json({ message: 'Unknown Emoji', code: 10014 }, 404);
      const list = (msg.reactionList ??= []);
      const found = list.find((r) => r.emoji.name === name && r.emoji.id === id);
      if (method === 'PUT') {
        if (!found) list.push({ emoji: { id, name }, count: 1, me: true });
        else if (!found.me) {
          found.me = true;
          found.count++;
        }
      } else if (found?.me) {
        found.me = false;
        found.count--;
        if (found.count <= 0) list.splice(list.indexOf(found), 1);
      }
      return new Response(null, { status: 204 });
    }
    m = /^\/guilds\/(\d+)\/emojis$/.exec(path);
    if (m && method === 'GET') {
      if (!bot) return json({ message: '401: Unauthorized', code: 0 }, 401);
      return json(this.emojis);
    }
    m = /^\/channels\/(\d+)\/messages(?:\/(\d+))?(?:\?.*)?$/.exec(path);
    if (m) {
      if (!bot) return json({ message: '401: Unauthorized', code: 0 }, 401);
      const channelId = m[1]!;
      if (!this.channels.has(channelId) && ![...this.dmChannels.values()].includes(channelId))
        return json({ message: 'Unknown Channel', code: 10003 }, 404);
      const forced = this.channelWriteErrors.get(channelId);
      if (forced) return json({ message: 'Missing Permissions', code: forced.code }, forced.status);
      if (method === 'GET' && !m[2]) {
        const limit = Math.min(Number(url.searchParams.get('limit') ?? 50) || 50, 100);
        const before = url.searchParams.get('before');
        const after = url.searchParams.get('after');
        let list = this.messagesIn(channelId).sort((a, b) => (BigInt(a.id) < BigInt(b.id) ? -1 : 1));
        if (before) list = list.filter((x) => BigInt(x.id) < BigInt(before));
        if (after) list = list.filter((x) => BigInt(x.id) > BigInt(after));
        // Discord : les plus récents d'abord ; avec `after`, les `limit` premiers messages suivant le repère.
        const page = after ? list.slice(0, limit).reverse() : list.slice(-limit).reverse();
        return json(page.map((x) => this.messageJson(x)));
      }
      if (method === 'GET' && m[2]) {
        const one = this.messages.get(m[2]);
        if (one?.channelId !== channelId) return json({ message: 'Unknown Message', code: 10008 }, 404);
        return json(this.messageJson(one));
      }
      if (method === 'POST' && !m[2]) {
        const form = init?.body instanceof FormData ? init.body : null;
        const body = JSON.parse(
          form ? (typeof form.get('payload_json') === 'string' ? (form.get('payload_json') as string) : '{}') : bodyText(init) || '{}',
        ) as {
          content?: string;
          embeds?: unknown[];
          allowed_mentions?: unknown;
          components?: unknown[];
          nonce?: string;
          enforce_nonce?: boolean;
          message_reference?: { message_id: string };
          poll?: unknown;
        } & Record<string, unknown>;
        const uploads = form
          ? [...form.entries()].filter(([k, v]) => k.startsWith('files[') && typeof v !== 'string').map(([, v]) => v as File)
          : [];
        const invalid = validateCreateMessage(body);
        if (invalid) return json(invalid, 400);
        if (body.nonce && body.enforce_nonce) {
          const dup = this.messagesIn(channelId).find((x) => x.nonce === body.nonce);
          if (dup) return json({ id: dup.id, channel_id: channelId });
        }
        const id = String(700000000000000000n + BigInt(++this.msgSeq));
        this.messages.set(id, {
          id,
          channelId,
          nonce: body.nonce ?? null,
          content: body.content,
          embeds: body.embeds ?? [],
          allowed_mentions: body.allowed_mentions,
          ...(body.components ? { components: body.components } : {}),
          ...(body.poll ? { poll: body.poll as Record<string, unknown> } : {}),
          edits: 0,
          timestamp: new Date(Date.UTC(2026, 11, 26, 10, 0, this.msgSeq)).toISOString(),
          ...(body.message_reference?.message_id ? { replyTo: body.message_reference.message_id } : {}),
          ...(uploads.length
            ? {
                attachments: uploads.map((f, i) => ({
                  id: `${id}${i}`,
                  filename: f.name,
                  url: `https://cdn.discordapp.com/attachments/${channelId}/${id}/${f.name}`,
                  content_type: f.type,
                  size: f.size,
                })),
              }
            : {}),
        });
        return json({ id, channel_id: channelId });
      }
      const msg = m[2] ? this.messages.get(m[2]) : undefined;
      if (msg?.channelId !== channelId) return json({ message: 'Unknown Message', code: 10008 }, 404);
      if (method === 'PATCH') {
        const body = JSON.parse(bodyText(init) || '{}') as {
          content?: string;
          embeds?: unknown[];
          allowed_mentions?: unknown;
          components?: unknown[];
        };
        msg.content = body.content ?? msg.content;
        if (body.components) msg.components = body.components;
        msg.embeds = body.embeds ?? msg.embeds;
        msg.allowed_mentions = body.allowed_mentions ?? msg.allowed_mentions;
        msg.edits++;
        return json({ id: msg.id, channel_id: channelId });
      }
      if (method === 'DELETE') {
        this.moderationLog.push({
          action: 'delete_message',
          targetId: msg.authorId ?? this.application.id,
          reason: this.auditReason(headers),
        });
        this.messages.delete(msg.id);
        return new Response(null, { status: 204 });
      }
    }
    return json({ message: 'Not Found', code: 0 }, 404);
  };
}

function json(body: unknown, status = 200, headers: Record<string, string> = {}): Response {
  return new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json', ...headers } });
}

function bodyText(init: RequestInit | undefined): string {
  const body = init?.body;
  return typeof body === 'string' ? body : body instanceof URLSearchParams ? body.toString() : '';
}

/**
 * Contraintes de « Create Message » de l'API Discord réelle (https://docs.discord.com/developers/resources/message#create-message) :
 * un dépassement renvoie HTTP 400, code 50035 « Invalid Form Body » et l'arbre `errors` (chemin → `_errors`). Écrit indépendamment
 * du code de production : le faux Discord doit refuser ce que Discord refuserait.
 */
function validateCreateMessage(body: Record<string, unknown>): { code: number; message: string; errors: Record<string, unknown> } | null {
  const errors: Record<string, unknown> = {};
  const put = (path: string[], code: string, message: string) => {
    let node = errors;
    for (const key of path) node = (node[key] ??= {}) as Record<string, unknown>;
    ((node._errors ??= []) as unknown[]).push({ code, message });
  };
  const len = (v: unknown) => (typeof v === 'string' ? Array.from(v).length : 0);
  const max = (path: string[], v: unknown, n: number) => {
    if (len(v) > n) put(path, 'BASE_TYPE_MAX_LENGTH', `Must be ${n} or fewer in length.`);
  };
  const nonce = body.nonce;
  if (typeof nonce === 'string' && nonce.length > 25) put(['nonce'], 'BASE_TYPE_MAX_LENGTH', 'Must be 25 or fewer in length.');
  max(['content'], body.content, 2000);
  const embeds = Array.isArray(body.embeds) ? (body.embeds as Record<string, unknown>[]) : [];
  if (embeds.length > 10) put(['embeds'], 'BASE_TYPE_MAX_LENGTH', 'Must be 10 or fewer in length.');
  const poll = body.poll as { question?: { text?: unknown }; answers?: unknown[]; duration?: unknown } | undefined;
  if (poll) {
    max(['poll', 'question', 'text'], poll.question?.text, 300);
    if (len(poll.question?.text) === 0) put(['poll', 'question', 'text'], 'BASE_TYPE_REQUIRED', 'This field is required');
    const answers = Array.isArray(poll.answers) ? (poll.answers as { poll_media?: { text?: unknown } }[]) : [];
    if (answers.length < 1 || answers.length > 10) put(['poll', 'answers'], 'BASE_TYPE_BAD_LENGTH', 'Must be between 1 and 10 in length.');
    answers.forEach((a, i) => max(['poll', 'answers', String(i), 'poll_media', 'text'], a.poll_media?.text, 55));
    if (typeof poll.duration !== 'number' || poll.duration < 1 || poll.duration > 768)
      put(['poll', 'duration'], 'NUMBER_TYPE_MAX', 'Must be between 1 and 768.');
  }
  if (body.content === undefined && embeds.length === 0 && !Array.isArray(body.components) && !poll) {
    put(['content'], 'BASE_TYPE_REQUIRED', 'Cannot send an empty message');
  }
  let total = 0;
  embeds.forEach((e, i) => {
    const at = (...p: string[]) => ['embeds', String(i), ...p];
    max(at('title'), e.title, 256);
    max(at('description'), e.description, 4096);
    total += len(e.title) + len(e.description);
    const footer = e.footer as { text?: unknown } | undefined;
    const author = e.author as { name?: unknown } | undefined;
    if (footer) {
      max(at('footer', 'text'), footer.text, 2048);
      total += len(footer.text);
    }
    if (author) {
      max(at('author', 'name'), author.name, 256);
      total += len(author.name);
    }
    const fields = Array.isArray(e.fields) ? (e.fields as { name?: unknown; value?: unknown }[]) : [];
    if (fields.length > 25) put(at('fields'), 'BASE_TYPE_MAX_LENGTH', 'Must be 25 or fewer in length.');
    fields.forEach((f, j) => {
      if (len(f.name) === 0) put(at('fields', String(j), 'name'), 'BASE_TYPE_REQUIRED', 'This field is required');
      if (len(f.value) === 0) put(at('fields', String(j), 'value'), 'BASE_TYPE_REQUIRED', 'This field is required');
      max(at('fields', String(j), 'name'), f.name, 256);
      max(at('fields', String(j), 'value'), f.value, 1024);
      total += len(f.name) + len(f.value);
    });
  });
  if (total > 6000) put(['embeds'], 'MAX_EMBED_SIZE_EXCEEDED', 'Embed size exceeds maximum size of 6000');
  // Boutons (phase 11) : au plus 5 rangées de 5 boutons ; un bouton lien (style 5) porte une URL https et jamais de custom_id ; les autres un custom_id.
  const rows = Array.isArray(body.components) ? (body.components as { type?: unknown; components?: unknown[] }[]) : [];
  if (rows.length > 5) put(['components'], 'BASE_TYPE_MAX_LENGTH', 'Must be 5 or fewer in length.');
  rows.forEach((row, ri) => {
    const buttons = (Array.isArray(row.components) ? row.components : []) as {
      style?: unknown;
      label?: unknown;
      url?: unknown;
      custom_id?: unknown;
    }[];
    if (buttons.length > 5) put(['components', String(ri), 'components'], 'BASE_TYPE_MAX_LENGTH', 'Must be 5 or fewer in length.');
    buttons.forEach((b, bi) => {
      const at = ['components', String(ri), 'components', String(bi)];
      max([...at, 'label'], b.label, 80);
      if (b.style === 5) {
        if (typeof b.url !== 'string' || !/^https?:\/\//.test(b.url))
          put([...at, 'url'], 'BUTTON_COMPONENT_INVALID_URL', 'Not a well formed URL.');
        if (b.custom_id !== undefined)
          put([...at, 'custom_id'], 'BUTTON_COMPONENT_CUSTOM_ID_NOT_ALLOWED', 'Link buttons cannot have a custom_id.');
      } else if (typeof b.custom_id !== 'string' || b.custom_id.length === 0 || b.custom_id.length > 100) {
        put([...at, 'custom_id'], 'BASE_TYPE_REQUIRED', 'This field is required');
      }
    });
  });
  const mentions = body.allowed_mentions as { roles?: unknown[]; users?: unknown[] } | undefined;
  if (mentions?.roles && mentions.roles.length > 100)
    put(['allowed_mentions', 'roles'], 'BASE_TYPE_MAX_LENGTH', 'Must be 100 or fewer in length.');
  if (mentions?.users && mentions.users.length > 100)
    put(['allowed_mentions', 'users'], 'BASE_TYPE_MAX_LENGTH', 'Must be 100 or fewer in length.');
  return Object.keys(errors).length ? { code: 50035, message: 'Invalid Form Body', errors } : null;
}
