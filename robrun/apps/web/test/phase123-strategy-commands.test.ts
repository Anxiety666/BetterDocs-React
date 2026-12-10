import { beforeEach, describe, expect, it } from 'vitest';
import { fmtMoney, getCommandSpec, writeEntry } from '@robrun/core';
import { assistantSessions } from '../../bot/src/commands/assistant-handler';
import { AssistantSessions } from '../../bot/src/commands/assistant-session';
import { person, setupCommands, slash, type Ctx } from './phase4-helpers';

/** ZOBIUM STRATEGY — `/equipement` et `/progression` (calculs du cœur, faux Discord, aucune écriture). */
const R_WIKI = '740000000000000051';
const R_NONE = '740000000000000052';
const NOW = new Date('2026-12-10T12:00:00Z');
let c: Ctx;
let alice: { id: string };
let nobody: { id: string };
const db = () => c.env.deps.prisma;

beforeEach(async () => {
  assistantSessions.current = new AssistantSessions();
  c = await setupCommands();
  for (const [id, perms] of [
    [R_WIKI, ['wiki.view']],
    [R_NONE, ['events.view']],
  ] as const) {
    c.env.fake.addRole(id, `Rôle ${id.slice(-2)}`, 15);
    await db().discordRole.create({ data: { id, name: `Rôle ${id.slice(-2)}`, position: 15 } });
    await db().rolePermission.createMany({ data: perms.map((permission) => ({ roleId: id, permission })) });
  }
  const w = (slug: string, nameEn: string, data: object) =>
    writeEntry(
      db(),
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
  await w('strat-rifle', 'Strat Rifle', {
    buy: 40000,
    shipment: { price: 90000 },
    weapon: { damage: 30, cooldownMs: 200, range: 60, magazine: 10, reloadMs: 2000, pellets: 1 },
  });
  await w('strat-smg', 'Strat Smg', {
    buy: 8000,
    weapon: { damage: 12, cooldownMs: 80, range: 25, magazine: 30, reloadMs: 1500, pellets: 1 },
  });
  alice = await person(c, 'alice', [R_WIKI]);
  nobody = await person(c, 'sansdroit', [R_NONE]);
});

describe('/equipement et /progression', () => {
  it('sont déclarées privées, en lecture seule, sous wiki.view, jamais publiables', () => {
    for (const n of ['equipement', 'progression']) {
      expect(getCommandSpec(n)).toMatchObject({ required: ['wiki.view'], writes: false, shareable: false });
    }
  });

  it('/equipement répartit le budget avec les montants des fiches et un lien vers le site', async () => {
    const i = await slash(c, 'equipement', alice.id, { budget: '50k' });
    expect(i.deferred).toBe(1);
    expect(i.text).toContain(`Équipement pour ${fmtMoney(50_000)}`);
    expect(i.text).toContain('Strat Smg');
    expect(i.text).toContain('/strategie?onglet=equipement');
  });

  it('/equipement refuse un budget illisible sans rien calculer', async () => {
    const i = await slash(c, 'equipement', alice.id, { budget: 'beaucoup' });
    expect(i.text).toContain('Budget non compris');
  });

  it('/progression ordonne les objectifs reconnus, additionne déblocage + achat et signale les inconnus', async () => {
    const i = await slash(c, 'progression', alice.id, { objectifs: 'Strat Rifle, Strat Smg, Machin Inconnu' });
    expect(i.text).toContain('Progression conseillée');
    expect(i.text).toContain('Coût total connu');
    expect(i.text).toContain(fmtMoney(138_000)); // (déblocage 90 000 + achat 40 000) + 8 000
    expect(i.text).toContain('Machin Inconnu');
    expect(i.text).toContain('non reconnu');
    expect(i.text.indexOf('Strat Smg')).toBeLessThan(i.text.indexOf('Strat Rifle'));
  });

  it('/progression sans objectif reconnu répond par une précision, sans inventer', async () => {
    const i = await slash(c, 'progression', alice.id, { objectifs: 'zzzzz' });
    expect(i.text).toContain('Aucun objectif reconnu');
  });

  it('refusent sans wiki.view', async () => {
    for (const [name, opts] of [
      ['equipement', { budget: '50000' }],
      ['progression', { objectifs: 'Strat Rifle' }],
    ] as const) {
      const i = await slash(c, name, nobody.id, opts);
      expect(i.text).not.toContain('Strat');
    }
  });

  it('une commande de l’assistant (/arme) propose le lien vers ZOBIUM STRATEGY correspondant', async () => {
    const i = await slash(c, 'arme', alice.id, { budget: '50000' });
    const links = JSON.stringify((i.last as { components: unknown }).components);
    expect(links).toContain('/strategie?onglet=armes');
  });
});
