import {
  FINANCE_MANAGER_PERMISSIONS,
  FINANCE_READER_PERMISSIONS,
  FINANCE_ROLES,
  RECRUIT_ROLE,
  recordContribution,
  type CommandEnv,
} from '@robrun/core';
import {
  handleButtonInteraction,
  handleCommandInteraction,
  type ButtonInteractionLike,
  type CommandInteractionLike,
} from '../../bot/src/commands/handler';
import type { ReplyPayload } from '../../bot/src/commands/embeds';
import { GUILD_ID, OWNER_ID } from '../../../test-support/fake-discord';
import { botPrisma } from '../../../test-support/db';
import { silentLogger } from '../../../test-support/noop';
import { setupPhase3, type Env } from './phase3-helpers';

export const CAPITAINE = FINANCE_ROLES[0].id;
export const OFFICIER = FINANCE_ROLES[1].id;
export const RECRUE = RECRUIT_ROLE.id;
export { GUILD_ID, OWNER_ID };

export interface Ctx {
  env: Env;
  /** `ownerDiscordId` : identifiant du premier administrateur principal, pour les tests (la configuration réelle porte une LISTE). */
  cmd: CommandEnv & { ownerDiscordId: string };
}

/**
 * Faux serveur Discord en mémoire + PostgreSQL réel. Les trois rôles RÉELS (Capitaine, Officier, Recrue) sont placés sur le faux
 * serveur avec leurs permissions fixes de la phase 3 / 3.1 (exactement ce que le panneau d'administration leur applique).
 */
export async function setupCommands(over: { siteUrl?: string | null } = {}): Promise<Ctx> {
  const env = await setupPhase3();
  const owner = env.deps.prisma;
  const roles = [
    { id: CAPITAINE, name: 'Capitaine', position: 30, perms: FINANCE_MANAGER_PERMISSIONS },
    { id: OFFICIER, name: 'Officier', position: 35, perms: FINANCE_MANAGER_PERMISSIONS },
    { id: RECRUE, name: 'Recrue', position: 10, perms: FINANCE_READER_PERMISSIONS },
  ];
  for (const r of roles) {
    env.fake.addRole(r.id, r.name, r.position);
    await owner.discordRole.create({ data: { id: r.id, name: r.name, position: r.position } });
    await owner.rolePermission.createMany({ data: r.perms.map((permission) => ({ roleId: r.id, permission })) });
  }
  const cmd: CommandEnv & { ownerDiscordId: string } = {
    // Sous le VRAI rôle PostgreSQL du bot quand TEST_BOT_DATABASE_URL est défini (sinon propriétaire de test) : une commande qui exigerait
    // un droit que le bot n'a pas échoue ici et non en production.
    prisma: botPrisma(),
    discord: env.deps.discord,
    guildId: GUILD_ID,
    ownerDiscordIds: [OWNER_ID],
    ownerDiscordId: OWNER_ID,
    access: { permissionsMaxAgeSeconds: env.config.permissionsMaxAgeSeconds, sensitiveMaxAgeSeconds: env.config.sensitiveMaxAgeSeconds },
    siteUrl: over.siteUrl === undefined ? 'https://clan.example' : over.siteUrl,
    logger: silentLogger,
    now: env.deps.now,
  };
  return { env, cmd };
}

let counter = 0;
/** Membre présent sur le faux Discord ET connu de la base (comme après une synchronisation du bot). */
export async function person(c: Ctx, name: string, roles: string[], extra: { inGuild?: boolean } = {}) {
  const id = `83000000000${String(++counter).padStart(7, '0')}`;
  c.env.fake.addMember({ id, username: name, roles, global_name: name });
  await c.env.deps.prisma.user.create({
    data: {
      discordId: id,
      username: name,
      globalName: name,
      inGuild: extra.inGuild ?? true,
      roleIds: roles,
      rolesVerifiedAt: c.env.deps.now(),
    },
  });
  return { id, name };
}

let seq = 0;
export const snowflake = () => `9${String(++seq).padStart(17, '0')}`;

export class FakeSlash implements CommandInteractionLike {
  deferred = 0;
  edits: ReplyPayload[] = [];
  follows: ReplyPayload[] = [];
  guildId: string | null = GUILD_ID;
  readonly id = snowflake();
  readonly user: { id: string; bot: boolean };
  option: CommandInteractionLike['option'];

  constructor(
    public commandName: string,
    userId: string,
    private opts: Record<string, string | number | boolean | { id: string; bot: boolean }> = {},
  ) {
    this.user = { id: userId, bot: false };
    this.option = {
      user: (n) => {
        const v = this.opts[n];
        if (v === undefined) return null;
        return typeof v === 'object' ? v : { id: String(v), bot: false };
      },
      string: (n) => (typeof this.opts[n] === 'string' ? this.opts[n] : null),
      integer: (n) => (typeof this.opts[n] === 'number' ? this.opts[n] : null),
      boolean: (n) => (typeof this.opts[n] === 'boolean' ? this.opts[n] : null),
      subcommand: () => (typeof this.opts.__sub === 'string' ? this.opts.__sub : null),
      role: (n) => (typeof this.opts[n] === 'string' ? this.opts[n] : null),
      channel: (n) => (typeof this.opts[n] === 'string' ? this.opts[n] : null),
    };
  }
  deferReply = () => {
    this.deferred++;
    return Promise.resolve();
  };
  editReply = (p: ReplyPayload) => {
    this.edits.push(p);
    return Promise.resolve();
  };
  followUp = (p: ReplyPayload) => {
    this.follows.push(p);
    return Promise.resolve();
  };
  get last(): ReplyPayload {
    const l = this.edits.at(-1);
    if (!l) throw new Error('aucune réponse');
    return l;
  }
  get text(): string {
    return JSON.stringify(this.last);
  }
  /** Identifiant (customId) d'un bouton de la dernière réponse. */
  button(kind: 'ok' | 'no'): string | undefined {
    return this.last.components.flatMap((r) => r.components).find((b) => b.custom_id?.startsWith(`rr:${kind}:`))?.custom_id;
  }
}

export class FakeButton implements ButtonInteractionLike {
  deferred = 0;
  edits: ReplyPayload[] = [];
  privates: ReplyPayload[] = [];
  guildId: string | null = GUILD_ID;
  readonly id = snowflake();
  readonly user: { id: string; bot: boolean };
  constructor(
    public customId: string,
    userId: string,
  ) {
    this.user = { id: userId, bot: false };
  }
  deferUpdate = () => {
    this.deferred++;
    return Promise.resolve();
  };
  editReply = (p: ReplyPayload) => {
    this.edits.push(p);
    return Promise.resolve();
  };
  followUpPrivate = (p: ReplyPayload) => {
    this.privates.push(p);
    return Promise.resolve();
  };
  get text(): string {
    return JSON.stringify(this.edits.at(-1) ?? this.privates.at(-1) ?? null);
  }
}

export async function slash(c: Ctx, name: string, userId: string, opts: ConstructorParameters<typeof FakeSlash>[2] = {}) {
  const i = new FakeSlash(name, userId, opts);
  await handleCommandInteraction(c.cmd, i);
  return i;
}

export async function click(c: Ctx, customId: string | undefined, userId: string) {
  if (!customId) throw new Error('bouton absent');
  const b = new FakeButton(customId, userId);
  await handleButtonInteraction(c.cmd, b);
  return b;
}

/** Données financières de départ, écrites par la MÊME fonction que le site (`recordContribution`). */
export async function seed(c: Ctx, memberId: string, kind: 'CONTRIBUTION' | 'EXPENSE', amount: string, comment: string | null = null) {
  const r = await recordContribution(c.env.deps.prisma, {
    actor: { discordId: '830000000000999999', username: 'Seed' },
    memberDiscordId: memberId,
    kind,
    input: { amount, contributedAt: new Date(c.env.deps.now().getTime() - 86_400_000), comment },
    idempotencyKey: `seed-${Math.random().toString(36).slice(2)}-${++seq}-abcdef`,
    now: c.env.deps.now(),
  });
  if (!r.ok) throw new Error(`seed impossible: ${JSON.stringify(r)}`);
  return r.contribution;
}
