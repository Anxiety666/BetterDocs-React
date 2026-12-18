import fs from 'node:fs';
import path from 'node:path';
import { beforeEach, describe, expect, it } from 'vitest';
import { proposeImage, validateImage, writeEntry } from '@robrun/core';
import { testPrisma } from '../../../test-support/db';
import { person, setupCommands, slash, type Ctx } from './phase4-helpers';

/**
 * Phase 13.4.1 — aperçu des embeds Discord illustrés : VRAIS gestionnaires du bot, membres FICTIFS, faux Discord, base de test.
 * Avec ZOBBOT_PREVIEW_DUMP=1 les réponses sont écrites dans tools/reports/zobbot/assets-messages.json.
 * L'image utilisée est une RESSOURCE DE TEST (chemin et empreinte fictifs, jamais une image du jeu) : sans elle, aucune vignette n'apparaît.
 */
const R_WIKI = '740000000000000091';
const NOW = new Date();
const SHA = 'c'.repeat(64);
const ACTOR = { discordId: '900000000000000001', name: 'Admin' };
let c: Ctx;
const db = () => c.env.deps.prisma;
/** Amorçage du catalogue et de l'encyclopédie : le rôle du bot n'y a que SELECT. */
const owner = () => testPrisma();

const embedsOf = (i: { edits: unknown[] }) =>
  (i.edits.at(-1) as { embeds: { thumbnail?: { url: string }; fields?: { name: string; value: string }[]; description?: string }[] })
    .embeds;

beforeEach(async () => {
  c = await setupCommands();
  c.env.fake.addRole(R_WIKI, 'Rôle 91', 15);
  await db().discordRole.create({ data: { id: R_WIKI, name: 'Rôle 91', position: 15 } });
  await db().rolePermission.create({ data: { roleId: R_WIKI, permission: 'wiki.view' } });
  await owner().knowledgeEntry.deleteMany();
  const w = async (slug: string, nameEn: string, data: object) => {
    await owner().gameAsset.create({ data: { slug, nameEn, category: 'weapons', itemType: 'Assault Rifle' } });
    await writeEntry(
      owner(),
      {
        slug,
        kind: 'WEAPON',
        category: 'weapons',
        nameEn,
        summary: `Fiche ${nameEn}`,
        body: '',
        status: 'PUBLISHED',
        reliability: 'MULTI_SOURCE',
        verifiedAt: NOW,
        data,
        sources: [{ publisher: 'MetaForge', retrievedAt: NOW }],
      },
      'IMPORT',
      undefined,
      NOW,
    );
  };
  await w('rc-5-56-mk1', 'RC 5.56 Mk1', {
    buy: 40000,
    weapon: { damage: 30, cooldownMs: 200, range: 60, magazine: 10, reloadMs: 2000, pellets: 1 },
  });
  await w('cb45-mk1', 'CB45 Mk1', {
    buy: 8000,
    weapon: { damage: 12, cooldownMs: 80, range: 25, magazine: 30, reloadMs: 1500, pellets: 1 },
  });
});

describe('aperçu des embeds Discord illustrés (membres fictifs)', () => {
  it('sans image validée : liens vers les fiches, aucune vignette ; avec image de TEST validée : vignette', async () => {
    const alice = await person(c, 'alice', [R_WIKI]);
    const out: unknown[] = [];
    const grab = async (state: string, name: string, opts: Record<string, string>) => {
      const i = await slash(c, name, alice.id, opts);
      const last = i.edits.at(-1)!;
      out.push({
        kind: 'command',
        automation: name,
        group: 'assets',
        groupLabel: 'Visuels du catalogue',
        label: `${state} — /${name}`,
        style: '',
        styleLabel: '',
        recommended: false,
        body: {
          embeds: (last as { embeds: unknown }).embeds,
          components: (last as { components: unknown }).components,
          allowed_mentions: { parse: [] },
        },
      });
      return embedsOf(i);
    };
    let e = await grab('Sans image validée', 'equipement', { budget: '50k' });
    expect(e.some((x) => x.thumbnail)).toBe(false);
    await grab('Sans image validée', 'arme', { budget: '50000' });
    await proposeImage(owner(), 'cb45-mk1', { imagePath: '/game-assets/items/test-cb45-mk1.webp', imageSha256: SHA, actor: ACTOR });
    await validateImage(owner(), 'cb45-mk1', { license: 'Autorisation de TEST (ressource fictive)', actor: ACTOR });
    e = await grab('Image de TEST validée', 'equipement', { budget: '50k' });
    await grab('Image de TEST validée', 'arme', { budget: '50000' });
    expect(e.some((x) => x.thumbnail?.url.endsWith('/game-assets/items/test-cb45-mk1.webp'))).toBe(true);
    expect(out.length).toBe(4);
    if (process.env.ZOBBOT_PREVIEW_DUMP === '1') {
      const dir = path.resolve(__dirname, '../../../tools/reports/zobbot');
      fs.mkdirSync(dir, { recursive: true });
      fs.writeFileSync(path.join(dir, 'assets-messages.json'), JSON.stringify(out, null, 2));
    }
  });
});
