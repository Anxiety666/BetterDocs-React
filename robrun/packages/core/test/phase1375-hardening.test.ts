import { beforeEach, describe, expect, it } from 'vitest';
import {
  DiscordClient,
  decideApplication,
  onTriggerJoin,
  openTicket,
  ownerAction,
  saveRecruitmentConfig,
  saveTicketCategory,
  saveVoiceConfig,
  submitApplication,
  MAX_OPEN_PER_MEMBER,
  type CenterDeps,
  type TicketViewer,
} from '../src';
import { resetDb, testPrisma } from '../../../test-support/db';
import { FakeDiscord, GUILD_ID } from '../../../test-support/fake-discord';
import { noSleep } from '../../../test-support/noop';

/** PHASE 13.7.5 (durcissement) — migration 20270620090000 : unicité vocale, limites de tickets en concurrence, closeReason RGPD, hiérarchie d'exclusion, rôle après décision. */
const prisma = testPrisma();
const BOT_ROLE = '820000000000000110';
const STAFF = '820000000000000111';
const HIGH = '820000000000000112';
const LOW = '820000000000000113';
const MOVER = '820000000000000114';
const ADMINR = '820000000000000115';
const ACCEPT = '820000000000000116';
const TEXT_CH = '830000000000000151';
const VOICE_TRIGGER = '830000000000000152';
const OWNER = '810000000000000121';
const LOWER = '810000000000000122';
const SENIOR = '810000000000000123';
const MODO = '810000000000000124';
const ADMIN_M = '810000000000000125';
const STAFF_ID = '810000000000000126';
const APPLICANT = '810000000000000127';

let fake: FakeDiscord;
let deps: CenterDeps;
let staff: TicketViewer;

beforeEach(async () => {
  await resetDb();
  fake = new FakeDiscord();
  fake.addRole(BOT_ROLE, 'El Zobbot', 50, { permissions: String((1n << 28n) | (1n << 4n) | (1n << 10n) | (1n << 24n)) });
  fake.addRole(STAFF, 'Recruteurs', 20, { permissions: '0' });
  fake.addRole(HIGH, 'Chef', 40, { permissions: '0' });
  fake.addRole(LOW, 'Éclaireur', 5, { permissions: '0' });
  fake.addRole(MOVER, 'Modération vocale', 6, { permissions: String(1n << 24n) }); // MOVE_MEMBERS
  fake.addRole(ADMINR, 'Administrateurs', 7, { permissions: String(1n << 3n) }); // ADMINISTRATOR
  fake.addRole(ACCEPT, 'Membre', 4, { permissions: String(1n << 11n) });
  fake.botRoles = [BOT_ROLE];
  for (const [id, roles] of [
    [OWNER, [LOW]],
    [LOWER, []],
    [SENIOR, [HIGH]],
    [MODO, [MOVER]],
    [ADMIN_M, [ADMINR]],
    [STAFF_ID, [STAFF]],
    [APPLICANT, []],
  ] as const)
    fake.addMember({ id, username: `u${id.slice(-3)}`, roles: [...roles] });
  fake.addChannel(TEXT_CH, 'bienvenue', [], 0);
  fake.addChannel(VOICE_TRIGGER, 'Créer un salon', [], 2);
  deps = {
    prisma,
    discord: new DiscordClient({
      apiBase: 'https://discord.test/api/v10',
      botToken: 'bot',
      fetch: fake.fetch,
      sleep: noSleep,
      maxRetries: 0,
    }),
    guildId: GUILD_ID,
    now: () => new Date(),
  };
  const u = await prisma.user.create({ data: { discordId: STAFF_ID, username: 'rec', roleIds: [STAFF], inGuild: true } });
  staff = { userId: u.id, discordId: STAFF_ID, username: 'rec', roleIds: [STAFF], isOwner: false };
});

const voiceCfg = {
  enabled: true,
  triggerChannelId: VOICE_TRIGGER,
  categoryId: null,
  nameTemplate: 'Salon de {pseudo}',
  defaultLimit: 0,
  maxLimit: 10,
  deleteWhenEmpty: true,
  emptyDelaySec: 60,
};

describe('salons vocaux temporaires : unicité par propriétaire garantie par la base', () => {
  it('l’index unique refuse un second salon du même propriétaire, mais pas le propriétaire neutre', async () => {
    await prisma.tempVoiceChannel.create({ data: { channelId: '830000000000000201', ownerDiscordId: OWNER } });
    await expect(
      prisma.tempVoiceChannel.create({ data: { channelId: '830000000000000202', ownerDiscordId: OWNER } }),
    ).rejects.toMatchObject({
      code: 'P2002',
    });
    await prisma.tempVoiceChannel.create({ data: { channelId: '830000000000000203', ownerDiscordId: '00000000000000000' } });
    await prisma.tempVoiceChannel.create({ data: { channelId: '830000000000000204', ownerDiscordId: '00000000000000000' } });
    expect(await prisma.tempVoiceChannel.count()).toBe(3);
  });

  it('un déclenchement perdu en course réutilise le salon gagnant et ne laisse aucun salon orphelin', async () => {
    expect((await saveVoiceConfig(deps, staff, voiceCfg as never)).ok).toBe(true);
    // Le salon du « gagnant » est enregistré par un autre processus entre la lecture et l'écriture.
    const real = prisma.tempVoiceChannel.findFirst.bind(prisma.tempVoiceChannel);
    let first = true;
    (prisma.tempVoiceChannel as { findFirst: unknown }).findFirst = ((args: never) => {
      if (first) {
        first = false;
        return Promise.resolve(null);
      }
      return real(args);
    });
    fake.addChannel('830000000000000210', 'Salon existant', [], 2);
    await prisma.tempVoiceChannel.create({ data: { channelId: '830000000000000210', ownerDiscordId: OWNER } });
    const before = fake.channels.size;
    try {
      const r = await onTriggerJoin(deps, { discordId: OWNER, displayName: 'Owner' });
      expect(r).toMatchObject({ ok: true, channelId: '830000000000000210', reused: true });
    } finally {
      (prisma.tempVoiceChannel as { findFirst: unknown }).findFirst = real;
    }
    expect(fake.channels.size).toBe(before);
    expect(await prisma.tempVoiceChannel.count()).toBe(1);
  });

  it('un transfert vers quelqu’un qui possède déjà un salon est refusé (409)', async () => {
    await prisma.tempVoiceChannel.create({ data: { channelId: '830000000000000220', ownerDiscordId: OWNER } });
    await prisma.tempVoiceChannel.create({ data: { channelId: '830000000000000221', ownerDiscordId: LOWER } });
    await saveVoiceConfig(deps, staff, voiceCfg);
    const r = await ownerAction(deps, {
      channelId: '830000000000000220',
      actorDiscordId: OWNER,
      inChannel: [OWNER, LOWER],
      action: { kind: 'transfer', toDiscordId: LOWER },
    });
    expect(r).toMatchObject({ ok: false, code: 'deja_proprietaire' });
  });
});

describe('exclusion vocale : hiérarchie', () => {
  const kick = (target: string) =>
    ownerAction(deps, {
      channelId: '830000000000000230',
      actorDiscordId: OWNER,
      inChannel: [OWNER, target],
      action: { kind: 'kick', targetDiscordId: target },
    });
  beforeEach(async () => {
    fake.addChannel('830000000000000230', 'Salon', [], 2);
    await prisma.tempVoiceChannel.create({ data: { channelId: '830000000000000230', ownerDiscordId: OWNER } });
    await saveVoiceConfig(deps, staff, voiceCfg);
  });

  it('refuse un membre dont le rôle le plus haut est supérieur à celui du propriétaire', async () => {
    expect(await kick(SENIOR)).toMatchObject({ ok: false, code: 'cible_superieure' });
    expect(fake.voiceMoves).toEqual([]);
  });
  it('refuse un membre qui peut déplacer des membres ou qui est administrateur', async () => {
    expect(await kick(MODO)).toMatchObject({ ok: false, code: 'cible_superieure' });
    expect(await kick(ADMIN_M)).toMatchObject({ ok: false, code: 'cible_superieure' });
  });
  it('accepte un membre de rang inférieur ou égal sans pouvoir de modération', async () => {
    expect(await kick(LOWER)).toMatchObject({ ok: true });
    expect(fake.voiceMoves).toEqual([{ targetId: LOWER, channelId: null }]);
  });
  it('refuse une cible absente du salon, soi-même et un membre devenu introuvable', async () => {
    expect(
      await ownerAction(deps, {
        channelId: '830000000000000230',
        actorDiscordId: OWNER,
        inChannel: [OWNER],
        action: { kind: 'kick', targetDiscordId: LOWER },
      }),
    ).toMatchObject({ ok: false, code: 'cible_invalide' });
    expect(await kick(OWNER)).toMatchObject({ ok: false, code: 'cible_invalide' });
    expect(await kick('810000000000000199')).toMatchObject({ ok: false, code: 'cible_superieure' });
  });
});

describe('recrutement : le rôle n’est donné qu’après la décision enregistrée', () => {
  const cfg = {
    enabled: true,
    questions: [{ id: 'motivation', label: 'Motivation', required: true, maxLength: 300 }],
    notifyChannelId: TEXT_CH,
    acceptRoleId: ACCEPT,
    acceptedTemplate: 'Bienvenue {membre}',
    refusedTemplate: '',
  };

  it('une décision concurrente perdante ne donne jamais de rôle', async () => {
    await saveRecruitmentConfig(deps, staff, cfg);
    const sub = await submitApplication(deps, APPLICANT, { motivation: 'Bonjour' });
    if (!sub.ok) throw new Error(sub.code);
    const [a, b] = await Promise.all([
      decideApplication(deps, staff, sub.id, 0, 'ACCEPTED', ''),
      decideApplication(deps, staff, sub.id, 0, 'REFUSED', 'non'),
    ]);
    const winner = [a, b].filter((r) => r.ok);
    expect(winner).toHaveLength(1);
    const row = await prisma.application.findUniqueOrThrow({ where: { id: sub.id } });
    const granted = fake.members.get(APPLICANT)?.roles.includes(ACCEPT) ?? false;
    expect(granted).toBe(row.status === 'ACCEPTED');
  });

  it('si Discord refuse le rôle après la décision, la décision tient et roleGranted est faux', async () => {
    await saveRecruitmentConfig(deps, staff, cfg);
    const sub = await submitApplication(deps, APPLICANT, { motivation: 'Bonjour' });
    if (!sub.ok) throw new Error(sub.code);
    (deps.discord as { addMemberRole: unknown }).addMemberRole = () => Promise.reject(new Error('Missing Permissions'));
    const r = await decideApplication(deps, staff, sub.id, 0, 'ACCEPTED', '');
    expect(r).toMatchObject({ ok: true, roleGranted: false });
    expect((await prisma.application.findUniqueOrThrow({ where: { id: sub.id } })).status).toBe('ACCEPTED');
    expect(fake.members.get(APPLICANT)?.roles).not.toContain(ACCEPT);
  });

  it('un rôle devenu non attribuable bloque la décision AVANT toute écriture', async () => {
    await saveRecruitmentConfig(deps, staff, cfg);
    const sub = await submitApplication(deps, APPLICANT, { motivation: 'Bonjour' });
    if (!sub.ok) throw new Error(sub.code);
    fake.roles.get(ACCEPT)!.permissions = String(1n << 3n); // le rôle gagne ADMINISTRATOR
    expect(await decideApplication(deps, staff, sub.id, 0, 'ACCEPTED', '')).toMatchObject({ ok: false, code: 'role_interdit' });
    expect((await prisma.application.findUniqueOrThrow({ where: { id: sub.id } })).status).not.toBe('ACCEPTED');
  });
});

describe('tickets : limites garanties en concurrence', () => {
  beforeEach(async () => {
    fake.addRole('820000000000000120', 'Support', 21, { permissions: '0' });
    const r = await saveTicketCategory(deps, staff, {
      key: 'aide',
      label: 'Aide',
      description: 'Besoin d’aide',
      enabled: true,
      confidential: false,
      parentChannelId: null,
      handlerRoleIds: ['820000000000000120'],
      questions: [],
    } as never);
    if (!r.ok) throw new Error(r.code);
  });
  const open = (id: string) => openTicket(deps, { discordId: id, username: 'x' }, { categoryKey: 'aide', subject: 'Sujet', answers: {} });

  it('dix ouvertures simultanées du même membre ne créent jamais plus qu’un ticket (délai de 30 s) et aucun salon orphelin', async () => {
    const outs = await Promise.all(Array.from({ length: 10 }, () => open(OWNER)));
    expect(outs.filter((o) => o.ok)).toHaveLength(1);
    expect(await prisma.ticket.count({ where: { openerDiscordId: OWNER } })).toBe(1);
    const ticketChannels = [...fake.channels.values()].filter((c) => c.name.startsWith('ticket-'));
    expect(ticketChannels).toHaveLength(1);
  });

  it('le déclencheur de la base refuse le 4e ticket ouvert même sans passer par le service', async () => {
    const mk = (n: number, status = 'OPEN') =>
      prisma.ticket.create({
        data: {
          categoryId: undefined as never,
          openerDiscordId: LOWER,
          subject: `s${n}`,
          answers: [],
          channelId: `83000000000000030${n}`,
          status,
        },
      });
    const cat = await prisma.ticketCategory.findFirstOrThrow();
    const base = (n: number, status = 'OPEN') => ({
      data: { categoryId: cat.id, openerDiscordId: LOWER, subject: `s${n}`, answers: [], channelId: `83000000000000030${n}`, status },
    });
    void mk;
    for (let i = 0; i < MAX_OPEN_PER_MEMBER; i++) await prisma.ticket.create(base(i));
    await expect(prisma.ticket.create(base(5))).rejects.toThrow(/ticket_limit/);
    await prisma.ticket.create(base(6, 'CLOSED')); // un ticket fermé n'est pas compté
    await prisma.ticket.create({ data: { ...base(7).data, openerDiscordId: '00000000000000000' } }); // anonymisé : pas de limite
    expect(await prisma.ticket.count({ where: { openerDiscordId: LOWER } })).toBe(MAX_OPEN_PER_MEMBER + 1);
  });
});

describe('RGPD : closeReason est effacé avec les tickets du membre', () => {
  it('robrun_privacy_anonymize vide closeReason et conserve celui des autres membres', async () => {
    fake.addRole('820000000000000121', 'Support', 21, { permissions: '0' });
    const cat = await prisma.ticketCategory.create({
      data: { key: 'aide', label: 'Aide', description: '', handlerRoleIds: ['820000000000000121'], questions: [] } as never,
    });
    const mine = await prisma.ticket.create({
      data: {
        categoryId: cat.id,
        openerDiscordId: LOWER,
        subject: 'perso',
        answers: [],
        channelId: '830000000000000401',
        status: 'CLOSED',
        closeReason: 'Le membre a donné son numéro de téléphone',
      },
    });
    const theirs = await prisma.ticket.create({
      data: {
        categoryId: cat.id,
        openerDiscordId: OWNER,
        subject: 'autre',
        answers: [],
        channelId: '830000000000000402',
        status: 'CLOSED',
        closeReason: 'Résolu',
      },
    });
    await prisma.$queryRawUnsafe(`SELECT public.robrun_privacy_anonymize('${LOWER}', false)`);
    const a = await prisma.ticket.findUniqueOrThrow({ where: { id: mine.id } });
    const b = await prisma.ticket.findUniqueOrThrow({ where: { id: theirs.id } });
    expect(a.closeReason).toBeNull();
    expect(a.openerDiscordId).toBe('00000000000000000');
    expect(b.closeReason).toBe('Résolu');
  });
});
