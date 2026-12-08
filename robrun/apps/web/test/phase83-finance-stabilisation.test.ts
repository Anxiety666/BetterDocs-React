import { readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { beforeEach, describe, expect, it } from 'vitest';
import {
  countFailedFinancialNotifications,
  getFinancialNotificationSettings,
  initializeTreasury,
  processFinancialNotificationQueue,
  recordContribution,
  setFinancialNotificationSettings,
} from '@robrun/core';
import {
  handleGetFinancialNotifications,
  handlePutFinancialNotifications,
  handleRetryFinancialNotifications,
} from '@/server/handlers/financial-notifications';
import { testPrisma } from '../../../test-support/db';
import { GUILD_ID, OWNER_ID, login, request, type LoginResult } from './helpers';
import { C, member, newKey, setupPhase3, type Env } from './phase3-helpers';

/**
 * PHASE 8.3 — stabilisation des finances : garde de la file (messageId, sentAt, sessionId), RGPD de updatedBy, audience du salon vérifiée
 * à l'envoi, alerte d'échec, reprises après interruption du bot sans doublon, soldes inchangés par la migration.
 */
const ADD_CH = '830000000000000001';
const OUT_CH = '830000000000000002';
const ROLE_CFG = '710000000000000050';
const ROLE_FIN = '710000000000000051';
const ROLE_OTHER = '710000000000000052';
const PLAYER = '940000000000000011';
const CAP = { discordId: '830000000000555511', username: 'capitaine' };
const DAY = 86_400_000;
const VIEW = 1n << 10n;
const BOT_BITS = String(VIEW | (1n << 11n) | (1n << 14n));

let env: Env;
let cfg: LoginResult;
const db = () => testPrisma();
const prisma = () => env.deps.prisma;
const now = () => env.deps.now();
const opt = (s: LoginResult, extra: Record<string, unknown> = {}) => ({ cookie: s.cookie!, csrf: s.csrf!, ...extra });
const enable = { additions: { enabled: true, channelId: ADD_CH }, withdrawals: { enabled: true, channelId: OUT_CH }, includeReason: false };
const put = (b: unknown) =>
  handlePutFinancialNotifications(env.deps, request('/api/admin/financial-notifications', opt(cfg, { method: 'PUT', body: b })));
const sync = (at: Date = now()) =>
  processFinancialNotificationQueue({
    prisma: prisma(),
    discord: env.deps.discord,
    guildId: GUILD_ID,
    siteUrl: 'https://site.test',
    now: () => at,
  });
const rows = () => db().financialNotification.findMany({ orderBy: { createdAt: 'asc' } });
const reserved = () => [
  { id: GUILD_ID, type: 0 as const, allow: '0', deny: String(VIEW) },
  { id: ROLE_FIN, type: 0 as const, allow: String(VIEW), deny: '0' },
  { id: env.fake.application.id, type: 1 as const, allow: BOT_BITS, deny: '0' },
];
const setOverwrites = (id: string, o: ReturnType<typeof reserved>) => {
  env.fake.channels.get(id)!.overwrites = o;
};
async function contribute(amount = '100') {
  const r = await recordContribution(prisma(), {
    actor: CAP,
    memberDiscordId: PLAYER,
    kind: 'CONTRIBUTION',
    input: { amount, contributedAt: new Date(now().getTime() - DAY), comment: null },
    idempotencyKey: newKey(),
    now: now(),
  });
  if (!r.ok) throw new Error(JSON.stringify(r));
  return r.contribution;
}

beforeEach(async () => {
  env = await setupPhase3();
  env.fake.addMember({ id: OWNER_ID, username: 'fondateur', roles: [] });
  await db().user.create({ data: { discordId: PLAYER, username: 'joueur', inGuild: true, roleIds: [], rolesVerifiedAt: now() } });
  for (const [id, perms] of [
    [ROLE_CFG, ['admin.access', 'settings.view', 'settings.manage']],
    [ROLE_FIN, ['contributions.history.view', 'treasury.history.view']],
    [ROLE_OTHER, ['dashboard.view']],
  ] as const) {
    env.fake.addRole(id, `Rôle ${id.slice(-2)}`, 20);
    await db().discordRole.create({ data: { id, name: `Rôle ${id.slice(-2)}`, position: 20 } });
    await db().rolePermission.createMany({ data: perms.map((permission) => ({ roleId: id, permission })) });
  }
  env.fake.addChannel(ADD_CH, 'ajouts-clan', reserved());
  env.fake.addChannel(OUT_CH, 'retraits-clan', reserved());
  cfg = (await member(env, 'config', [ROLE_CFG])).session;
  await login(env, OWNER_ID);
});

describe('8.3 — garde de la file : messageId, sentAt, sessionId', () => {
  beforeEach(async () => {
    expect((await put(enable)).status).toBe(200);
    await initializeTreasury(prisma(), {
      actor: CAP,
      amount: '5000',
      effectiveAt: new Date(now().getTime() - 5 * DAY),
      note: 'Montant lu dans le jeu',
      idempotencyKey: newKey(),
      now: now(),
    });
  });
  const sql = (q: string) => db().$executeRawUnsafe(q);

  it('une ligne en attente ne peut recevoir ni message, ni date d’envoi, ni changer de session', async () => {
    await contribute();
    const id = (await rows())[0]!.id;
    await expect(sql(`UPDATE "FinancialNotification" SET "messageId" = '700000000000000009' WHERE id = '${id}'`)).rejects.toThrow();
    await expect(sql(`UPDATE "FinancialNotification" SET "sentAt" = now() WHERE id = '${id}'`)).rejects.toThrow();
    await expect(sql(`UPDATE "FinancialNotification" SET "sessionId" = NULL WHERE id = '${id}'`)).rejects.toThrow();
    await expect(sql(`UPDATE "FinancialNotification" SET status = 'SENT' WHERE id = '${id}'`)).rejects.toThrow();
  });

  it('une ligne envoyée est définitive : message, date et état ne changent plus ; jamais de suppression', async () => {
    await contribute();
    await sync();
    const sent = (await rows())[0]!;
    expect(sent.status).toBe('SENT');
    expect(sent.messageId).toMatch(/^\d{17,20}$/);
    expect(sent.sentAt).not.toBeNull();
    await expect(sql(`UPDATE "FinancialNotification" SET "messageId" = '700000000000000999' WHERE id = '${sent.id}'`)).rejects.toThrow();
    await expect(sql(`UPDATE "FinancialNotification" SET "sentAt" = now() WHERE id = '${sent.id}'`)).rejects.toThrow();
    await expect(sql(`UPDATE "FinancialNotification" SET "messageId" = NULL, "sentAt" = NULL WHERE id = '${sent.id}'`)).rejects.toThrow();
    await expect(sql(`UPDATE "FinancialNotification" SET status = 'PENDING' WHERE id = '${sent.id}'`)).rejects.toThrow();
    await expect(sql(`DELETE FROM "FinancialNotification" WHERE id = '${sent.id}'`)).rejects.toThrow();
    // L'état d'envoi (compteur technique) reste, lui, mis à jour par le worker sur les lignes non envoyées : voir les tests de reprise.
  });

  it('une ligne ne peut pas naître déjà envoyée', async () => {
    await expect(
      sql(
        `INSERT INTO "FinancialNotification" (id, "sourceType", "sourceId", "eventKey", "eventKind", "channelKind", status, nonce, "messageId", "sentAt", "updatedAt")
         VALUES ('x1', 'CONTRIBUTION', 'c1', 'C:c1', 'CREATED', 'ADDITIONS', 'SENT', 'nonce-x1', '700000000000000001', now(), now())`,
      ),
    ).rejects.toThrow();
  });
});

describe('8.3 — RGPD : FinancialNotificationSettings.updatedBy', () => {
  it('le nom du dernier administrateur est remplacé à l’effacement, sans toucher aux réglages', async () => {
    const admin = '930000000000000077';
    await db().user.create({
      data: { discordId: admin, username: 'gestionnaire-rgpd', inGuild: true, roleIds: [], rolesVerifiedAt: now() },
    });
    const r = await setFinancialNotificationSettings(
      prisma(),
      { discordId: admin, username: 'gestionnaire-rgpd' },
      { additions: { enabled: true, channelId: ADD_CH }, withdrawals: { enabled: false, channelId: null }, includeReason: true },
      now(),
    );
    expect(r.ok).toBe(true);
    expect((await getFinancialNotificationSettings(prisma())).updatedBy).toBe('gestionnaire-rgpd');
    await db().$queryRawUnsafe(`SELECT public.robrun_privacy_anonymize('${admin}', false)`);
    const after = await getFinancialNotificationSettings(prisma());
    expect(after.updatedBy).toMatch(/^Ancien membre #/);
    expect(after.updatedBy).not.toContain('gestionnaire');
    expect(after.additions).toEqual({ enabled: true, channelId: ADD_CH });
    expect(after.includeReason).toBe(true);
  });
});

describe('8.3 — audience du salon vérifiée à la configuration ET à l’envoi', () => {
  beforeEach(async () => {
    await initializeTreasury(prisma(), {
      actor: CAP,
      amount: '5000',
      effectiveAt: new Date(now().getTime() - 5 * DAY),
      note: 'Montant lu dans le jeu',
      idempotencyKey: newKey(),
      now: now(),
    });
  });

  it('configuration : un salon visible de tous, d’un rôle non autorisé, d’un membre ou diffusable est refusé (409) ; le salon réservé est accepté', async () => {
    env.fake.addChannel('830000000000000010', 'general'); // @everyone voit
    env.fake.addChannel('830000000000000011', 'rôle-autre', [...reserved(), { id: ROLE_OTHER, type: 0, allow: String(VIEW), deny: '0' }]);
    env.fake.addChannel('830000000000000012', 'membre', [...reserved(), { id: PLAYER, type: 1, allow: String(VIEW), deny: '0' }]);
    env.fake.addChannel('830000000000000013', 'annonces', reserved(), 5);
    for (const id of ['830000000000000010', '830000000000000011', '830000000000000012', '830000000000000013']) {
      const res = await put({ ...enable, additions: { enabled: true, channelId: id } });
      expect(res.status, id).toBe(409);
    }
    expect((await getFinancialNotificationSettings(prisma())).additions.enabled).toBe(false);
    expect((await put(enable)).status).toBe(200);
    const get = await handleGetFinancialNotifications(env.deps, request('/api/admin/financial-notifications', opt(cfg)));
    const data = (await get.json()) as { channels: { id: string; restricted: { ADDITIONS: boolean; WITHDRAWALS: boolean } }[] };
    const flag = (id: string) => data.channels.find((c) => c.id === id)!.restricted;
    expect(flag(ADD_CH)).toEqual({ ADDITIONS: true, WITHDRAWALS: true });
    expect(flag('830000000000000010')).toEqual({ ADDITIONS: false, WITHDRAWALS: false });
  });

  it('envoi : un salon devenu visible APRÈS la configuration est refusé, rien n’est publié, puis la relance réussit une fois le salon réparé', async () => {
    expect((await put(enable)).status).toBe(200);
    setOverwrites(ADD_CH, []); // salon ouvert à tous entre-temps
    const c = await contribute('250');
    await sync();
    expect(env.fake.messagesIn(ADD_CH)).toHaveLength(0);
    const row = (await rows())[0]!;
    expect(row.status).toBe('FAILED');
    expect(row.lastError).toBe('audience_not_allowed');
    expect(await db().contribution.count({ where: { id: c.id, status: 'ACTIVE' } })).toBe(1); // l'opération reste validée
    expect(await countFailedFinancialNotifications(prisma())).toBe(1);

    setOverwrites(ADD_CH, reserved());
    const retry = await handleRetryFinancialNotifications(
      env.deps,
      request('/api/admin/financial-notifications/retry', opt(cfg, { method: 'POST', body: {} })),
    );
    expect(((await retry.json()) as { retried: number }).retried).toBe(1);
    await sync();
    expect(env.fake.messagesIn(ADD_CH)).toHaveLength(1);
    expect((await rows())[0]!.status).toBe('SENT');
    expect(await countFailedFinancialNotifications(prisma())).toBe(0);
  });

  it('envoi : un rôle non autorisé qui obtient la vue, ou une surcharge de membre, bloque aussi l’envoi', async () => {
    expect((await put(enable)).status).toBe(200);
    setOverwrites(ADD_CH, [...reserved(), { id: ROLE_OTHER, type: 0, allow: String(VIEW), deny: '0' }]);
    await contribute('10');
    await sync();
    expect((await rows())[0]!.lastError).toBe('audience_not_allowed');
    expect(env.fake.messages.size).toBe(0);
    setOverwrites(ADD_CH, [...reserved(), { id: PLAYER, type: 1, allow: String(VIEW), deny: '0' }]);
    await db().financialNotification.updateMany({ data: { status: 'PENDING', lastError: null, attempts: 0, lockedUntil: null } });
    await sync();
    expect((await rows())[0]!.lastError).toBe('audience_not_allowed');
    expect(env.fake.messages.size).toBe(0);
  });

  it('droit retiré au rôle autorisé : plus aucun salon n’est « réservé » (fermé par défaut)', async () => {
    expect((await put(enable)).status).toBe(200);
    await db().rolePermission.deleteMany({ where: { roleId: ROLE_FIN } });
    await contribute('10');
    await sync();
    // Le rôle Finances voit le salon mais n'est plus autorisé à consulter : refus.
    expect((await rows())[0]!.lastError).toBe('audience_not_allowed');
  });
});

describe('8.3 — reprise après interruption du bot et doublons Discord', () => {
  beforeEach(async () => {
    expect((await put(enable)).status).toBe(200);
    await initializeTreasury(prisma(), {
      actor: CAP,
      amount: '5000',
      effectiveAt: new Date(now().getTime() - 5 * DAY),
      note: 'Montant lu dans le jeu',
      idempotencyKey: newKey(),
      now: now(),
    });
  });

  it('un worker mort en plein envoi : le verrou expire puis la reprise publie une seule fois', async () => {
    await contribute('70');
    const id = (await rows())[0]!.id;
    await db().financialNotification.update({ where: { id }, data: { lockedUntil: new Date(now().getTime() + 120_000) } });
    expect((await sync()).processed).toBe(0); // un autre exemplaire croit l'envoi en cours
    expect(env.fake.messages.size).toBe(0);
    expect((await sync(new Date(now().getTime() + 121_000))).processed).toBe(1);
    expect(env.fake.messagesIn(ADD_CH)).toHaveLength(1);
  });

  it('réponse perdue ET protection de nonce expirée : le message déjà publié est reconnu, pas de second message', async () => {
    await contribute('90');
    env.fake.loseMessageResponses = 1;
    await sync();
    const first = env.fake.messagesIn(ADD_CH);
    expect(first).toHaveLength(1);
    expect((await rows())[0]!.status).toBe('PENDING');
    for (const m of first) m.nonce = null; // Discord a oublié le nonce (fenêtre dépassée)
    await sync(new Date(now().getTime() + 3600_000));
    expect(env.fake.messagesIn(ADD_CH)).toHaveLength(1);
    const row = (await rows())[0]!;
    expect(row.status).toBe('SENT');
    expect(row.messageId).toBe(first[0]!.id);
  });

  it('échec définitif après un envoi ambigu puis relance manuelle : toujours un seul message', async () => {
    await contribute('95');
    env.fake.loseMessageResponses = 1;
    await sync();
    const only = env.fake.messagesIn(ADD_CH)[0]!;
    only.nonce = null;
    await db().financialNotification.updateMany({ data: { status: 'FAILED', lastError: 'discord_unavailable', attempts: 8 } });
    const retry = await handleRetryFinancialNotifications(
      env.deps,
      request('/api/admin/financial-notifications/retry', opt(cfg, { method: 'POST', body: {} })),
    );
    expect(((await retry.json()) as { retried: number }).retried).toBe(1);
    await sync();
    expect(env.fake.messagesIn(ADD_CH)).toHaveLength(1);
    expect((await rows())[0]!.messageId).toBe(only.id);
  });

  it('le message porte un repère technique, sans donnée personnelle ni identifiant Discord', async () => {
    await contribute('15');
    await sync();
    const embed = env.fake.messagesIn(ADD_CH)[0]!.embeds[0] as { footer?: { text: string } };
    expect(embed.footer?.text).toMatch(/^Notification n° [0-9a-f]{12}$/);
    expect(embed.footer?.text).not.toMatch(/\d{17}/);
  });

  it('une panne Discord prolongée ne crée aucun doublon à la reprise (jamais deux messages pour une opération)', async () => {
    env.fake.down = true;
    await contribute('33');
    await sync();
    await sync(new Date(now().getTime() + 120_000));
    env.fake.down = false;
    await sync(new Date(now().getTime() + 3600_000));
    await sync(new Date(now().getTime() + 7200_000));
    expect(env.fake.messagesIn(ADD_CH)).toHaveLength(1);
  });
});

describe('8.3 — soldes existants inchangés par la migration', () => {
  it('la migration 8.3 ne contient aucune écriture sur les tables financières (ni montant, ni solde, ni session)', () => {
    const root = fileURLToPath(new URL('../../../', import.meta.url));
    const dir = join(root, 'packages/db/prisma/migrations');
    const name = readdirSync(dir).find((d) => d.endsWith('_phase83_stabilisation'));
    expect(name).toBeDefined();
    const sql = readFileSync(join(dir, name!, 'migration.sql'), 'utf8').replace(/--.*$/gm, '');
    const finance =
      '(Contribution|ContributionRevision|TreasuryEntry|TreasuryEntryRevision|TreasuryInit|TreasuryReconciliation|FinancialCorrection|GameSession|WipeRequest)';
    expect(sql).not.toMatch(
      new RegExp(`(INSERT\\s+INTO|UPDATE|DELETE\\s+FROM|TRUNCATE|ALTER\\s+TABLE|DROP\\s+TABLE)\\s+(public\\.)?"?${finance}"?\\b`, 'i'),
    );
  });
});

// Règle d'accès utilisée par les tests : le rôle de gestion (non autorisé à consulter les finances) ne voit jamais les salons réservés.
void C;
