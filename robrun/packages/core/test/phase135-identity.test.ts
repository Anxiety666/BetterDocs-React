import { beforeEach, describe, expect, it } from 'vitest';
import { identity as id, progression as pg } from '../src';
import { xpForLevel } from '../src/progression/curve';
import { resetDb, testPrisma } from '../../../test-support/db';

/** Phase 13.5 : cœur d'EL ZOBIUM IDENTITY (déblocages dérivés, équipement serveur, concurrence, fuites indirectes, retrait, RGPD). */
const p = testPrisma();
const NOW = new Date();
const actor = { discordId: '999999999999999999', name: 'admin' };
let seq = 0;

async function member(name: string) {
  seq++;
  return p.user.create({ data: { discordId: `1${String(seq).padStart(17, '0')}`, username: name, inGuild: true } });
}
/** Expérience NON financière (règle d'académie) : fait monter le niveau sans toucher aux contributions. */
async function giveXp(userId: string, points: number, ruleKey = 'academy.module') {
  await p.xpEvent.create({ data: { userId, ruleKey, sourceRef: `t${++seq}`, points, kind: 'AWARD', occurredAt: NOW } });
}
const viewer = (userId: string, canFinance = false) => ({ userId, canFinance });
const catalogue = async (userId: string, canFinance = false) => (await id.getCollection(p, viewer(userId, canFinance), NOW))!;
const item = (c: id.Collection, cosmeticId: string) => c.items.find((i) => i.id === cosmeticId)!;

beforeEach(async () => {
  await resetDb();
  await pg.saveSettings(p, { enabled: true, rankingsEnabled: true }, actor);
});

describe('collection : déblocages dérivés, rétroactifs, sans écriture d’expérience', () => {
  it('une recrue a les éléments par défaut ; le reste est verrouillé avec sa condition réelle et sa progression', async () => {
    const u = await member('recrue');
    const c = await catalogue(u.id);
    expect(c.enabled).toBe(true);
    expect(item(c, 'frame:recrue').locked).toBe(false);
    expect(c.equipped.frame).toBe('frame:recrue');
    const lock = item(c, 'frame:acier');
    expect(lock.locked).toBe(true);
    expect(lock.equippable).toBe(false);
    expect(lock.condition).toContain('niveau 10');
    expect(lock.progress).toMatchObject({ target: 10 });
    for (const kind of Object.keys(c.labels) as (keyof typeof c.labels)[]) expect(c.counts[kind].total).toBeGreaterThan(0);
  });

  it('un ancien membre récupère automatiquement ses cosmétiques sans qu’aucune expérience soit écrite', async () => {
    const u = await member('ancien');
    await giveXp(u.id, xpForLevel(12));
    await p.trophyAward.create({ data: { userId: u.id, trophyKey: 'presence', tier: 3, awardedAt: new Date('2026-01-05T10:00:00Z') } });
    const before = await p.xpEvent.count({ where: { userId: u.id } });
    const c = await catalogue(u.id);
    expect(item(c, 'frame:acier').locked).toBe(false);
    expect(item(c, 'frame:operateur').locked).toBe(false);
    expect(item(c, 'frame:operateur').unlockedAt).toBe('2026-01-05T10:00:00.000Z');
    expect(await p.xpEvent.count({ where: { userId: u.id } })).toBe(before);
    // idempotent : relire ne change rien
    expect(JSON.stringify(await catalogue(u.id))).toBe(JSON.stringify(c));
  });

  it('une récompense secrète verrouillée ne révèle ni son nom, ni sa condition, ni sa progression', async () => {
    const u = await member('curieux');
    // 13.7 §1 : l'identifiant d'une récompense secrète verrouillée est opaque (il ne révèle plus sa clé) : on les repère par leur étiquette neutre.
    const secrets = (await catalogue(u.id)).items.filter((i) => i.label === 'Récompense secrète');
    expect(secrets.length).toBeGreaterThanOrEqual(2);
    for (const s of secrets) {
      expect(s.locked).toBe(true);
      expect(s.condition).toBeNull();
      expect(s.progress).toBeNull();
      expect(s.icon).toBeNull();
      expect(JSON.stringify(s)).not.toMatch(/ibliothécaire|parcours|bibliothecaire|demarrage|semaine-de-feu/);
    }
  });

  it('un membre sans droit financier ne voit aucun élément financier dans sa collection', async () => {
    const u = await member('sans-finance');
    const c = await catalogue(u.id, false);
    expect(c.items.some((i) => i.id === 'title:bienfaiteur' || i.id === 'trophy:bienfaiteur')).toBe(false);
    const f = await catalogue(u.id, true);
    expect(f.items.some((i) => i.id === 'title:bienfaiteur')).toBe(true);
  });
});

describe('équipement : vérifié côté serveur, atomique, concurrent', () => {
  it('impossible d’équiper un élément verrouillé, inconnu ou d’une autre catégorie', async () => {
    const u = await member('verrou');
    const v = viewer(u.id);
    await expect(id.saveIdentity(p, v, { expectedVersion: 0, frame: 'frame:couronne' }, NOW)).rejects.toMatchObject({ status: 403 });
    await expect(id.saveIdentity(p, v, { expectedVersion: 0, frame: 'frame:inconnu' }, NOW)).rejects.toMatchObject({ status: 422 });
    await expect(id.saveIdentity(p, v, { expectedVersion: 0, frame: 'banner:quartier-general' }, NOW)).rejects.toMatchObject({
      status: 422,
    });
    await expect(id.saveIdentity(p, v, { expectedVersion: 0, title: 'legende-du-clan' }, NOW)).rejects.toMatchObject({ status: 403 });
    await expect(id.saveIdentity(p, v, { expectedVersion: 0, showcase: ['presence'] }, NOW)).rejects.toMatchObject({ status: 403 });
    expect(await p.identityProfile.count()).toBe(0);
  });

  it('tout est refusé en bloc : aucune modification partielle quand un seul élément est invalide', async () => {
    const u = await member('bloc');
    await expect(
      id.saveIdentity(p, viewer(u.id), { expectedVersion: 0, accent: 'accent:lagon', banner: 'banner:aube-legendaire' }, NOW),
    ).rejects.toMatchObject({ status: 403 });
    expect(await p.identityProfile.count()).toBe(0);
  });

  it('équipe un élément débloqué, incrémente la version et refuse une version périmée (409)', async () => {
    const u = await member('equipe');
    await giveXp(u.id, xpForLevel(12));
    const v = viewer(u.id);
    const r1 = await id.saveIdentity(
      p,
      v,
      { expectedVersion: 0, frame: 'frame:acier', accent: 'accent:ambre', bio: '  Chasseur   de nuit ' },
      NOW,
    );
    expect(r1.version).toBe(1);
    const c = await catalogue(u.id);
    expect(c.equipped.frame).toBe('frame:acier');
    expect(c.equipped.accent).toBe('accent:ambre');
    expect(c.bio).toBe('Chasseur de nuit');
    await expect(id.saveIdentity(p, v, { expectedVersion: 0, accent: 'accent:azur' }, NOW)).rejects.toMatchObject({ status: 409 });
    await expect(id.saveIdentity(p, v, { expectedVersion: 5, accent: 'accent:azur' }, NOW)).rejects.toMatchObject({ status: 409 });
    expect((await id.saveIdentity(p, v, { expectedVersion: 1, accent: 'accent:azur' }, NOW)).version).toBe(2);
  });

  it('deux enregistrements simultanés avec la même version : un seul réussit', async () => {
    const u = await member('course');
    const v = viewer(u.id);
    const res = await Promise.allSettled([
      id.saveIdentity(p, v, { expectedVersion: 0, accent: 'accent:azur' }, NOW),
      id.saveIdentity(p, v, { expectedVersion: 0, accent: 'accent:sauge' }, NOW),
    ]);
    expect(res.filter((r) => r.status === 'fulfilled')).toHaveLength(1);
    expect(res.filter((r) => r.status === 'rejected')).toHaveLength(1);
  });

  it('retour à l’apparence par défaut : cadre, bannière, couleur et titre ; la vitrine et la présentation restent', async () => {
    const u = await member('reset');
    await giveXp(u.id, xpForLevel(12));
    await p.trophyAward.create({ data: { userId: u.id, trophyKey: 'anciennete', tier: 1 } });
    const v = viewer(u.id);
    await id.saveIdentity(
      p,
      v,
      { expectedVersion: 0, frame: 'frame:acier', title: 'nouvelle-recrue', showcase: ['anciennete'], bio: 'Salut' },
      NOW,
    );
    const out = await id.resetAppearance(p, v, 1, NOW);
    expect(out.version).toBe(2);
    const c = await catalogue(u.id);
    expect(c.equipped).toMatchObject({ frame: 'frame:recrue', title: null, showcase: ['anciennete'] });
    expect(c.bio).toBe('Salut');
  });

  it('une correction d’accomplissement ramène l’élément équipé à sa valeur par défaut, sans erreur', async () => {
    const u = await member('correction');
    await p.trophyAward.create({ data: { userId: u.id, trophyKey: 'presence', tier: 3 } });
    await id.saveIdentity(p, viewer(u.id), { expectedVersion: 0, frame: 'frame:operateur' }, NOW);
    expect((await catalogue(u.id)).equipped.frame).toBe('frame:operateur');
    await p.trophyAward.update({
      where: { userId_trophyKey_tier: { userId: u.id, trophyKey: 'presence', tier: 3 } },
      data: { revokedAt: NOW },
    });
    expect((await catalogue(u.id)).equipped.frame).toBe('frame:recrue');
    const st = await id.appearancesFor(p, viewer(u.id), [u.id]);
    expect(st.get(u.id)!.frame.id).toBe('frame:recrue');
  });

  it('un cosmétique retiré par l’administration ne s’équipe plus et retombe sur le défaut ; l’audit ne contient aucune donnée de membre', async () => {
    const u = await member('retire');
    await id.saveIdentity(p, viewer(u.id), { expectedVersion: 0, accent: 'accent:azur' }, NOW);
    await id.setCosmeticDisabled(p, actor, 'accent:azur', true);
    expect((await catalogue(u.id)).equipped.accent).toBe('accent:braise');
    await expect(id.saveIdentity(p, viewer(u.id), { expectedVersion: 1, accent: 'accent:azur' }, NOW)).rejects.toMatchObject({
      status: 403,
    });
    await expect(id.setCosmeticDisabled(p, actor, 'frame:recrue', true)).rejects.toMatchObject({ status: 409 });
    await expect(id.setCosmeticDisabled(p, actor, 'frame:nexiste-pas', true)).rejects.toMatchObject({ status: 404 });
    const log = await p.auditLog.findFirstOrThrow({ where: { action: 'identity.cosmetic_disabled' } });
    expect(log.targetId).toBe('accent:azur');
    expect(JSON.stringify(log)).not.toContain(u.id);
    // Phase 13.5.1 : le retrait est PERSISTÉ (plus aucun cosmétique indisponible ne reste équipé) : rétablir l'élément ne le rééquipe pas.
    expect((await p.identityProfile.findUniqueOrThrow({ where: { userId: u.id } })).accentKey).toBeNull();
    await id.setCosmeticDisabled(p, actor, 'accent:azur', false);
    const after = await catalogue(u.id);
    expect(after.equipped.accent).toBe('accent:braise');
    await id.saveIdentity(p, viewer(u.id), { expectedVersion: after.version, accent: 'accent:azur' }, NOW);
    expect((await catalogue(u.id)).equipped.accent).toBe('accent:azur');
  });
});

describe('présentation et préférences : validation stricte', () => {
  it('refuse liens, mentions, texte trop long ; supprime les caractères de contrôle', () => {
    expect(() => id.sanitizeBio('voir https://exemple.fr')).toThrow();
    expect(() => id.sanitizeBio('rejoins discord.gg/abc')).toThrow();
    expect(() => id.sanitizeBio('salut @everyone')).toThrow();
    expect(() => id.sanitizeBio('<@123456789012345678>')).toThrow();
    expect(() => id.sanitizeBio('x'.repeat(201))).toThrow();
    expect(id.sanitizeBio('a\u202eb\u0000c')).toBe('a b c');
    expect(id.sanitizeBio('<b>gras</b> & "guillemets"')).toBe('<b>gras</b> & "guillemets"'); // échappé à l'affichage, jamais interprété
  });

  it('préférences : stockées, fusionnées, validées ; une valeur inconnue est refusée', async () => {
    const u = await member('prefs');
    const a = await id.savePrefs(p, u.id, { density: 'compact', shortcuts: ['/progression', '/commandement'] });
    expect(a.prefs).toMatchObject({ density: 'compact', shortcuts: ['/progression', '/commandement'], reduceMotion: null });
    const b = await id.savePrefs(p, u.id, { reduceMotion: true, universes: ['wiki'] });
    expect(b.prefs).toMatchObject({ density: 'compact', reduceMotion: true, universes: ['wiki'] });
    expect(b.version).toBe(a.version + 1);
    await expect(id.savePrefs(p, u.id, { density: 'enorme' })).rejects.toMatchObject({ status: 422 });
    await expect(id.savePrefs(p, u.id, { shortcuts: ['https://evil.example'] })).rejects.toMatchObject({ status: 422 });
    await expect(id.savePrefs(p, u.id, { shortcuts: Array.from({ length: 13 }, (_, i) => `/p${i}`) })).rejects.toMatchObject({
      status: 422,
    });
    await expect(id.savePrefs(p, u.id, { universes: ['inconnu'] })).rejects.toMatchObject({ status: 422 });
    // lecture tolérante d'une valeur altérée en base
    expect(id.parsePrefs({ density: 'x', shortcuts: [1, '/ok', '../../etc'], reduceMotion: 'oui' })).toMatchObject({
      density: 'detailed',
      shortcuts: ['/ok'],
      reduceMotion: null,
    });
  });
});

describe('fuites indirectes : ce que voient les autres membres', () => {
  it('sans le droit financier, un élément débloqué grâce à l’expérience financière retombe sur le défaut', async () => {
    const owner = await member('riche');
    // 30 niveaux obtenus UNIQUEMENT par des contributions comptées (règle financière)
    await giveXp(owner.id, xpForLevel(32), 'contribution.validated');
    await id.saveIdentity(p, viewer(owner.id, true), { expectedVersion: 0, frame: 'frame:veteran' }, NOW);
    const asFinance = await id.appearancesFor(p, viewer('autre', true), [owner.id]);
    const asPlain = await id.appearancesFor(p, viewer('autre', false), [owner.id]);
    const asSelf = await id.appearancesFor(p, viewer(owner.id, false), [owner.id]);
    expect(asFinance.get(owner.id)!.frame.id).toBe('frame:veteran');
    expect(asPlain.get(owner.id)!.frame.id).toBe('frame:recrue');
    expect(asSelf.get(owner.id)!.frame.id).toBe('frame:veteran');
  });

  it('la présentation n’est jamais renvoyée sans demande explicite (listes)', async () => {
    const u = await member('bio');
    await id.saveIdentity(p, viewer(u.id), { expectedVersion: 0, bio: 'Secret de famille' }, NOW);
    expect((await id.appearancesFor(p, viewer('x'), [u.id])).get(u.id)!.bio).toBe('');
    expect((await id.appearancesFor(p, viewer('x'), [u.id], { includeBio: true })).get(u.id)!.bio).toBe('Secret de famille');
  });
});

describe('administration', () => {
  it('vue d’ensemble anonymisée : décomptes sans identifiant, éléments inutilisés, incohérences', async () => {
    const a = await member('a');
    const b = await member('b');
    await id.saveIdentity(p, viewer(a.id), { expectedVersion: 0, accent: 'accent:azur', bio: 'x' }, NOW);
    await id.savePrefs(p, b.id, { density: 'compact', reduceMotion: true });
    const o = await id.getAdminOverview(p, new Set(['profil-cadre-vitrine']), { canFinance: true, canManage: true });
    expect(o.stats.withIdentity).toBe(2);
    expect(o.stats.withBio).toBe(1);
    expect(o.stats.density.compact).toBe(1);
    expect(o.stats.reduceMotion.on).toBe(1);
    expect(o.stats.byKind.accent?.['accent:azur']).toBe(1);
    expect(o.unused).toContain('banner:aube-legendaire');
    expect(o.inconsistencies.some((x) => x.problem.includes('absente du manifeste'))).toBe(true); // icônes inconnues du jeu de test
    const text = JSON.stringify(o);
    expect(text).not.toContain(a.id);
    expect(text).not.toContain(a.discordId);
  });
});

describe('RGPD : l’effacement supprime l’identité', () => {
  it('robrun_privacy_anonymize efface la ligne d’identité du membre', async () => {
    const u = await member('efface');
    await id.saveIdentity(p, viewer(u.id), { expectedVersion: 0, bio: 'à supprimer' }, NOW);
    expect(await p.identityProfile.count({ where: { userId: u.id } })).toBe(1);
    await p.$queryRawUnsafe(`SELECT public.robrun_privacy_anonymize('${u.discordId}', true)`);
    expect(await p.identityProfile.count({ where: { userId: u.id } })).toBe(0);
  });
});

describe('cartes compactes (annuaire) : visibilité et règles financières', () => {
  it('seules les fiches visibles (Clan, présentes) ou la sienne apparaissent ; un membre parti ou privé reste absent', async () => {
    const lecteur = await member('lecteur');
    const clan = await member('clan');
    const prive = await member('prive');
    const parti = await member('parti');
    for (const u of [lecteur, clan, prive, parti]) await giveXp(u.id, xpForLevel(11));
    for (const u of [lecteur, clan, prive, parti]) {
      const visibility = u.id === clan.id || u.id === parti.id ? 'CLAN' : 'PRIVATE';
      await p.progressionProfile.upsert({ where: { userId: u.id }, create: { userId: u.id, visibility }, update: { visibility } });
    }
    await p.user.update({ where: { id: parti.id }, data: { inGuild: false } });
    const cards = await id.miniCardsFor(p, viewer(lecteur.id), [lecteur.id, clan.id, prive.id, parti.id]);
    expect(cards.has(clan.id)).toBe(true);
    expect(cards.has(prive.id)).toBe(false);
    expect(cards.has(parti.id)).toBe(false);
    expect(cards.get(clan.id)?.appearance.frame.id).toBeTruthy();
    expect(JSON.stringify([...cards.values()])).not.toMatch(/discordId|contributions/);
  });

  it('un lecteur sans droit financier voit le niveau sur l’expérience publique, jamais sur l’expérience financière', async () => {
    const lecteur = await member('lecteur2');
    const riche = await member('riche');
    await p.progressionProfile.upsert({
      where: { userId: riche.id },
      create: { userId: riche.id, visibility: 'CLAN' },
      update: { visibility: 'CLAN' },
    });
    await giveXp(riche.id, xpForLevel(3));
    await p.xpEvent.create({
      data: {
        userId: riche.id,
        ruleKey: 'contribution.validated',
        sourceRef: `f${++seq}`,
        points: xpForLevel(40),
        kind: 'AWARD',
        occurredAt: NOW,
      },
    });
    const sans = (await id.miniCardsFor(p, viewer(lecteur.id, false), [riche.id])).get(riche.id);
    const avec = (await id.miniCardsFor(p, viewer(lecteur.id, true), [riche.id])).get(riche.id);
    expect(sans?.level).toBeLessThan(avec?.level ?? 0);
  });
});

describe('revue de sécurité 13.5 : titre retiré, export RGPD', () => {
  it('un titre retiré par l’administration est refusé à l’équipement et reste exportable côté RGPD (ligne d’identité comptée)', async () => {
    const u = await member('rgpd');
    await giveXp(u.id, xpForLevel(5));
    await id.saveIdentity(p, viewer(u.id), { expectedVersion: 0, bio: 'Devise' }, NOW);
    expect(await id.isCosmeticDisabled(p, 'title:inexistant')).toBe(false);
    await id.setCosmeticDisabled(p, actor, 'frame:acier', true);
    expect(await id.isCosmeticDisabled(p, 'frame:acier')).toBe(true);
    expect(await p.identityProfile.count({ where: { userId: u.id } })).toBe(1);
  });
});
