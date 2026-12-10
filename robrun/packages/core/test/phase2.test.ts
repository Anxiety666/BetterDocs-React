import { beforeEach, describe, expect, it } from 'vitest';
import {
  DiscordClient,
  PERMISSION_DEFINITIONS,
  PERMISSION_KEYS,
  applyMemberState,
  checkLogo,
  cleanText,
  contrastRatio,
  getPermissionDefinition,
  hasForbiddenChars,
  isSensitive,
  reconcileGuild,
  sanitizeErrorMessage,
  snapshotFromMember,
  textOn,
  validateProfileInput,
  validateSettingsPatch,
  SITE_BACKGROUND,
} from '../src';
import { resetDb, testPrisma } from '../../../test-support/db';
import { FakeDiscord, GUILD_ID } from '../../../test-support/fake-discord';
import { noSleep } from '../../../test-support/noop';

const prisma = testPrisma();
beforeEach(resetDb);

describe('catalogue RBAC — permissions de la phase 2', () => {
  const NEW_KEYS = [
    'members.view',
    'members.details.view',
    'profile.update',
    'announcements.view',
    'announcements.create',
    'announcements.update',
    'announcements.archive',
    'settings.view',
    'settings.manage',
    'bot.status.view',
  ];
  it('contient les 10 nouvelles permissions, en plus des 5 existantes inchangées', () => {
    for (const k of NEW_KEYS) expect(PERMISSION_KEYS, k).toContain(k);
    for (const k of ['dashboard.view', 'profile.view', 'admin.access', 'permissions.manage', 'audit.view'])
      expect(PERMISSION_KEYS).toContain(k);
    // Les 15 permissions des phases 1 et 2 sont intactes ; la phase 3 en ajoute 5 (contributions.*), la phase 5 en ajoute 5 (treasury.*), etc. (44 en phase 12 : wiki.view|edit|manage ; 45 avec departures.plan), jamais plus sans test dédié.
    expect(PERMISSION_KEYS).toHaveLength(45);
    expect(new Set(PERMISSION_KEYS).size).toBe(45);
    expect(PERMISSION_KEYS.slice(0, 15)).toEqual(expect.arrayContaining([...NEW_KEYS]));
  });
  it('applique la convention : tout ce qui écrit ou expose des données personnelles/d’administration est sensible', () => {
    const sensitive = NEW_KEYS.filter((k) => isSensitive(k as never));
    expect(sensitive.sort()).toEqual(
      [
        'announcements.archive',
        'announcements.create',
        'announcements.update',
        'bot.status.view',
        'members.details.view',
        'profile.update',
        'settings.manage',
        'settings.view',
      ].sort(),
    );
    expect(isSensitive('members.view')).toBe(false);
    expect(isSensitive('announcements.view')).toBe(false);
    for (const d of PERMISSION_DEFINITIONS.filter((p) => ['create', 'update', 'delete', 'admin'].includes(p.kind)))
      expect(d.sensitive, d.key).toBe(true);
  });
  it('chaque permission a un libellé et une description en français ; une clé inconnue est traitée comme sensible', () => {
    for (const k of NEW_KEYS) {
      const d = getPermissionDefinition(k)!;
      expect(d.label.length).toBeGreaterThan(5);
      expect(d.description.length).toBeGreaterThan(15);
    }
    expect(isSensitive('inconnue.view' as never)).toBe(true);
  });
});

describe('sanitizeErrorMessage — jamais de secret dans l’état affiché', () => {
  // Assemblé à l'exécution : aucun littéral en forme de jeton dans le dépôt.
  const fakeToken = ['MTIzNDU2Nzg5MDEyMzQ1Njc4', 'Gabc12', 'x'.repeat(27)].join('.');
  it('retire jetons, URL, identifiants de connexion, mots de passe, chemins, valeurs secrètes connues', () => {
    const raw = [
      `Bot ${fakeToken} refusé`,
      'connexion postgresql://robrun:hunter2@db.interne:5432/robrun impossible',
      'GET https://discord.com/api/' + 'webhooks/123/abcdef?token=zzz',
      'password=hunter2 secret: topsecretvalue',
      'Authorization: Bearer abc.def.ghi',
      'fichier /home/robrun/app/.env et C:\\Users\\Anne\\robrun\\.env',
      `clé ${'A1b2'.repeat(10)}`,
      'valeur-secrete-connue-123',
    ].join(' | ');
    const out = sanitizeErrorMessage(new Error(raw), ['valeur-secrete-connue-123']);
    for (const leak of [
      fakeToken,
      'hunter2',
      'db.interne',
      'webhooks',
      'topsecretvalue',
      'abc.def.ghi',
      '/home/robrun',
      'Anne',
      'valeur-secrete-connue',
      'A1b2A1b2A1b2',
    ]) {
      expect(out, leak).not.toContain(leak);
    }
    expect(out.length).toBeLessThanOrEqual(240);
  });
  it('reste lisible, borné, et gère les valeurs non-Error', () => {
    expect(sanitizeErrorMessage(new Error('Discord injoignable (délai dépassé)'))).toBe('Error: Discord injoignable (délai dépassé)');
    expect(sanitizeErrorMessage('x'.repeat(5000)).length).toBeLessThanOrEqual(240);
    expect(sanitizeErrorMessage(undefined)).toBe('Erreur inconnue');
    expect(sanitizeErrorMessage({ a: 1 })).toBe('Erreur inconnue');
    expect(sanitizeErrorMessage(new Error('a\nb\u0000c'))).toBe('Error: a b c');
  });
});

describe('texte saisi', () => {
  it('cleanText retire invisibles et inversions de sens, normalise, et respecte le multi-ligne', () => {
    expect(cleanText('  a\u200Bb\u202Ec  ')).toBe('abc');
    expect(cleanText('a   b\n c')).toBe('a b c');
    expect(cleanText('l1  \r\nl2\n\n\n\n\nl3', { multiline: true })).toBe('l1\nl2\n\n\nl3');
    expect(cleanText('e\u0301')).toBe('é');
    expect(hasForbiddenChars('ok')).toBe(false);
    expect(hasForbiddenChars('a\u202Eb')).toBe(true);
  });
  it('validateProfileInput : bornes, motif, effacement', () => {
    expect(validateProfileInput({ robPseudo: 'Ab_1', bio: 'x' })).toEqual({ ok: true, value: { robPseudo: 'Ab_1', bio: 'x' } });
    expect(validateProfileInput({ robPseudo: null, bio: '  ' })).toEqual({ ok: true, value: { robPseudo: null, bio: null } });
    expect(validateProfileInput({})).toEqual({ ok: true, value: {} });
    for (const bad of ['', ' _x'].slice(1).concat(['a'.repeat(33), '<b>', 'a\u200Bb', 'émoji😀'])) {
      const r = validateProfileInput({ robPseudo: bad });
      expect(r.ok, bad).toBe(false);
    }
    expect(validateProfileInput({ bio: '😀'.repeat(500) }).ok).toBe(true); // 500 caractères, pas 500 unités UTF-16
    expect(validateProfileInput({ bio: '😀'.repeat(501) }).ok).toBe(false);
  });
});

describe('réglages — couleur et contraste', () => {
  it('calcule le contraste WCAG et choisit un texte lisible sur la couleur principale', () => {
    expect(contrastRatio('#000000', '#ffffff')).toBeCloseTo(21, 0);
    expect(contrastRatio('#ffffff', '#ffffff')).toBeCloseTo(1, 5);
    expect(textOn('#ffffff')).toBe('#000000');
    expect(textOn('#000000')).toBe('#ffffff');
    expect(contrastRatio('#c0392b', SITE_BACKGROUND)).toBeGreaterThan(3);
  });
  it('refuse toute couleur qui n’est pas #rrggbb ou qui manque de contraste avec le fond', () => {
    for (const bad of ['red', '#abc', '#12345g', '#1234567', 'rgb(1,2,3)', '#000000', '#0d0f12', '#222222', 'url(x)', '#c0392b;x']) {
      expect(validateSettingsPatch({ primaryColor: bad }).ok, bad).toBe(false);
    }
    expect(validateSettingsPatch({ primaryColor: '#C0392B' })).toEqual({ ok: true, value: { primaryColor: '#c0392b' } });
  });
});

describe('logo — validation par octets', () => {
  const png = (w: number, h: number, extra = 0) => {
    const b = Buffer.alloc(33 + extra);
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]).copy(b);
    b.writeUInt32BE(13, 8);
    b.write('IHDR', 12, 'ascii');
    b.writeUInt32BE(w, 16);
    b.writeUInt32BE(h, 20);
    return b;
  };
  it('accepte PNG, JPEG, WebP (VP8, VP8L, VP8X) aux dimensions permises', () => {
    expect(checkLogo(png(64, 32))).toEqual({ ok: true, mime: 'image/png', width: 64, height: 32 });
    const jpeg = Buffer.from([
      0xff, 0xd8, 0xff, 0xe0, 0x00, 0x04, 0x00, 0x00, 0xff, 0xc2, 0x00, 0x11, 0x08, 0x01, 0x00, 0x00, 0x80, 3, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0,
    ]);
    expect(checkLogo(jpeg)).toEqual({ ok: true, mime: 'image/jpeg', width: 128, height: 256 });
    const w = Buffer.alloc(40);
    w.write('RIFF', 0);
    w.write('WEBP', 8);
    w.write('VP8 ', 12);
    w.writeUInt16LE(100, 26);
    w.writeUInt16LE(50, 28);
    expect(checkLogo(w)).toMatchObject({ ok: true, mime: 'image/webp', width: 100, height: 50 });
    w.write('VP8L', 12);
    w.writeUInt32LE((99 & 0x3fff) | ((49 & 0x3fff) << 14), 21);
    expect(checkLogo(w)).toMatchObject({ ok: true, width: 100, height: 50 });
  });
  it('refuse SVG (même avec prologue ou BOM), HTML, GIF, vide, trop lourd, trop petit/grand, tronqué, JPEG sans en-tête de taille', () => {
    const refused: Uint8Array[] = [
      Buffer.from('<svg xmlns="http://www.w3.org/2000/svg"/>'),
      Buffer.from('\uFEFF<?xml version="1.0"?><svg/>'),
      Buffer.from('<!DOCTYPE html><script>1</script>'),
      Buffer.from('GIF89a' + '\0'.repeat(40)),
      Buffer.alloc(0),
      png(64, 64, 300 * 1024),
      png(15, 64),
      png(64, 1025),
      png(0, 0),
      png(64, 64).subarray(0, 20),
      Buffer.from([0xff, 0xd8, 0xff, 0xe0, 0x00, 0x04, 0, 0, 0xff, 0xd9]),
    ];
    for (const [i, bytes] of refused.entries()) expect(checkLogo(bytes).ok, `cas ${i}`).toBe(false);
  });
});

describe('date d’arrivée sur le serveur (joined_at)', () => {
  it('est lue depuis Discord, conservée si absente, et ignorée si invalide', async () => {
    expect(snapshotFromMember({ user: { id: '1', username: 'a' }, roles: [], joined_at: '2026-03-04T05:06:07.000Z' })?.joinedAt).toEqual(
      new Date('2026-03-04T05:06:07.000Z'),
    );
    expect(snapshotFromMember({ user: { id: '1', username: 'a' }, roles: [], joined_at: 'pas une date' })?.joinedAt).toBeUndefined();
    expect(snapshotFromMember({ user: { id: '1', username: 'a' }, roles: [] })?.joinedAt).toBeUndefined();

    const id = '500000000000000010';
    await applyMemberState(
      prisma,
      { discordId: id, username: 'a', roleIds: [], joinedAt: new Date('2026-01-01T00:00:00Z') },
      { guildId: GUILD_ID },
    );
    await applyMemberState(prisma, { discordId: id, username: 'a', roleIds: [] }, { guildId: GUILD_ID }); // inconnue : conservée
    expect((await prisma.user.findUniqueOrThrow({ where: { discordId: id } })).joinedGuildAt).toEqual(new Date('2026-01-01T00:00:00Z'));
    await applyMemberState(
      prisma,
      { discordId: id, username: 'a', roleIds: [], joinedAt: new Date('2026-06-01T00:00:00Z') },
      { guildId: GUILD_ID },
    ); // retour sur le serveur
    expect((await prisma.user.findUniqueOrThrow({ where: { discordId: id } })).joinedGuildAt).toEqual(new Date('2026-06-01T00:00:00Z'));
  });

  it('la réconciliation enregistre la date d’arrivée sans créer de profil de connexion', async () => {
    const fake = new FakeDiscord();
    fake.addMember({ id: '500000000000000011', username: 'nouveau', roles: [], joined_at: '2026-05-05T10:00:00.000Z' });
    fake.addMember({ id: '500000000000000012', username: 'sansdate', roles: [] });
    const client = new DiscordClient({ apiBase: 'https://discord.test/api/v10', botToken: 'bot', fetch: fake.fetch, sleep: noSleep });
    await reconcileGuild({ prisma, client, guildId: GUILD_ID });
    const a = await prisma.user.findUniqueOrThrow({ where: { discordId: '500000000000000011' } });
    expect(a.joinedGuildAt).toEqual(new Date('2026-05-05T10:00:00.000Z'));
    expect(a.firstLoginAt).toBeNull(); // membre du serveur qui n'a jamais utilisé le site
    expect((await prisma.user.findUniqueOrThrow({ where: { discordId: '500000000000000012' } })).joinedGuildAt).toBeNull();
  });
  it('la première connexion d’un membre déjà connu par la synchronisation fixe firstLoginAt une seule fois', async () => {
    const id = '500000000000000021';
    const snap = { discordId: id, username: 'connu', roleIds: [] };
    await applyMemberState(prisma, snap, { guildId: GUILD_ID }); // synchronisation : aucun profil de connexion
    expect((await prisma.user.findUniqueOrThrow({ where: { discordId: id } })).firstLoginAt).toBeNull();

    const t1 = new Date('2026-06-01T10:00:00Z');
    const first = await applyMemberState(prisma, snap, { guildId: GUILD_ID, isLogin: true, now: t1 });
    expect(first?.firstLoginAt).toEqual(t1);
    expect((await prisma.user.findUniqueOrThrow({ where: { discordId: id } })).firstLoginAt).toEqual(t1);

    const t2 = new Date('2026-06-02T10:00:00Z');
    await applyMemberState(prisma, snap, { guildId: GUILD_ID, isLogin: true, now: t2 });
    const row = await prisma.user.findUniqueOrThrow({ where: { discordId: id } });
    expect(row.firstLoginAt).toEqual(t1); // jamais écrasée
    expect(row.lastLoginAt).toEqual(t2);
  });
});
