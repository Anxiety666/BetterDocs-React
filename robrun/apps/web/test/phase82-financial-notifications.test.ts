import { readFileSync, readdirSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { beforeEach, describe, expect, it } from 'vitest';
import {
  cancelContribution,
  correctContribution,
  initializeTreasury,
  processFinancialNotificationQueue,
  recordContribution,
  recordTreasuryEntry,
} from '@robrun/core';
import {
  handleFinancialNotificationQueue,
  handleGetFinancialNotifications,
  handlePutFinancialNotifications,
  handleRetryFinancialNotifications,
  handleTestFinancialNotification,
} from '@/server/handlers/financial-notifications';
import { handleApplyCorrection } from '@/server/handlers/corrections';
import { testPrisma } from '../../../test-support/db';
import { GUILD_ID, OWNER_ID, login, request, type LoginResult } from './helpers';
import { C, member, newKey, setupPhase3, type Env } from './phase3-helpers';

/**
 * PHASE 8.2 — Notifications financières Discord : désactivées par défaut, salons choisis par l'administrateur (jamais codés en dur),
 * file persistante et idempotente, panne Discord sans effet sur l'opération, confidentialité (motif optionnel, mentions neutralisées).
 */
const ADD_CH = '820000000000000001';
const OUT_CH = '820000000000000002';
const NO_PERM_CH = '820000000000000003';
const ROLE_CFG = '710000000000000030'; // admin.access + settings.view + settings.manage
const ROLE_CFG_VIEW = '710000000000000031'; // admin.access + settings.view
const PLAYER = '940000000000000001';
const CAP = { discordId: '830000000000555501', username: 'capitaine' };
const DAY = 86_400_000;
const VIEW = 1n << 10n;
const BOT_BITS = String(VIEW | (1n << 11n) | (1n << 14n));
const ROLE_FIN = '710000000000000040'; // contributions.history.view + treasury.history.view : seuls autorisés à voir les montants

let env: Env;
let owner: LoginResult;
let cfg: LoginResult;
let viewer: LoginResult;
const db = () => testPrisma();
const prisma = () => env.deps.prisma;
const now = () => env.deps.now();
const opt = (s: LoginResult | null, extra: Record<string, unknown> = {}) => ({
  ...(s ? { cookie: s.cookie!, csrf: s.csrf! } : {}),
  ...extra,
});
const body = async <T>(r: Response) => (await r.json()) as T;

const enable = { additions: { enabled: true, channelId: ADD_CH }, withdrawals: { enabled: true, channelId: OUT_CH }, includeReason: false };
const put = (s: LoginResult | null, b: unknown, extra: Record<string, unknown> = {}) =>
  handlePutFinancialNotifications(env.deps, request('/api/admin/financial-notifications', opt(s, { method: 'PUT', body: b, ...extra })));
const getCfg = (s: LoginResult | null) => handleGetFinancialNotifications(env.deps, request('/api/admin/financial-notifications', opt(s)));
const post = (h: typeof handleTestFinancialNotification, s: LoginResult | null, b: unknown) =>
  h(env.deps, request('/api/admin/financial-notifications/x', opt(s, { method: 'POST', body: b })));
const sync = (at: Date = now()) =>
  processFinancialNotificationQueue({
    prisma: prisma(),
    discord: env.deps.discord,
    guildId: GUILD_ID,
    siteUrl: 'https://site.test',
    now: () => at,
  });

interface Embed {
  title: string;
  color: number;
  fields: { name: string; value: string }[];
}
const embedOf = (channelId: string, i = 0) => {
  const m = env.fake.messagesIn(channelId)[i]!;
  return { embed: m.embeds[0] as Embed, mentions: m.allowed_mentions as { parse: unknown[]; roles: unknown[] }, raw: JSON.stringify(m) };
};
const field = (e: Embed, name: string) => e.fields.find((f) => f.name === name)?.value;

async function contribute(amount: string, kind: 'CONTRIBUTION' | 'EXPENSE' = 'CONTRIBUTION', comment: string | null = null) {
  const r = await recordContribution(prisma(), {
    actor: CAP,
    memberDiscordId: PLAYER,
    kind,
    input: { amount, contributedAt: new Date(now().getTime() - DAY), comment },
    idempotencyKey: newKey(),
    now: now(),
  });
  if (!r.ok) throw new Error(JSON.stringify(r));
  return r.contribution;
}
async function initBank() {
  await initializeTreasury(prisma(), {
    actor: CAP,
    amount: '5000',
    effectiveAt: new Date(now().getTime() - 5 * DAY),
    note: 'Montant lu dans le jeu',
    idempotencyKey: newKey(),
    now: now(),
  });
}
async function entry(kind: 'INCOME' | 'EXPENSE', amount: string) {
  const e = await recordTreasuryEntry(prisma(), {
    actor: CAP,
    kind,
    categoryId:
      kind === 'INCOME'
        ? 'tcat-recettes'
        : (await db().treasuryCategory.findFirstOrThrow({ where: { direction: 'OUT', active: true } })).id,
    input: { amount, occurredAt: new Date(now().getTime() - DAY), comment: null },
    idempotencyKey: newKey(),
    now: now(),
  });
  if (!e.ok) throw new Error(JSON.stringify(e));
  return e.entry;
}
const rows = () => db().financialNotification.findMany({ orderBy: { createdAt: 'asc' } });

beforeEach(async () => {
  env = await setupPhase3();
  env.fake.addMember({ id: OWNER_ID, username: 'fondateur', roles: [] });
  await db().user.create({ data: { discordId: PLAYER, username: 'joueur', inGuild: true, roleIds: [], rolesVerifiedAt: now() } });
  for (const [id, perms] of [
    [ROLE_CFG, ['admin.access', 'settings.view', 'settings.manage']],
    [ROLE_CFG_VIEW, ['admin.access', 'settings.view']],
  ] as const) {
    env.fake.addRole(id, `Rôle ${id.slice(-2)}`, 20);
    await db().discordRole.create({ data: { id, name: `Rôle ${id.slice(-2)}`, position: 20 } });
    await db().rolePermission.createMany({ data: perms.map((permission) => ({ roleId: id, permission })) });
  }
  env.fake.addRole(ROLE_FIN, 'Finances', 20);
  await db().discordRole.create({ data: { id: ROLE_FIN, name: 'Finances', position: 20 } });
  await db().rolePermission.createMany({
    data: ['contributions.history.view', 'treasury.history.view'].map((permission) => ({ roleId: ROLE_FIN, permission })),
  });
  // Salons RÉSERVÉS : @everyone ne les voit pas, seul le rôle « Finances » (et le bot) y accède.
  const reserved = [
    { id: GUILD_ID, type: 0 as const, allow: '0', deny: String(VIEW) },
    { id: ROLE_FIN, type: 0 as const, allow: String(VIEW), deny: '0' },
    { id: env.fake.application.id, type: 1 as const, allow: BOT_BITS, deny: '0' },
  ];
  env.fake.addChannel(ADD_CH, 'ajouts-clan', reserved);
  env.fake.addChannel(OUT_CH, 'retraits-clan', reserved);
  // Salon où le bot ne voit rien : @everyone n'a pas « voir le salon » (le bot n'a pas de surcharge).
  env.fake.addChannel(NO_PERM_CH, 'secret', [{ id: GUILD_ID, type: 0, allow: '0', deny: String(VIEW) }]);
  owner = await login(env, OWNER_ID);
  cfg = (await member(env, 'config', [ROLE_CFG])).session;
  viewer = (await member(env, 'lecteur', [ROLE_CFG_VIEW])).session;
});

describe('notifications financières — désactivées par défaut, rien de codé en dur', () => {
  it('sans réglage : aucune file, aucun message ; les salons de référence ne figurent dans aucun code source', async () => {
    await contribute('100');
    await initBank();
    await entry('INCOME', '50');
    expect(await rows()).toHaveLength(0);
    await sync();
    expect(env.fake.messages.size).toBe(0);
    const settings = (await body<{ settings: { additions: { enabled: boolean; channelId: string | null } } }>(await getCfg(cfg))).settings;
    expect(settings.additions).toEqual({ enabled: false, channelId: null });
    // Aucun identifiant de salon de référence dans le code (ni dans les migrations, ni dans le schéma).
    const root = fileURLToPath(new URL('../../../', import.meta.url));
    const roots = ['packages/core/src', 'packages/db/prisma', 'apps/web/src', 'apps/bot/src'].map((r) => join(root, r));
    const hits: string[] = [];
    const walk = (dir: string) => {
      for (const f of readdirSync(dir)) {
        const p = join(dir, f);
        if (statSync(p).isDirectory()) walk(p);
        else if (/\.(ts|tsx|sql|prisma)$/.test(f) && /1579605282151989428|1579605378134712400/.test(readFileSync(p, 'utf8'))) hits.push(p);
      }
    };
    for (const r of roots) walk(r);
    expect(hits).toEqual([]);
  });

  it('activer sans salon est refusé (application et base)', async () => {
    const r = await put(cfg, { ...enable, additions: { enabled: true, channelId: null } });
    expect(r.status).toBe(422);
    await expect(
      db().financialNotificationSettings.create({ data: { id: 'financial', additionsEnabled: true, additionsChannelId: null } }),
    ).rejects.toThrow();
  });
});

describe('notifications financières — configuration', () => {
  it('401 sans connexion, 403 sans droit, lecture seule pour settings.view, CSRF et origine exigés', async () => {
    expect((await getCfg(null)).status).toBe(401);
    const plain = (await member(env, 'simple', [C.MEMBRE])).session;
    expect((await getCfg(plain)).status).toBe(403);
    expect((await getCfg(viewer)).status).toBe(200);
    expect((await body<{ canManage: boolean }>(await getCfg(viewer))).canManage).toBe(false);
    expect((await put(viewer, enable)).status).toBe(403);
    expect((await put(null, enable)).status).toBe(401);
    expect((await put(cfg, enable, { origin: 'https://evil.example' })).status).toBe(403);
    expect(
      (await handlePutFinancialNotifications(env.deps, request('/x', { method: 'PUT', cookie: cfg.cookie!, body: enable }))).status,
    ).toBe(403);
    expect((await put(cfg, { ...enable, extra: 1 })).status).toBe(400);
    expect((await put(cfg, { ...enable, additions: { enabled: true, channelId: 'abc' } })).status).toBe(400);
    expect(await db().financialNotificationSettings.count()).toBe(0);
  });

  it('salons choisis par nom ; salon inconnu ou sans droits du bot refusé ; réglage audité sans montant', async () => {
    const info = await body<{ channels: { id: string; name: string; botCanPost: boolean }[] }>(await getCfg(cfg));
    expect(info.channels.find((c) => c.id === ADD_CH)?.name).toBe('ajouts-clan');
    expect(info.channels.find((c) => c.id === NO_PERM_CH)?.botCanPost).toBe(false);
    expect((await put(cfg, { ...enable, additions: { enabled: true, channelId: NO_PERM_CH } })).status).toBe(409);
    expect((await put(cfg, { ...enable, additions: { enabled: true, channelId: '820000000000009999' } })).status).toBe(409);
    expect((await put(cfg, enable)).status).toBe(200);
    const s = await db().financialNotificationSettings.findUniqueOrThrow({ where: { id: 'financial' } });
    expect(s).toMatchObject({ additionsChannelId: ADD_CH, withdrawalsChannelId: OUT_CH, additionsEnabled: true, includeReason: false });
    const audit = await db().auditLog.findFirstOrThrow({ where: { action: 'finance_notification.settings_set' } });
    expect(JSON.stringify(audit.details)).not.toContain(ADD_CH);
  });

  it('Discord injoignable : toute modification est refusée (503, vérification en direct) et rien n’est écrit', async () => {
    expect((await put(cfg, enable)).status).toBe(200);
    env.fake.down = true;
    expect((await put(cfg, { ...enable, additions: { enabled: true, channelId: OUT_CH } })).status).toBe(503);
    expect((await put(cfg, { ...enable, additions: { enabled: false, channelId: ADD_CH } })).status).toBe(503);
    env.fake.down = false;
    expect((await db().financialNotificationSettings.findUniqueOrThrow({ where: { id: 'financial' } })).additionsChannelId).toBe(ADD_CH);
  });
});

describe('notifications financières — envoi', () => {
  beforeEach(async () => {
    await put(cfg, enable);
    await initBank();
  });

  it('ajout = vert dans le salon des ajouts ; retrait = rouge dans le salon des retraits ; jamais croisés ; un seul message', async () => {
    await contribute('1250');
    await contribute('300', 'EXPENSE');
    await entry('INCOME', '700');
    await entry('EXPENSE', '40');
    expect((await rows()).map((r) => r.channelKind)).toEqual(['ADDITIONS', 'WITHDRAWALS', 'ADDITIONS', 'WITHDRAWALS']);
    await sync();
    await sync();
    expect(env.fake.messagesIn(ADD_CH)).toHaveLength(2);
    expect(env.fake.messagesIn(OUT_CH)).toHaveLength(2);
    const a = embedOf(ADD_CH, 0);
    expect(a.embed.color).toBe(0x2ecc71);
    expect(field(a.embed, 'Joueur')).toBe('joueur');
    expect(field(a.embed, 'Montant')).toContain('1 250');
    expect(field(a.embed, 'Responsable')).toBe('capitaine');
    expect(field(a.embed, 'Session de jeu')).toBeTruthy();
    expect(field(a.embed, 'Référence')).toBeTruthy();
    expect(embedOf(OUT_CH, 0).embed.color).toBe(0xe74c3c);
    expect((await rows()).every((r) => r.status === 'SENT' && r.messageId)).toBe(true);
  });

  it('correction et annulation = orange, avec l’ancien montant ; ajout par correction = orange', async () => {
    const c = await contribute('1000');
    await sync();
    const corrected = await correctContribution(prisma(), {
      actor: CAP,
      contributionId: c.id,
      expectedVersion: 1,
      reason: 'Erreur de saisie',
      now: now(),
      changes: { amount: '900' },
    });
    expect(corrected.ok).toBe(true);
    await cancelContribution(prisma(), { actor: CAP, contributionId: c.id, expectedVersion: 2, reason: 'Doublon constaté', now: now() });
    const added = await handleApplyCorrection(
      env.deps,
      request('/api/corrections', {
        ...opt(owner),
        method: 'POST',
        body: {
          scope: 'MEMBER',
          action: 'ADD',
          memberDiscordId: PLAYER,
          amount: '70',
          occurredAt: new Date(now().getTime() - 3600_000).toISOString(),
          reason: 'Oubli de saisie',
          idempotencyKey: newKey(),
          confirm: true,
        },
      }),
    );
    expect(added.status).toBe(201);
    await sync();
    const msgs = env.fake.messagesIn(ADD_CH).map((m) => m.embeds[0] as Embed);
    expect(msgs).toHaveLength(4);
    expect(msgs[0]!.color).toBe(0x2ecc71);
    expect(msgs.slice(1).every((m) => m.color === 0xe67e22)).toBe(true);
    expect(msgs[1]!.title).toMatch(/^Correction/);
    expect(field(msgs[1]!, 'Ancien montant')).toContain('1 000');
    expect(msgs[2]!.title).toMatch(/^Annulation/);
    expect(msgs[3]!.title).toMatch(/^Ajout par correction/);
  });

  it('opération rejetée ou transaction annulée : aucune notification', async () => {
    const before = (await rows()).length;
    const bad = await recordContribution(prisma(), {
      actor: CAP,
      memberDiscordId: '949999999999999999',
      kind: 'CONTRIBUTION',
      input: { amount: '10', contributedAt: new Date(now().getTime() - DAY), comment: null },
      idempotencyKey: newKey(),
      now: now(),
    });
    expect(bad.ok).toBe(false);
    expect(await rows()).toHaveLength(before);
  });

  it('rejouer la même opération (clé d’idempotence) ne crée pas de seconde notification', async () => {
    const key = newKey();
    const input = { amount: '25', contributedAt: new Date(now().getTime() - DAY), comment: null };
    const mk = () =>
      recordContribution(prisma(), { actor: CAP, memberDiscordId: PLAYER, kind: 'CONTRIBUTION', input, idempotencyKey: key, now: now() });
    await Promise.all([mk(), mk(), mk()]);
    expect(await db().contribution.count()).toBe(1);
    expect(await rows()).toHaveLength(1);
    await sync();
    expect(env.fake.messagesIn(ADD_CH)).toHaveLength(1);
  });

  it('exécutions simultanées de l’envoi : un seul message', async () => {
    await contribute('10');
    await Promise.all([sync(), sync(), sync()]);
    expect(env.fake.messagesIn(ADD_CH)).toHaveLength(1);
  });

  it('réponse de Discord perdue après l’envoi : la relance ne crée pas de doublon (nonce)', async () => {
    await contribute('10');
    env.fake.loseMessageResponses = 1;
    await sync();
    expect(env.fake.messagesIn(ADD_CH)).toHaveLength(1);
    await sync(new Date(now().getTime() + 3600_000));
    expect(env.fake.messagesIn(ADD_CH)).toHaveLength(1);
    expect((await rows())[0]!.status).toBe('SENT');
  });
});

describe('notifications financières — panne et reprise', () => {
  beforeEach(async () => {
    await put(cfg, enable);
    await initBank();
  });

  it('Discord en panne : l’opération reste validée, la notification attend puis part sans doublon', async () => {
    env.fake.down = true;
    const c = await contribute('500');
    await sync();
    expect(await db().contribution.count({ where: { id: c.id, status: 'ACTIVE' } })).toBe(1);
    const r1 = (await rows())[0]!;
    expect(r1.status).toBe('PENDING');
    expect(r1.attempts).toBe(1);
    expect(r1.nextAttemptAt.getTime()).toBeGreaterThan(now().getTime());
    env.fake.down = false;
    await sync(); // trop tôt : rien
    expect(env.fake.messages.size).toBe(0);
    await sync(new Date(now().getTime() + 3600_000));
    await sync(new Date(now().getTime() + 7200_000));
    expect(env.fake.messagesIn(ADD_CH)).toHaveLength(1);
    expect((await rows())[0]!.status).toBe('SENT');
  });

  it('droits manquants : échec avec code stable, liste d’erreurs, relance manuelle ; un envoi réussi n’est jamais rejoué', async () => {
    env.fake.channelWriteErrors.set(ADD_CH, { status: 403, code: 50013 });
    await contribute('500');
    await sync();
    const failed = (await rows())[0]!;
    expect(failed).toMatchObject({ status: 'FAILED', lastError: 'missing_permissions' });
    const list = await body<{
      items: { error: { code: string; label: string } | null; reference: string }[];
      counts: Record<string, number>;
    }>(await handleFinancialNotificationQueue(env.deps, request('/api/admin/financial-notifications/queue?status=FAILED', opt(viewer))));
    expect(list.counts.FAILED).toBe(1);
    expect(list.items[0]!.error?.code).toBe('missing_permissions');
    // Aucun montant exposé : on écarte les champs aléatoires (identifiant, repère) qui peuvent contenir « 500 » par hasard.
    expect(JSON.stringify(list.items.map(({ error }) => ({ error })))).not.toContain('500');
    // Lecture seule : pas de relance.
    expect((await post(handleRetryFinancialNotifications, viewer, {})).status).toBe(403);
    env.fake.channelWriteErrors.clear();
    const retried = await body<{ retried: number }>(await post(handleRetryFinancialNotifications, cfg, { id: failed.id }));
    expect(retried.retried).toBe(1);
    await sync();
    expect(env.fake.messagesIn(ADD_CH)).toHaveLength(1);
    // Relancer un message déjà envoyé : rien.
    expect((await body<{ retried: number }>(await post(handleRetryFinancialNotifications, cfg, { id: failed.id }))).retried).toBe(0);
    await expect(db().financialNotification.update({ where: { id: failed.id }, data: { status: 'PENDING' } })).rejects.toThrow();
    await sync();
    expect(env.fake.messagesIn(ADD_CH)).toHaveLength(1);
  });

  it('salon supprimé : échec « salon introuvable » ; publication désactivée entre-temps : ignorée', async () => {
    await contribute('5');
    env.fake.channels.delete(ADD_CH);
    await sync();
    expect((await rows())[0]!.lastError).toBe('channel_not_found');
    env.fake.addChannel(ADD_CH, 'ajouts-clan');
    await put(cfg, { ...enable, additions: { enabled: false, channelId: ADD_CH } });
    await post(handleRetryFinancialNotifications, cfg, {});
    await sync();
    expect(await rows()).toEqual([expect.objectContaining({ status: 'SKIPPED', lastError: 'disabled' })]);
    expect(env.fake.messages.size).toBe(0);
  });

  it('la file ne se supprime pas et ses colonnes d’identité ne changent pas', async () => {
    await contribute('5');
    const r = (await rows())[0]!;
    await expect(db().financialNotification.delete({ where: { id: r.id } })).rejects.toThrow();
    await expect(db().financialNotification.update({ where: { id: r.id }, data: { sourceId: 'autre' } })).rejects.toThrow();
  });
});

describe('notifications financières — confidentialité', () => {
  beforeEach(async () => {
    await initBank();
  });

  it('motif absent par défaut ; présent seulement si autorisé ; mentions et Markdown neutralisés', async () => {
    await put(cfg, enable);
    await contribute('10', 'CONTRIBUTION', 'secret @everyone <@123456789012345678> **gras**');
    await sync();
    const off = embedOf(ADD_CH);
    expect(off.raw).not.toContain('secret');
    expect(field(off.embed, 'Motif')).toBeUndefined();
    expect(off.mentions).toEqual({ parse: [], roles: [] });

    await put(cfg, { ...enable, includeReason: true });
    await contribute('11', 'CONTRIBUTION', 'secret @everyone <@123456789012345678> **gras**');
    await sync();
    const on = embedOf(ADD_CH, 1);
    const motif = field(on.embed, 'Motif')!;
    expect(motif).toContain('secret');
    expect(motif).not.toMatch(/@everyone/);
    expect(motif).not.toContain('<@1');
    expect(motif).toContain('\\*\\*gras\\*\\*');
    expect(on.mentions).toEqual({ parse: [], roles: [] });
  });

  it('un nom de joueur contenant des mentions est neutralisé', async () => {
    await put(cfg, enable);
    await db().user.update({ where: { discordId: PLAYER }, data: { robPseudo: '@everyone _Boss_' } });
    await contribute('10');
    await sync();
    const name = field(embedOf(ADD_CH).embed, 'Joueur')!;
    expect(name).not.toMatch(/@everyone/);
    expect(name).toContain('\\_Boss\\_');
  });

  it('le message ne contient ni identifiant Discord ni secret', async () => {
    await put(cfg, enable);
    await contribute('10');
    await sync();
    const raw = embedOf(ADD_CH).raw;
    expect(raw).not.toContain(PLAYER);
    expect(raw).not.toContain(CAP.discordId);
  });
});

describe('notifications financières — message de test', () => {
  it('403 sans droit de gestion ; 409 sans salon ; sinon un message de test sans donnée financière', async () => {
    expect((await post(handleTestFinancialNotification, viewer, { channelKind: 'ADDITIONS' })).status).toBe(403);
    expect((await post(handleTestFinancialNotification, cfg, { channelKind: 'ADDITIONS' })).status).toBe(409);
    expect((await post(handleTestFinancialNotification, cfg, { channelKind: 'AUTRE' })).status).toBe(400);
    await put(cfg, enable);
    expect((await post(handleTestFinancialNotification, cfg, { channelKind: 'WITHDRAWALS' })).status).toBe(200);
    const m = env.fake.messagesIn(OUT_CH);
    expect(m).toHaveLength(1);
    expect(JSON.stringify(m[0])).toContain('Message de test');
    expect(await rows()).toHaveLength(0);
    env.fake.channelWriteErrors.set(OUT_CH, { status: 403, code: 50013 });
    expect((await post(handleTestFinancialNotification, cfg, { channelKind: 'WITHDRAWALS' })).status).toBe(409);
  });
});
