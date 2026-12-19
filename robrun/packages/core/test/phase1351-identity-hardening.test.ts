import { beforeEach, describe, expect, it } from 'vitest';
import { identity as id, progression as pg } from '../src';
import { xpForLevel } from '../src/progression/curve';
import { reconcileUser } from '../src/progression/engine';
import { botPrisma, resetDb, testPrisma } from '../../../test-support/db';

/**
 * Phase 13.5.1 — durcissement d'IDENTITY : vue d'administration filtrée, secrets, compteurs, nettoyage persistant des éléments équipés devenus
 * indisponibles, devise (caractères invisibles et abusifs), clé étrangère, droits PostgreSQL du bot par colonnes.
 */
const p = testPrisma();
const NOW = new Date();
const actor = { discordId: '999999999999999999', name: 'admin' };
let seq = 0;
async function member(name: string) {
  seq++;
  return p.user.create({ data: { discordId: `2${String(seq).padStart(17, '0')}`, username: name, inGuild: true } });
}
async function giveXp(userId: string, points: number) {
  await p.xpEvent.create({ data: { userId, ruleKey: 'academy.module', sourceRef: `h${++seq}`, points, kind: 'AWARD', occurredAt: NOW } });
}
const viewer = (userId: string, canFinance = false) => ({ userId, canFinance });
const collection = async (userId: string, canFinance = false) => (await id.getCollection(p, viewer(userId, canFinance), NOW))!;
const ALL = { canFinance: true, canManage: true };

beforeEach(async () => {
  await resetDb();
  await pg.saveSettings(p, { enabled: true, rankingsEnabled: true }, actor);
});

describe('vue d’administration : confidentialité financière et secrets', () => {
  it('sans contributions.view, aucun titre financier, aucune condition ni aucun effectif qui en dérive', async () => {
    const u = await member('finance');
    await p.progressionProfile.upsert({
      where: { userId: u.id },
      create: { userId: u.id, equippedTitle: 'bienfaiteur' },
      update: { equippedTitle: 'bienfaiteur' },
    });
    const full = await id.getAdminOverview(p, new Set(), ALL);
    const open = await id.getAdminOverview(p, new Set(), { canFinance: false, canManage: true });
    expect(full.catalogue.some((c) => c.id === 'title:bienfaiteur')).toBe(true);
    expect(full.stats.byKind.title?.['title:bienfaiteur']).toBe(1);
    expect(open.catalogue.some((c) => c.id === 'title:bienfaiteur')).toBe(false);
    expect(JSON.stringify(open)).not.toContain('bienfaiteur');
  });

  it('sans settings.manage, les récompenses secrètes sont omises en entier (nom, condition, effectif) ; seul leur nombre est indiqué', async () => {
    const hidden = await id.getAdminOverview(p, new Set(), { canFinance: true, canManage: false });
    const shown = await id.getAdminOverview(p, new Set(), ALL);
    const secretIds = shown.catalogue.filter((c) => c.secret).map((c) => c.id);
    expect(secretIds.length).toBeGreaterThan(0);
    for (const sid of secretIds) {
      expect(hidden.catalogue.some((c) => c.id === sid)).toBe(false);
      expect(JSON.stringify(hidden)).not.toContain(sid);
    }
    expect(hidden.hiddenSecrets).toBe(secretIds.length);
    expect(shown.hiddenSecrets).toBe(0);
  });

  it('par défaut (aucun accès précisé), la vue est la plus restreinte', async () => {
    const o = await id.getAdminOverview(p, new Set());
    expect(o.catalogue.some((c) => c.secret)).toBe(false);
    expect(o.catalogue.some((c) => c.id === 'title:bienfaiteur')).toBe(false);
  });
});

describe('secrets : les compteurs ne révèlent pas leur nombre', () => {
  it('un secret verrouillé n’entre pas dans les totaux ; une fois découvert, il compte', async () => {
    const u = await member('compteur');
    const before = await collection(u.id);
    const secrets = before.items.filter((i) => i.secret && i.locked && i.kind === 'special');
    expect(secrets.length).toBeGreaterThan(0);
    const visible = before.items.filter((i) => i.kind === 'special' && !(i.secret && i.locked)).length;
    expect(before.counts.special.total).toBe(visible);
    await p.trophyAward.create({ data: { userId: u.id, trophyKey: 'secret-bibliothecaire', tier: 1 } });
    const after = await collection(u.id);
    expect(after.counts.special.total).toBe(visible + 1);
    expect(after.counts.special.unlocked).toBe(1);
  });
});

describe('aucun cosmétique indisponible ne reste équipé', () => {
  it('une correction d’accomplissement retire de la base le cadre, le titre et la vitrine devenus indisponibles', async () => {
    const u = await member('corrige');
    await giveXp(u.id, xpForLevel(12));
    // Trophée octroyé automatiquement mais que les données réelles ne justifient pas : la réconciliation le révoque.
    await p.trophyAward.create({ data: { userId: u.id, trophyKey: 'presence', tier: 3, source: 'AUTO' } });
    await id.saveIdentity(p, viewer(u.id), { expectedVersion: 0, frame: 'frame:operateur', showcase: ['presence'] }, NOW);
    expect((await p.identityProfile.findUniqueOrThrow({ where: { userId: u.id } })).frameKey).toBe('operateur');
    await reconcileUser(p, u.id, { now: NOW, force: true, silent: true });
    const row = await p.identityProfile.findUniqueOrThrow({ where: { userId: u.id } });
    expect(row.frameKey).toBeNull();
    expect(row.version).toBe(2); // la version avance : un atelier resté ouvert reçoit un 409
    expect((await p.progressionProfile.findUniqueOrThrow({ where: { userId: u.id } })).showcase).toEqual([]);
    await expect(id.saveIdentity(p, viewer(u.id), { expectedVersion: 1, accent: 'accent:azur' }, NOW)).rejects.toMatchObject({
      status: 409,
    });
  });

  it('le retrait d’un cosmétique par l’administration le retire de TOUS les membres qui le portent (cadre, bannière, couleur, titre)', async () => {
    const a = await member('porteur-a');
    const b = await member('porteur-b');
    for (const u of [a, b]) await giveXp(u.id, xpForLevel(30));
    for (const u of [a, b])
      await id.saveIdentity(
        p,
        viewer(u.id),
        { expectedVersion: 0, accent: 'accent:azur', frame: 'frame:acier', title: 'nouvelle-recrue' },
        NOW,
      );
    await id.setCosmeticDisabled(p, actor, 'accent:azur', true);
    await id.setCosmeticDisabled(p, actor, 'frame:acier', true);
    for (const u of [a, b]) {
      const r = await p.identityProfile.findUniqueOrThrow({ where: { userId: u.id } });
      expect(r.accentKey).toBeNull();
      expect(r.frameKey).toBeNull();
    }
    await expect(id.setCosmeticDisabled(p, actor, 'title:nouvelle-recrue', true)).rejects.toMatchObject({ status: 409 });
  });

  it('dans les listes, un élément conditionné par une mesure que le membre ne remplit pas retombe sur le défaut', async () => {
    const u = await member('menteur');
    // Inséré directement (comme après une correction non réconciliée) : la bannière « bibliothèque » exige un module d'Académie terminé.
    await p.identityProfile.create({ data: { userId: u.id, version: 1, bannerKey: 'bibliotheque' } });
    const m = await id.appearancesFor(p, viewer(u.id), [u.id]);
    expect(m.get(u.id)!.banner.id).toBe('banner:quartier-general');
    await p.progressionProfile.upsert({
      where: { userId: u.id },
      create: { userId: u.id, visibility: 'CLAN' },
      update: { visibility: 'CLAN' },
    });
    const cards = await id.miniCardsFor(p, viewer(u.id), [u.id]);
    expect(cards.get(u.id)!.appearance.banner.id).toBe('banner:quartier-general');
  });
});

describe('devise : caractères invisibles et abusifs', () => {
  it('conserve les caractères légitimes', () => {
    const ok = 'Café crème ❤️ 👨‍👩‍👧 1️⃣ 🏴󠁧󠁢󠁥󠁮󠁧󠁿 日本語 Ça va, très bien ! naïve';
    expect(id.sanitizeBio(ok)).toBe(ok.normalize('NFC'));
    expect(id.sanitizeBio('Hồ Chí Minh — Việt Nam')).toBe('Hồ Chí Minh — Việt Nam'.normalize('NFC'));
  });
  it.each([
    ['remplisseurs et espaces invisibles', 'a\u200b\u3164b\u2800c\u00adx\u2063y', 'a b cx y'],
    ['sélecteurs de variation répétés', 'a\uFE0F\uFE0F\uFE0Fb', 'ab'],
    ['sélecteur d’émoji unique conservé, le reste retiré', '❤\uFE0F\uFE0F\uFE0F', '❤️'],
    ['jonctions entre non-pictogrammes', 'a\u200d\u200db', 'ab'],
    ['signes combinants empilés', 'z\u0300\u0301\u0302\u0303\u0304\u0305', 'z\u0300\u0301'.normalize('NFC')],
    ['étiquettes isolées (texte caché)', 'x\u{e0041}\u{e0042}y', 'xy'],
    ['réorientation du texte', 'salut\u202e tout', 'salut tout'],
  ])('retire : %s', (_n, input, out) => {
    expect(id.sanitizeBio(input)).toBe(out);
  });
  it('une devise faite uniquement de caractères invisibles devient vide', () => {
    expect(id.sanitizeBio('\u200b\u3164\u2800\ufe0f\u2063')).toBe('');
  });
  it('refuse toujours liens et mentions, même après nettoyage', () => {
    expect(() => id.sanitizeBio('htt\u00adps://exemple.fr')).toThrow();
    expect(() => id.sanitizeBio('@\u00adeveryone')).toThrow();
    expect(() => id.sanitizeBio('w\u3164ww.exemple.fr')).toThrow(); // un remplisseur invisible ne masque pas un lien
  });
});

describe('clé étrangère IdentityProfile → User', () => {
  it('refuse une ligne orpheline', async () => {
    await expect(p.$executeRawUnsafe(`INSERT INTO "IdentityProfile"("userId","bio") VALUES ('fantome','x')`)).rejects.toThrow(
      /foreign key|23503/i,
    );
  });
  it('la suppression d’un membre emporte son identité', async () => {
    const u = await member('partant');
    await id.savePrefs(p, u.id, { density: 'compact' });
    expect(await p.identityProfile.count({ where: { userId: u.id } })).toBe(1);
    await p.$executeRawUnsafe(`DELETE FROM "User" WHERE id = '${u.id}'`);
    expect(await p.identityProfile.count({ where: { userId: u.id } })).toBe(0);
  });
});

describe.runIf(Boolean(process.env.TEST_BOT_DATABASE_URL))('rôle PostgreSQL du bot — IdentityProfile par colonnes', () => {
  it('lit les colonnes d’apparence mais jamais la présentation, les préférences ni la version', async () => {
    const u = await member('lecteur-bot');
    await id.saveIdentity(p, viewer(u.id), { expectedVersion: 0, accent: 'accent:azur', bio: 'Secret de présentation' }, NOW);
    const bot = botPrisma();
    const rows = await bot.identityProfile.findMany({
      where: { userId: u.id },
      select: { userId: true, accentKey: true, frameKey: true, bannerKey: true },
    });
    expect(rows[0]?.accentKey).toBe('azur');
    await expect(bot.identityProfile.findMany({ where: { userId: u.id }, select: { bio: true } })).rejects.toThrow(
      /permission denied|42501/i,
    );
    await expect(bot.identityProfile.findMany({ where: { userId: u.id }, select: { prefs: true } })).rejects.toThrow(
      /permission denied|42501/i,
    );
    await expect(bot.identityProfile.findUnique({ where: { userId: u.id } })).rejects.toThrow(/permission denied|42501/i);
    await expect(bot.identityProfile.updateMany({ where: { userId: u.id }, data: { accentKey: 'sauge' } })).rejects.toThrow(
      /permission denied|42501/i,
    );
  });
  it('la lecture groupée du cœur (couleur d’accent des embeds) fonctionne sous ce rôle', async () => {
    const u = await member('embed');
    await giveXp(u.id, xpForLevel(5));
    await id.saveIdentity(p, viewer(u.id), { expectedVersion: 0, accent: 'accent:azur' }, NOW);
    const a = await id.appearancesFor(botPrisma(), { userId: u.id, canFinance: false, readOnly: true }, [u.id]);
    expect(a.get(u.id)!.accent.id).toBe('accent:azur');
  });
});
