import fs from 'node:fs';
import path from 'node:path';
import { beforeEach, describe, expect, it } from 'vitest';
import { LEVEL_EMBLEM_BY_BAND, LEVEL_BANDS, levelEmblemId } from '@robrun/core';
import { iconThumb } from '../../bot/src/commands/design';
import { person, setupCommands, slash, type Ctx } from './phase4-helpers';

/**
 * Phase 13.4.2 — Discord premium : vignettes d'icônes ORIGINALES (jamais des images du jeu) dans les vrais embeds du bot.
 * Règles : site https obligatoire (Discord ne charge rien d'autre), identifiant validé, fichier réellement présent dans `/icons/`.
 */
const R_FIN = '740000000000000091';
let c: Ctx;
const db = () => c.env.deps.prisma;
const DAY = 86_400_000;

describe('iconThumb', () => {
  it('refuse un site non https, un identifiant douteux et accepte un identifiant du catalogue', () => {
    expect(iconThumb('http://clan.example', 'bot-embleme')).toBeNull();
    expect(iconThumb(null, 'bot-embleme')).toBeNull();
    expect(iconThumb('https://u:p@clan.example', 'bot-embleme')).toBeNull();
    expect(iconThumb('https://clan.example/?x=1', 'bot-embleme')).toBeNull();
    expect(iconThumb('pas une adresse', 'bot-embleme')).toBeNull();
    expect(iconThumb('https://clan.example', '../secret')).toBeNull();
    expect(iconThumb('https://clan.example', 'Bot Embleme')).toBeNull();
    expect(iconThumb('https://clan.example/', 'bot-embleme', 64)).toEqual({ url: 'https://clan.example/icons/bot-embleme-64.webp' });
  });

  it('chaque écusson de niveau existe en 128 px et couvre tous les paliers', () => {
    expect(LEVEL_EMBLEM_BY_BAND.length).toBe(LEVEL_BANDS.length);
    expect(levelEmblemId(-3)).toBe('niveau-1');
    expect(levelEmblemId(99)).toBe('niveau-5');
    const dir = path.resolve(__dirname, '../public/icons');
    for (const id of new Set([...LEVEL_EMBLEM_BY_BAND, 'bot-embleme'])) {
      expect(fs.existsSync(path.join(dir, `${id}-128.webp`)), id).toBe(true);
    }
  });
});

describe('embeds réels', () => {
  beforeEach(async () => {
    c = await setupCommands();
    c.env.fake.addRole(R_FIN, 'Rôle fin', 15);
    await db().discordRole.create({ data: { id: R_FIN, name: 'Rôle fin', position: 15 } });
    await db().rolePermission.createMany({
      data: ['profile.view', 'contributions.view'].map((permission) => ({ roleId: R_FIN, permission })),
    });
    const data = { enabled: true, rankingsEnabled: true, seasonsEnabled: true, countingFrom: new Date(Date.now() - 400 * DAY) };
    await db().progressionSettings.upsert({ where: { id: 1 }, create: { id: 1, ...data }, update: data });
  });

  it('/niveau et /aide portent une vignette sur un site https, aucune sinon', async () => {
    const p = await person(c, 'joueur', [R_FIN]);
    for (const name of ['niveau', 'aide']) {
      const last = (await slash(c, name, p.id)).edits.at(-1)!;
      const thumb = (last.embeds as { thumbnail?: { url: string } }[])[0]?.thumbnail?.url;
      expect(thumb, `/${name}`).toMatch(/^https:\/\/clan\.example\/icons\/(niveau-[1-5]|ecusson-\d+|bot-embleme)-128\.webp$/u);
    }
  });

  it('sans site https, aucune vignette n’est ajoutée', async () => {
    c = await setupCommands({ siteUrl: 'http://localhost:3000' });
    c.env.fake.addRole(R_FIN, 'Rôle fin', 15);
    await db().discordRole.create({ data: { id: R_FIN, name: 'Rôle fin', position: 15 } });
    await db().rolePermission.createMany({
      data: ['profile.view', 'contributions.view'].map((permission) => ({ roleId: R_FIN, permission })),
    });
    const data = { enabled: true, countingFrom: new Date(Date.now() - 400 * DAY) };
    await db().progressionSettings.upsert({ where: { id: 1 }, create: { id: 1, ...data }, update: data });
    const p = await person(c, 'joueur2', [R_FIN]);
    const last = (await slash(c, 'aide', p.id)).edits.at(-1)!;
    expect((last.embeds as { thumbnail?: unknown }[])[0]?.thumbnail).toBeUndefined();
  });
});
