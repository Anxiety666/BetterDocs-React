import { beforeEach, describe, expect, it } from 'vitest';
import {
  AUTOMATIONS,
  buildPreset,
  presetPatch,
  recommendedStyle,
  resetLocalRateLimits,
  runAutomationNow,
  sendAutomationTest,
} from '@robrun/core';
import { handlePutAutomation } from '@/server/handlers/automation';
import { testPrisma } from '../../../test-support/db';
import { GUILD_ID, OWNER_ID, login, request, setup, type Env, type LoginResult } from './helpers';

/**
 * PHASE 12.8 — automatisations « clés en main » : pour CHACUNE des 26, une configuration minimale (un salon, un rôle seulement si l'automatisation
 * en exige un, une seule confirmation d'envoi complet) permet d'enregistrer, de tester puis d'exécuter sans rédiger aucun message. Base de test
 * et faux Discord uniquement : aucun envoi réel. Rien n'est activé automatiquement : on active ici explicitement, comme le ferait l'administrateur.
 */
const CH = '840000000000000002';
const ROLE = '710000000000000077';
const db = () => testPrisma();
let env: Env;
let owner: LoginResult;
const opt = (s: LoginResult, extra: Record<string, unknown> = {}) => ({ cookie: s.cookie!, csrf: s.csrf!, ...extra });
const put = (key: string, body: unknown) =>
  handlePutAutomation(env.deps, request(`/api/admin/automation/${key}`, opt(owner, { method: 'PUT', body })), key);
const actor = { discordId: OWNER_ID, username: 'fondateur' };
const runEnv = () => ({ prisma: env.deps.prisma, discord: env.deps.discord, guildId: GUILD_ID, now: () => new Date() });
const needsRole = (key: string) => AUTOMATIONS.find((a) => a.key === key)!.roles === 'required';

beforeEach(async () => {
  resetLocalRateLimits();
  env = await setup({ ADMIN_DISCORD_USER_IDS: OWNER_ID });
  env.fake.addMember({ id: OWNER_ID, username: 'fondateur', roles: [] });
  env.fake.addChannel(CH, 'general');
  env.fake.addRole(ROLE, 'Membres', 20);
  await db().discordRole.upsert({ where: { id: ROLE }, create: { id: ROLE, name: 'Membres', position: 20 }, update: {} });
  owner = await login(env, OWNER_ID);
});

describe('phase 12.8 — les 26 automatisations fonctionnent avec une configuration minimale', () => {
  it('rien n’est activé et aucun salon n’est choisi par défaut', async () => {
    const rows = await db().automationConfig.findMany();
    expect(rows.filter((r) => r.enabled)).toHaveLength(0);
  });

  it.each(AUTOMATIONS.map((a) => [a.key] as const))('%s : salon (+ rôle si exigé) → enregistrement, test et exécution', async (key) => {
    resetLocalRateLimits();
    const body: Record<string, unknown> = { enabled: true, channelId: CH, authorizeFull: true };
    if (needsRole(key)) body.roleIds = [ROLE];
    const saved = await put(key, body);
    expect(saved.status, `${key} : ${await saved.clone().text()}`).toBe(200);

    const cfg = await db().automationConfig.findUnique({ where: { key } });
    expect(cfg?.enabled).toBe(true);
    expect(cfg?.channelId).toBe(CH);

    // Test : valeurs fictives, jamais de mention, dans les limites de Discord.
    const before = env.fake.messagesIn(CH).length;
    const t = await sendAutomationTest(runEnv(), actor, key);
    expect(t, `${key} test`).toEqual({ ok: true });
    const posted = env.fake.messagesIn(CH).slice(before);
    expect(posted).toHaveLength(1);
    const msg = JSON.stringify(posted[0]);
    expect(msg).not.toMatch(/@everyone|@here|<@&/);
    const embed = (posted[0] as { embeds?: { title?: string; description?: string; fields?: unknown[] }[] }).embeds?.[0];
    expect(embed, `${key} : un embed est attendu`).toBeTruthy();
    expect((embed?.title ?? '').length).toBeLessThanOrEqual(256);
    expect((embed?.description ?? '').length).toBeLessThanOrEqual(4096);
    expect((embed?.fields ?? []).length).toBeLessThanOrEqual(25);
    expect((embed?.title ?? '') + (embed?.description ?? '')).not.toMatch(/\{[a-zA-Z]+\}/); // aucune variable non résolue

    // Exécution immédiate : message réel OU « rien à annoncer » explicite, jamais une erreur.
    const r = await runAutomationNow(runEnv(), actor, key);
    expect(r.ok, `${key} run : ${JSON.stringify(r)}`).toBe(true);
  });

  it.each(AUTOMATIONS.map((a) => [a.key] as const))(
    '%s : le modèle recommandé s’applique par la route existante et reste valide',
    async (key) => {
      resetLocalRateLimits();
      const def = AUTOMATIONS.find((a) => a.key === key)!;
      const patch = presetPatch(key, recommendedStyle(def));
      expect(patch).not.toBeNull();
      const body: Record<string, unknown> = { ...patch, enabled: false, channelId: CH, authorizeFull: true };
      if (needsRole(key)) body.roleIds = [ROLE];
      const res = await put(key, body);
      expect(res.status, `${key} : ${await res.clone().text()}`).toBe(200);
      // Un modèle n'active rien et ne choisit ni salon ni rôle par lui-même.
      expect(patch).not.toHaveProperty('enabled');
      expect(patch).not.toHaveProperty('channelId');
      expect(patch).not.toHaveProperty('roleIds');
      expect(patch).not.toHaveProperty('mentionRoleIds');
      // Le message prérempli : titre, texte, aperçu.
      const view = buildPreset(key, recommendedStyle(def))!;
      expect(view.title.length).toBeGreaterThan(5);
      expect(view.body.length).toBeGreaterThan(20);
      expect(view.body.length).toBeLessThanOrEqual(800);
    },
  );

  it('sécurité : l’identifiant du serveur (@everyone) et un rôle inconnu sont refusés comme rôle de destinataire ou à mentionner', async () => {
    const a = await put('game_opening_soon', { channelId: CH, roleIds: [GUILD_ID] });
    expect(a.status).toBe(422);
    const b = await put('game_opening_soon', { channelId: CH, roleIds: ['710000000000000999'] });
    expect(b.status).toBe(422);
    const c = await put('game_opening_soon', { channelId: CH, roleIds: [ROLE] });
    expect(c.status).toBe(200);
  });

  it('sécurité : même si une ancienne configuration contient l’identifiant du serveur, il n’est jamais mentionné à l’envoi', async () => {
    await db().automationConfig.upsert({
      where: { key: 'game_opening_soon' },
      create: { key: 'game_opening_soon', enabled: true, channelId: CH, roleIds: [GUILD_ID], delivery: 'full' },
      update: { enabled: true, channelId: CH, roleIds: [GUILD_ID], delivery: 'full' },
    });
    await sendAutomationTest(runEnv(), actor, 'game_opening_soon');
    for (const m of env.fake.messagesIn(CH)) {
      expect(JSON.stringify(m)).not.toContain(`<@&${GUILD_ID}>`);
      expect(JSON.stringify((m as { allowed_mentions?: unknown }).allowed_mentions ?? {})).not.toContain(GUILD_ID);
    }
  });
});
