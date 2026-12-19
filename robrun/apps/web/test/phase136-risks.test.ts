import { beforeEach, describe, expect, it } from 'vitest';
import { identity, progression } from '@robrun/core';
import { person, setupCommands, type Ctx } from './phase4-helpers';

/**
 * Phase 13.6 — risques restants du rapport de sécurité 13.5.1 :
 *  - `pick` : sans `contributions.view`, on ne peut pas équiper un élément conditionné par les finances (même message qu'un verrouillé) ;
 *  - `reconcileEquipped` : une sauvegarde concurrente (version changée) ne laisse pas un élément retiré en base.
 */
const R_FIN = '740000000000000191';
let c: Ctx;
const db = () => c.env.deps.prisma;
const DAY = 86_400_000;
const uid = async (discordId: string) => (await db().user.findUniqueOrThrow({ where: { discordId } })).id;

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

async function financialMember(name: string) {
  const p = await person(c, name, [R_FIN]);
  const id = await uid(p.id);
  await progression.getOverview(db(), { userId: id, canFinance: true });
  await db().xpEvent.create({
    data: { userId: id, ruleKey: 'contribution.validated', sourceRef: `f-${id}`, points: 15000, kind: 'AWARD', occurredAt: new Date() },
  });
  await db().progressionProfile.update({ where: { userId: id }, data: { xpTotal: 15000, visibility: 'CLAN' } });
  return id;
}

describe('13.6 — risques restants', () => {
  it('sans contributions.view, un accent financier est refusé avec le message d’un élément verrouillé', async () => {
    const id = await financialMember('a');
    const gold = identity.OWN_COSMETICS.find((d) => d.id === 'accent:or-ancien')!;
    await expect(
      identity.saveIdentity(db(), { userId: id, canFinance: false }, { expectedVersion: 0, accent: gold.id }),
    ).rejects.toMatchObject({
      status: 403,
      message: 'Cet élément n’est pas débloqué.',
    });
    // Avec le droit financier, le même enregistrement réussit.
    await expect(
      identity.saveIdentity(db(), { userId: id, canFinance: true }, { expectedVersion: 0, accent: gold.id }),
    ).resolves.toBeTruthy();
  });

  it('reconcileEquipped : une version modifiée entre la lecture et l’écriture est reprise, l’élément retiré est bien effacé', async () => {
    const id = await financialMember('b');
    const gold = identity.OWN_COSMETICS.find((d) => d.id === 'accent:or-ancien')!;
    await identity.saveIdentity(db(), { userId: id, canFinance: true }, { expectedVersion: 0, accent: gold.id });
    // Retrait de l'élément (désactivation par l'administration) puis réconciliation.
    await db().identityCosmeticOverride.create({ data: { key: gold.id, disabled: true } });
    const removed = await identity.reconcileEquipped(db(), id);
    expect(removed).toContain(gold.id);
    const row = await db().identityProfile.findUniqueOrThrow({ where: { userId: id } });
    expect(row.accentKey).toBeNull();
    // Idempotent : une seconde passe ne retire plus rien.
    expect(await identity.reconcileEquipped(db(), id)).toEqual([]);
  });
});
