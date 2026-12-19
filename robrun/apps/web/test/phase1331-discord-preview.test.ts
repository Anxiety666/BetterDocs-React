import fs from 'node:fs';
import path from 'node:path';
import { beforeEach, describe, expect, it } from 'vitest';
import { TROPHIES, identity, progression } from '@robrun/core';
import { person, setupCommands, slash, type Ctx } from './phase4-helpers';

/**
 * Phase 13.3.1 — aperçu des embeds de progression : les VRAIS gestionnaires du bot répondent à des membres FICTIFS (faux Discord, base de test).
 * Avec ZOBBOT_PREVIEW_DUMP=1, les réponses sont écrites dans tools/reports/zobbot/progression-messages.json (galerie + Markdown).
 * Sans cette variable, le test contrôle seulement les règles de présentation (pas de 0 % « presque débloqué », pieds sans mention financière).
 */
const R_FIN = '740000000000000081';
const R_DIR = '740000000000000082';
let c: Ctx;
const db = () => c.env.deps.prisma;
const DAY = 86_400_000;

async function userId(discordId: string): Promise<string> {
  return (await db().user.findUniqueOrThrow({ where: { discordId } })).id;
}

beforeEach(async () => {
  c = await setupCommands();
  for (const [id, perms] of [
    [R_FIN, ['profile.view', 'contributions.view']],
    [R_DIR, ['profile.view', 'contributions.view', 'members.view']],
  ] as const) {
    c.env.fake.addRole(id, `Rôle ${id.slice(-2)}`, 15);
    await db().discordRole.create({ data: { id, name: `Rôle ${id.slice(-2)}`, position: 15 } });
    await db().rolePermission.createMany({ data: perms.map((permission) => ({ roleId: id, permission })) });
  }
  const data = { enabled: true, rankingsEnabled: true, seasonsEnabled: true, countingFrom: new Date(Date.now() - 400 * DAY) };
  await db().progressionSettings.upsert({ where: { id: 1 }, create: { id: 1, ...data }, update: data });
});

describe('aperçu des embeds de progression (membres fictifs)', () => {
  it('recrue, joueur confirmé et fiche d’un autre membre : hiérarchie lisible, aucun 0 % présenté comme proche', async () => {
    const recrue = await person(c, 'recrue', [R_FIN]);
    const veteran = await person(c, 'veteran', [R_FIN]);
    const direction = await person(c, 'direction', [R_DIR]);
    const rId = await userId(recrue.id);
    const vId = await userId(veteran.id);
    await progression.getOverview(db(), { userId: rId, canFinance: true });
    await progression.getOverview(db(), { userId: vId, canFinance: true });
    // Le joueur confirmé : expérience et trophées FICTIFS écrits directement (jeu de démonstration, base de test).
    await db().xpEvent.create({
      data: {
        userId: vId,
        ruleKey: 'manual',
        sourceRef: 'preview:xp',
        points: 5200,
        kind: 'MANUAL',
        occurredAt: new Date(),
        actorDiscordId: '900000000000000001',
        reason: 'Aperçu fictif',
      },
    });
    await db().progressionProfile.update({ where: { userId: vId }, data: { xpTotal: 5200, visibility: 'CLAN' } });
    const keys = ['anciennete', 'regulier', 'presence', 'etudiant', 'diplome', 'erudit'];
    const defs = TROPHIES.filter((t) => keys.includes(t.key));
    for (const [i, t] of defs.entries()) {
      await db().trophyAward.create({
        data: { userId: vId, trophyKey: t.key, tier: 1, awardedAt: new Date(Date.now() - (i + 1) * 9 * DAY) },
      });
    }
    // EL ZOBIUM IDENTITY (13.5) : le joueur confirmé équipe une couleur d'accent DÉBLOQUÉE (lue par le bot, couleur de l'embed /niveau).
    const col = await identity.getCollection(db(), { userId: vId, canFinance: true }, new Date());
    const accent = col?.items.find((i) => i.kind === 'accent' && !i.locked && i.equippable && i.id !== 'accent:braise');
    if (accent) await identity.saveIdentity(db(), { userId: vId, canFinance: true }, { expectedVersion: 0, accent: accent.id }, new Date());
    const out: unknown[] = [];
    const grab = async (group: string, label: string, name: string, who: string, opts: Record<string, string | boolean> = {}) => {
      const i = await slash(c, name, who, opts);
      const last = i.edits.at(-1);
      expect(last, `${name} sans réponse`).toBeTruthy();
      const text = JSON.stringify(last);
      // Règles de présentation (13.3.1) : pied sans mention financière, aucune barre à 0 % présentée comme « presque ».
      expect(text).not.toMatch(/Presque|presque débloqu/i);
      out.push({
        kind: 'command',
        automation: name,
        group: 'progression',
        groupLabel: 'Progression',
        label: `${group} — /${name}${opts.joueur ? ' (fiche d’un autre membre)' : ''} · ${label}`,
        style: '',
        styleLabel: '',
        recommended: false,
        body: { embeds: last!.embeds, components: last!.components, allowed_mentions: { parse: [] } },
      });
    };
    for (const [who, label] of [
      [recrue.id, 'nouvelle recrue'],
      [veteran.id, 'joueur confirmé'],
    ] as const) {
      for (const name of ['niveau', 'succes', 'defis', 'titres', 'objectifs']) await grab('Progression', label, name, who);
    }
    await grab('Profil', 'joueur confirmé, vu par la direction', 'profil', direction.id, { joueur: veteran.id });
    await grab('Profil', 'sa propre fiche', 'profil', veteran.id, { joueur: veteran.id });
    expect(out.length).toBeGreaterThan(10);
    if (process.env.ZOBBOT_PREVIEW_DUMP === '1') {
      const dir = path.resolve(__dirname, '../../../tools/reports/zobbot');
      fs.mkdirSync(dir, { recursive: true });
      fs.writeFileSync(path.join(dir, 'progression-messages.json'), JSON.stringify(out, null, 2));
    }
  });
});
