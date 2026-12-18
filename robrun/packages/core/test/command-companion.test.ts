import { beforeEach, describe, expect, it } from 'vitest';
import { askClan, classifyClanQuestion, createMission, createOperation, requestedDay, type PermissionKey } from '../src';
import { CLAN_HELD_OUT_16 } from '../benchmark/clan-held-out-16';
import { resetDb, testPrisma } from '../../../test-support/db';
import { GUILD_ID } from '../../../test-support/fake-discord';

const prisma = testPrisma();
const P = (...p: PermissionKey[]) => new Set<PermissionKey>(p);
const LEAD = P('events.view', 'events.respond', 'events.create', 'events.update');
const MEMBER = P('events.view', 'events.respond');
const NOW = new Date();
const day = 86_400_000;

describe('compagnon du QG : classification', () => {
  it('ne détourne jamais une question publique, financière ou une action ; garde le premier passage du banc n° 16 sur ces catégories', () => {
    for (const k of CLAN_HELD_OUT_16.filter((x) => x.category === 'public' || x.category === 'prive')) {
      const r = classifyClanQuestion(k.q);
      expect(r.intent, `${k.id} « ${k.q} »`).toBeNull();
      expect(r.ambiguous, k.id).toEqual([]);
    }
    // jeu de référence : les 8 formulations canoniques sont reconnues
    for (const k of CLAN_HELD_OUT_16.filter((x) => x.category === 'reference'))
      expect(classifyClanQuestion(k.q).intent, k.q).toBe(k.expect);
  });

  it('tolère les fautes de frappe sans confondre « banque » et « manque »', () => {
    expect(classifyClanQuestion('qui est disponibe demin').intent).toBe('AVAILABLE');
    expect(classifyClanQuestion('il me manke quoi').intent).toBe('MISSING');
    expect(classifyClanQuestion('quel est le solde de la banque').intent).toBeNull();
    expect(classifyClanQuestion('').intent).toBeNull();
    expect(classifyClanQuestion('a'.repeat(5000)).intent).toBeNull();
  });

  it('jour demandé : demain, après-demain, jour de semaine, ou précision demandée', () => {
    const monday = new Date('2030-01-07T10:00:00Z'); // lundi
    expect(requestedDay('qui est dispo demain', monday)).toMatchObject({ offset: 1, weekday: 2 });
    expect(requestedDay('qui est dispo après-demain', monday)).toMatchObject({ offset: 2, weekday: 3 });
    expect(requestedDay('qui est dispo samedi', monday)).toMatchObject({ offset: 5, weekday: 6 });
    expect(requestedDay('qui est dispo lundi', monday)).toMatchObject({ offset: 7, weekday: 1 });
    expect(requestedDay('qui est dispo', monday)).toBeNull();
  });
});

describe('compagnon du QG : réponses', () => {
  beforeEach(async () => {
    await resetDb();
  });

  async function setup() {
    const lead = await prisma.user.create({ data: { discordId: '86000000000000001', username: 'chef', inGuild: true } });
    const m = await prisma.user.create({ data: { discordId: '86000000000000002', username: 'membre', inGuild: true } });
    const actor = { discordId: lead.discordId, username: lead.username };
    const ctx = { perms: LEAD, guildId: GUILD_ID, discordChannelId: null };
    const created = await createOperation(
      prisma,
      actor,
      {
        title: 'Convoi du soir',
        description: '',
        objective: '',
        startsAt: new Date(NOW.getTime() + 2 * day),
        durationMinutes: 60,
        capacity: null,
        roleIds: [],
        reminderOffsets: [],
      },
      {
        kind: 'heist',
        objectives: [{ label: 'Livrer le convoi', isMain: true }],
        loadout: [],
        checklist: [{ scope: 'PERSONAL', label: 'Vérifier le véhicule' }],
      },
      'REGISTRATION',
      NOW,
      ctx,
    );
    if (!created.ok) throw new Error(JSON.stringify(created));
    const v = (u: typeof lead, perms: ReadonlySet<PermissionKey>) => ({
      discordId: u.discordId,
      userId: u.id,
      roleIds: [] as string[],
      permissions: perms,
      username: u.username,
    });
    return { lead, m, eventId: created.eventId, v };
  }

  it('prochaine opération, préparation, manques et missions à partir des services existants ; rien d’inventé', async () => {
    const { lead, m, eventId, v } = await setup();
    const next = await askClan(prisma, v(m, MEMBER), 'Quand est ma prochaine opération ?', NOW);
    expect(next).toMatchObject({ status: 'ANSWER', intent: 'NEXT_OP', title: 'Convoi du soir' });
    if (next.status === 'ANSWER') {
      expect(next.lines.join(' ')).toContain('pas encore inscrit');
      expect(next.links.map((l) => l.href)).toContain(`/commandement/operations/${eventId}`);
    }
    const ready = await askClan(prisma, v(m, MEMBER), 'Est-ce que je suis prêt ?', NOW);
    expect(ready).toMatchObject({ status: 'ANSWER', intent: 'READY' });
    const missing = await askClan(prisma, v(m, MEMBER), 'Qu’est-ce qu’il me manque ?', NOW);
    expect(missing).toMatchObject({ status: 'ANSWER', intent: 'MISSING' });
    if (missing.status === 'ANSWER') expect(missing.lines.join(' ')).toContain('Vérifier le véhicule');

    const none = await askClan(prisma, v(m, MEMBER), 'Quelles missions dois-je terminer ?', NOW);
    expect(none).toMatchObject({ status: 'ANSWER', intent: 'MISSIONS', title: 'Aucune mission en cours' });
    const mission = await createMission(
      prisma,
      { userId: lead.id, discordId: lead.discordId, username: lead.username, permissions: LEAD },
      { title: 'Réparer le camion', assigneeUserId: m.id, priority: 'HIGH' },
      NOW,
    );
    expect(mission.ok).toBe(true);
    const some = await askClan(prisma, v(m, MEMBER), 'mes missions à finir', NOW);
    expect(some).toMatchObject({ status: 'ANSWER', intent: 'MISSIONS' });
    if (some.status === 'ANSWER') expect(some.lines.join(' ')).toContain('Réparer le camion');
  });

  it('droits : sans events.view rien ; disponibilités réservées aux responsables ; brouillon jamais cité à un membre ; jour demandé', async () => {
    const { lead, m, eventId, v } = await setup();
    expect(await askClan(prisma, v(m, P()), 'Quand est ma prochaine opération ?', NOW)).toEqual({ status: 'NONE' });
    const denied = await askClan(prisma, v(m, MEMBER), 'Qui est disponible demain ?', NOW);
    expect(denied).toMatchObject({ status: 'DENIED', intent: 'AVAILABLE' });
    const ask = await askClan(prisma, v(lead, LEAD), 'Qui est disponible ?', NOW);
    expect(ask.status).toBe('CLARIFY');
    const ok = await askClan(prisma, v(lead, LEAD), 'Qui est disponible demain ?', NOW);
    expect(ok).toMatchObject({ status: 'ANSWER', intent: 'AVAILABLE' });
    if (ok.status === 'ANSWER') expect(ok.summary).toMatch(/Aucun créneau|jamais déduits/);

    // retour en brouillon impossible : on crée un brouillon séparé et on vérifie qu'un membre ne le voit pas
    const draft = await createOperation(
      prisma,
      { discordId: lead.discordId, username: lead.username },
      {
        title: 'Brouillon secret',
        description: '',
        objective: '',
        startsAt: new Date(NOW.getTime() + 1 * day),
        durationMinutes: 60,
        capacity: null,
        roleIds: [],
        reminderOffsets: [],
      },
      { kind: 'heist' },
      'DRAFT',
      NOW,
      { perms: LEAD, guildId: GUILD_ID, discordChannelId: null },
    );
    expect(draft.ok).toBe(true);
    const seen = await askClan(prisma, v(m, MEMBER), 'Quand est ma prochaine opération ?', NOW);
    expect(JSON.stringify(seen)).not.toContain('Brouillon secret');
    expect(JSON.stringify(seen)).toContain(eventId);
  });

  it('Wipe et objectifs : dit honnêtement qu’il n’y a rien plutôt que d’inventer', async () => {
    const { m, v } = await setup();
    const wipe = await askClan(prisma, v(m, MEMBER), 'Comment préparer notre prochain Wipe ?', NOW);
    expect(wipe).toMatchObject({ status: 'ANSWER', intent: 'WIPE_PREP', title: 'Aucun départ collectif planifié' });
    const goals = await askClan(prisma, v(m, MEMBER), 'Quels sont les objectifs du clan cette semaine ?', NOW);
    expect(goals).toMatchObject({ status: 'ANSWER', intent: 'CLAN_GOALS', title: 'Aucun objectif collectif actif' });
  });
});
