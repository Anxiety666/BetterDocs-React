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
}
export interface FakeRole {
  id: string;
  name: string;
  color: number;
  position: number;
  managed: boolean;
}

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

  addRole(id: string, name: string, position = 1): FakeRole {
    const role = { id, name, color: 0, position, managed: false };
    this.roles.set(id, role);
    return role;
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
      return Promise.resolve(this.route(input, init));
    } catch (error) {
      return Promise.reject(error instanceof Error ? error : new Error(String(error)));
    }
  };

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
    const guildMatch = /^\/guilds\/(\d+)$/.exec(path);
    if (guildMatch && botOk) {
      if (guildMatch[1] !== GUILD_ID || !this.botInGuild) return json({ message: 'Missing Access', code: 50001 }, 403);
      return json({ id: GUILD_ID, name: 'Serveur de test' });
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
    if (m) {
      if (!bot) return json({ message: '401: Unauthorized', code: 0 }, 401);
      const member = this.members.get(m[2]!);
      if (!member) return json({ message: 'Unknown Member', code: 10007 }, 404);
      return json({ user: this.userOf(member, member.id), roles: member.roles, joined_at: member.joined_at });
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
    m = /^\/guilds\/(\d+)\/roles$/.exec(path);
    if (m) {
      if (!bot) return json({ message: '401: Unauthorized', code: 0 }, 401);
      return json([{ id: GUILD_ID, name: '@everyone', color: 0, position: 0, managed: false }, ...this.roles.values()]);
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
