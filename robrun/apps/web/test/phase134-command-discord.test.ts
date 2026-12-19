import { beforeEach, describe, expect, it } from 'vitest';
import {
  buildEventMessage,
  createOperation,
  eventButtonId,
  parseEventButton,
  savePlan,
  setLifecycle,
  type PermissionKey,
} from '@robrun/core';
import { handleButtonInteraction } from '../../bot/src/commands/handler';
import { testPrisma } from '../../../test-support/db';
import { FakeButton, person, setupCommands, type Ctx } from './phase4-helpers';

let c: Ctx;
const ROLE = '740000000000000011';
const P = (...p: PermissionKey[]) => new Set<PermissionKey>(p);

beforeEach(async () => {
  c = await setupCommands();
  await c.env.deps.prisma.discordRole.create({ data: { id: ROLE, name: 'Opérations', position: 40 } });
  c.env.fake.addRole(ROLE, 'Opérations', 40);
  await c.env.deps.prisma.rolePermission.createMany({
    data: ['events.view', 'events.respond'].map((permission) => ({ roleId: ROLE, permission })),
  });
});

const base = {
  id: 'cabcdefghijklmnopqrstuvw',
  title: 'Convoi',
  description: '',
  objective: '',
  startsAt: new Date('2030-01-01T20:00:00Z'),
  durationMinutes: 60,
  capacity: 6,
  organizerName: 'chef',
  phase: 'upcoming' as const,
  counts: { present: 2, maybe: 1, absent: 0 },
  restricted: false,
  siteName: 'EL ZOBIUM',
  primaryColor: '#c0392b',
  siteUrl: 'https://exemple.test',
};

describe('annonce Discord COMMAND CENTER', () => {
  it('sans plan : annonce inchangée ; avec plan : difficulté, état, objectif, chef, briefing, lien précis', () => {
    const plain = buildEventMessage(base);
    expect(JSON.stringify(plain)).not.toContain('Difficulté');
    const rich = buildEventMessage({
      ...base,
      plan: {
        difficultyLabel: 'Difficile',
        lifecycle: 'REGISTRATION',
        mainObjective: 'Livrer *le* convoi',
        leaderName: 'Léa',
        minParticipants: 4,
        hasBriefing: true,
      },
    });
    const text = JSON.stringify(rich);
    for (const needle of ['Difficulté', 'Difficile', 'Inscriptions ouvertes', 'minimum 4', 'Objectif principal', 'Léa', 'Briefing'])
      expect(text).toContain(needle);
    expect(text).toContain(`/commandement/operations/${base.id}`);
    expect(parseEventButton(eventButtonId(base.id, 'b'))).toEqual({ eventId: base.id, action: 'b' });
    expect(JSON.stringify(rich)).toContain('"parse":[]'); // aucune mention
    const closed = buildEventMessage({
      ...base,
      phase: 'past',
      plan: {
        ...(base as object),
        difficultyLabel: 'Standard',
        lifecycle: 'DONE',
        mainObjective: null,
        leaderName: null,
        minParticipants: null,
        hasBriefing: true,
      },
    });
    expect(JSON.stringify(closed)).not.toContain('"label":"Briefing"'); // plus de boutons une fois l'opération commencée
  });

  it('plan enregistré ou état changé : le message existant est marqué à réécrire (jamais un second message) ; bouton Briefing privé, brouillon introuvable', async () => {
    const prisma = c.env.deps.prisma;
    const lead = await person(c, 'chef', [ROLE]);
    const member = await person(c, 'membre', [ROLE]);
    const actor = { discordId: lead.id, username: 'chef' };
    const perms = P('events.view', 'events.respond', 'events.create', 'events.update');
    const now = c.cmd.now();
    const created = await createOperation(
      prisma,
      actor,
      {
        title: 'Raid',
        description: '',
        objective: '',
        startsAt: new Date(now.getTime() + 4 * 86_400_000),
        durationMinutes: 60,
        capacity: null,
        roleIds: [],
        reminderOffsets: [],
      },
      { kind: 'heist', briefing: 'Rendez-vous *au point A*.', objectives: [{ label: 'Objectif', isMain: true }] },
      'REGISTRATION',
      now,
      { perms, guildId: c.cmd.guildId, discordChannelId: '999000000000000002' },
    );
    if (!created.ok) throw new Error(JSON.stringify(created));
    const id = created.eventId;
    const before = await prisma.clanEventDiscord.findUniqueOrThrow({ where: { eventId: id } });
    await prisma.clanEventDiscord.update({ where: { eventId: id }, data: { status: 'PUBLISHED', messageId: '123456789012345678' } });

    const saved = await savePlan(
      prisma,
      actor,
      perms,
      id,
      { difficulty: 'HARD' },
      (await prisma.operationPlan.findUniqueOrThrow({ where: { eventId: id } })).version,
    );
    expect(saved, JSON.stringify(saved)).toMatchObject({ ok: true });
    const afterPlan = await prisma.clanEventDiscord.findUniqueOrThrow({ where: { eventId: id } });
    expect(afterPlan.desiredVersion).toBe(before.desiredVersion + 1);
    expect(afterPlan.status).toBe('PENDING');
    expect(afterPlan.messageId).toBe('123456789012345678'); // même message, modifié

    const lc = await setLifecycle(prisma, actor, perms, id, 'READY', now);
    expect(lc.ok).toBe(true);
    expect((await prisma.clanEventDiscord.findUniqueOrThrow({ where: { eventId: id } })).desiredVersion).toBe(afterPlan.desiredVersion + 1);

    const btn = new FakeButton(eventButtonId(id, 'b'), member.id);
    await handleButtonInteraction(c.cmd, btn);
    expect(btn.edits).toHaveLength(0);
    expect(JSON.stringify(btn.privates)).toContain('point A');

    const nobody = await person(c, 'rien', []);
    const denied = new FakeButton(eventButtonId(id, 'b'), nobody.id);
    await handleButtonInteraction(c.cmd, denied);
    expect(JSON.stringify(denied.privates)).not.toContain('point A');
  });

  it('bouton Briefing : matériel PLANIFIÉ (quantité, portée, lien de fiche), jamais l’équipement déclaré ni un budget', async () => {
    const prisma = c.env.deps.prisma;
    const lead = await person(c, 'chef2', [ROLE]);
    const member = await person(c, 'membre2', [ROLE]);
    // Le rôle du bot n'a que SELECT sur le catalogue et l'encyclopédie : amorçage par le client propriétaire.
    const owner = testPrisma();
    await owner.knowledgeEntry.deleteMany();
    const asset = await owner.gameAsset.create({ data: { slug: 'cb45-mk1', nameEn: 'CB45 Mk1', category: 'weapons', itemType: 'SMG' } });
    await owner.knowledgeEntry.create({
      data: { slug: 'cb45-mk1', kind: 'WEAPON', category: 'weapons', nameEn: 'CB45 Mk1', status: 'PUBLISHED' },
    });
    const perms = P('events.view', 'events.respond', 'events.create', 'events.update');
    const now = c.cmd.now();
    const created = await createOperation(
      prisma,
      { discordId: lead.id, username: 'chef2' },
      {
        title: 'Raid 2',
        description: '',
        objective: '',
        startsAt: new Date(now.getTime() + 4 * 86_400_000),
        durationMinutes: 60,
        capacity: null,
        roleIds: [],
        reminderOffsets: [],
      },
      {
        kind: 'heist',
        briefing: 'Départ au dépôt.',
        objectives: [{ label: 'Objectif', isMain: true }],
        loadout: [{ assetId: asset.id, label: 'SMG', quantity: 2, perMember: true }],
      },
      'REGISTRATION',
      now,
      { perms, guildId: c.cmd.guildId, discordChannelId: '999000000000000002' },
    );
    if (!created.ok) throw new Error(JSON.stringify(created));
    const btn = new FakeButton(eventButtonId(created.eventId, 'b'), member.id);
    await handleButtonInteraction(c.cmd, btn);
    const text = JSON.stringify(btn.privates);
    expect(text).toContain('Départ au dépôt');
    expect(text).toContain('Matériel à prévoir');
    expect(text).toContain('2 × [CB45 Mk1](https://clan.example/encyclopedie/cb45-mk1) · par membre');
    expect(text).not.toMatch(/budget|MemberGear/i);
  });

  it('bouton Briefing : sans droit events.view/respond ou sans visibilité (rôle ciblé), ni briefing ni matériel ne sont lus', async () => {
    const prisma = c.env.deps.prisma;
    const OTHER = '740000000000000022';
    const NOPERM = '740000000000000033';
    for (const [id, name, pos] of [
      [OTHER, 'Autre', 41],
      [NOPERM, 'Sans droit', 42],
    ] as const) {
      await prisma.discordRole.create({ data: { id, name, position: pos } });
      c.env.fake.addRole(id, name, pos);
    }
    await prisma.rolePermission.createMany({
      data: [
        { roleId: OTHER, permission: 'events.view' },
        { roleId: OTHER, permission: 'events.respond' },
      ],
    });
    const lead = await person(c, 'chef3', [ROLE]);
    const owner = testPrisma();
    await owner.knowledgeEntry.deleteMany();
    const asset = await owner.gameAsset.create({ data: { slug: 'cb45-mk1', nameEn: 'CB45 Mk1', category: 'weapons', itemType: 'SMG' } });
    await owner.knowledgeEntry.create({
      data: { slug: 'cb45-mk1', kind: 'WEAPON', category: 'weapons', nameEn: 'CB45 Mk1', status: 'PUBLISHED' },
    });
    const perms = P('events.view', 'events.respond', 'events.create', 'events.update');
    const now = c.cmd.now();
    const created = await createOperation(
      prisma,
      { discordId: lead.id, username: 'chef3' },
      {
        title: 'Raid ciblé',
        description: '',
        objective: '',
        startsAt: new Date(now.getTime() + 4 * 86_400_000),
        durationMinutes: 60,
        capacity: null,
        roleIds: [ROLE],
        reminderOffsets: [],
      },
      {
        kind: 'heist',
        briefing: 'Secret de l’opération ciblée.',
        objectives: [{ label: 'Objectif', isMain: true }],
        loadout: [{ assetId: asset.id, label: 'SMG', quantity: 1, perMember: false }],
      },
      'REGISTRATION',
      now,
      { perms, guildId: c.cmd.guildId, discordChannelId: '999000000000000002' },
    );
    if (!created.ok) throw new Error(JSON.stringify(created));
    const id = eventButtonId(created.eventId, 'b');
    const noRight = await person(c, 'sansdroit', [NOPERM]);
    const outsider = await person(c, 'horscible', [OTHER]);
    for (const who of [noRight, outsider]) {
      const btn = new FakeButton(id, who.id);
      await handleButtonInteraction(c.cmd, btn);
      const text = JSON.stringify(btn.privates);
      expect(text).not.toContain('Secret de l’opération');
      expect(text).not.toContain('Matériel à prévoir');
      expect(text).not.toContain('CB45');
    }
    const insider = await person(c, 'cible', [ROLE]);
    const ok = new FakeButton(id, insider.id);
    await handleButtonInteraction(c.cmd, ok);
    expect(JSON.stringify(ok.privates)).toContain('Matériel à prévoir');
  });
});
