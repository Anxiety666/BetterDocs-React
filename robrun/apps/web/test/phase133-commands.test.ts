import { beforeEach, describe, expect, it } from 'vitest';
import { TROPHIES, getCommandSpec, progression, trophyFinancial } from '@robrun/core';
import { person, setupCommands, slash, type Ctx } from './phase4-helpers';

/** PROGRESSION — `/niveau /succes /defis /titres /objectifs` : lecture seule, privées, sans donnée financière sans droit. */
const R_PROFILE = '740000000000000071';
const R_NONE = '740000000000000072';
const R_FIN = '740000000000000073';
let c: Ctx;
const db = () => c.env.deps.prisma;
const NAMES = ['niveau', 'succes', 'defis', 'titres', 'objectifs'] as const;

async function userId(discordId: string): Promise<string> {
  return (await db().user.findUniqueOrThrow({ where: { discordId } })).id;
}
async function enable() {
  const data = { enabled: true, rankingsEnabled: true, countingFrom: new Date(Date.now() - 400 * 86_400_000) };
  await db().progressionSettings.upsert({ where: { id: 1 }, create: { id: 1, ...data }, update: data });
}

beforeEach(async () => {
  c = await setupCommands();
  for (const [id, perms] of [
    [R_PROFILE, ['profile.view']],
    [R_NONE, ['events.view']],
    [R_FIN, ['profile.view', 'contributions.view']],
  ] as const) {
    c.env.fake.addRole(id, `Rôle ${id.slice(-2)}`, 15);
    await db().discordRole.create({ data: { id, name: `Rôle ${id.slice(-2)}`, position: 15 } });
    await db().rolePermission.createMany({ data: perms.map((permission) => ({ roleId: id, permission })) });
  }
});

describe('commandes de progression', () => {
  it('sont privées, en lecture seule, sous profile.view, jamais publiables, sans nouvelle permission', () => {
    for (const n of NAMES) {
      expect(getCommandSpec(n)).toMatchObject({ required: ['profile.view'], writes: false, shareable: false, options: [] });
    }
  });

  it('refusent un membre sans le droit du site', async () => {
    const nobody = await person(c, 'sansdroit', [R_NONE]);
    for (const n of NAMES) {
      const i = await slash(c, n, nobody.id);
      expect(i.text).not.toContain('Votre progression');
    }
  });

  it('indiquent que la progression est désactivée tant que l’administrateur ne l’a pas activée', async () => {
    const alice = await person(c, 'alice', [R_PROFILE]);
    const i = await slash(c, 'niveau', alice.id);
    expect(i.text).toContain('pas activée');
    expect(await db().xpEvent.count()).toBe(0);
  });

  it('affichent niveau, trophées, défis, titres et objectifs sans rien écrire (lecture de l’état du site)', async () => {
    await enable();
    const alice = await person(c, 'alice', [R_PROFILE]);
    const uid = await userId(alice.id);
    await progression.getOverview(db(), { userId: uid, canFinance: false }); // synchronisation faite par le SITE
    const before = { xp: await db().xpEvent.count(), pr: await db().progressionProfile.count(), aw: await db().trophyAward.count() };
    const niveau = await slash(c, 'niveau', alice.id);
    expect(niveau.text).toContain('Votre progression');
    expect(niveau.text).toContain('Niveau 1');
    expect(niveau.text).toContain('/progression');
    expect((await slash(c, 'succes', alice.id)).text).toContain('Accomplissements');
    expect((await slash(c, 'defis', alice.id)).text).toContain('Défis');
    expect((await slash(c, 'titres', alice.id)).text).toContain('Titres honorifiques');
    expect((await slash(c, 'objectifs', alice.id)).text).toContain('Objectifs du clan');
    expect({ xp: await db().xpEvent.count(), pr: await db().progressionProfile.count(), aw: await db().trophyAward.count() }).toEqual(
      before,
    );
  });

  it('ne montrent aucun trophée ni titre financier sans contributions.view', async () => {
    await enable();
    const bob = await person(c, 'bob', [R_PROFILE]);
    const fin = await person(c, 'fin', [R_FIN]);
    const fin1 = TROPHIES.filter(trophyFinancial).map((t) => t.name);
    expect(fin1.length).toBeGreaterThan(0);
    const a = (await slash(c, 'succes', bob.id)).text;
    const b = (await slash(c, 'succes', fin.id)).text;
    for (const k of fin1) expect(a).not.toContain(k);
    expect(b.length).toBeGreaterThanOrEqual(a.length);
  });

  it('/profil ajoute une fiche de progression en réponse privée : soi-même, ou un membre « Clan » si on peut voir les membres', async () => {
    await enable();
    c.env.fake.addRole('740000000000000074', 'Annuaire', 14);
    await db().discordRole.create({ data: { id: '740000000000000074', name: 'Annuaire', position: 14 } });
    await db().rolePermission.createMany({
      data: ['profile.view', 'contributions.view', 'members.view'].map((permission) => ({ roleId: '740000000000000074', permission })),
    });
    const alice = await person(c, 'alice', [R_FIN]);
    const bob = await person(c, 'bob', ['740000000000000074']);
    const bobId = await userId(bob.id);
    const aliceId = await userId(alice.id);
    await progression.getOverview(db(), { userId: aliceId, canFinance: false });
    await progression.getOverview(db(), { userId: bobId, canFinance: false });
    const own = await slash(c, 'profil', alice.id, { joueur: alice.id });
    expect(own.text).toContain('Progression —');
    expect(own.text).toContain('Niveau 1');
    expect(own.text).toContain('PROGRESSION · mise à jour par le site'); // pied sans mention financière
    // Un autre membre : privé par défaut → aucune fiche ; « Clan » + droit d'annuaire → fiche.
    expect((await slash(c, 'profil', bob.id, { joueur: alice.id })).text).not.toContain('Progression —');
    await db().progressionProfile.update({ where: { userId: aliceId }, data: { visibility: 'CLAN' } });
    expect((await slash(c, 'profil', bob.id, { joueur: alice.id })).text).toContain('Progression —');
    // Sans droit d'annuaire : jamais la fiche d'un autre.
    const carol = await person(c, 'carol', [R_FIN]);
    expect((await slash(c, 'profil', carol.id, { joueur: alice.id })).text).not.toContain('Progression —');
    // Publiée : jamais de fiche de progression dans le message publié.
    await db().discordCommandSetting.upsert({
      where: { command: 'profil' },
      create: { command: 'profil', allowPublic: true },
      update: { allowPublic: true },
    });
    const pub = await slash(c, 'profil', alice.id, { joueur: alice.id, publier: true });
    expect(pub.follows).toHaveLength(1);
    expect(JSON.stringify(pub.follows)).not.toContain('Progression —');
  });
});
