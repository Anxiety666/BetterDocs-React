import { beforeEach, describe, expect, it } from 'vitest';
import { exportMemberData, simulateErasure } from '@robrun/core';
import { testPrisma } from '../../../test-support/db';
import { OWNER_ID, setup, type Env } from './helpers';
import { seedKnownMember } from './phase2-helpers';

/** PHASE 13.7.5 — RGPD du SERVER MANAGER : export, simulation, effacement (tickets, candidatures, intégration, vocaux). */
const p = () => testPrisma();
let env: Env;
let discordId: string;
let userId: string;
let otherId: string;
const NEUTRAL = '00000000000000000';

beforeEach(async () => {
  env = await setup({ ADMIN_DISCORD_USER_IDS: OWNER_ID });
  discordId = '830000000000009001';
  userId = (await seedKnownMember(env, { id: discordId, username: 'cible' })).id;
  otherId = (await seedKnownMember(env, { id: '830000000000009002', username: 'autre' })).id;
});

async function seed() {
  const cat = await p().ticketCategory.create({ data: { key: 'aide', label: 'Assistance', kind: 'SUPPORT' } });
  const ticket = await p().ticket.create({
    data: {
      categoryId: cat.id,
      openerDiscordId: discordId,
      subject: 'Problème de Jean Dupont',
      answers: [{ id: 'q1', answer: 'mon téléphone 0600000000' }],
      assigneeUserId: userId,
    },
  });
  await p().ticketEvent.create({ data: { ticketId: ticket.id, kind: 'OPENED', actorDiscordId: discordId, detail: 'ouvert par Jean' } });
  await p().ticketEvent.create({ data: { ticketId: ticket.id, kind: 'ASSIGNED', actorUserId: userId } });
  const app = await p().application.create({
    data: {
      applicantDiscordId: discordId,
      answers: [{ id: 'q1', answer: 'Je suis Jean' }],
      publicReason: 'trop jeune',
      decidedByUserId: userId,
    },
  });
  await p().applicationNote.create({ data: { applicationId: app.id, authorUserId: userId, text: 'Jean me semble fiable' } });
  await p().applicationNote.create({ data: { applicationId: app.id, authorUserId: otherId, text: 'avis de l’autre' } });
  await p().onboardingProgress.create({ data: { discordId, stepsDone: ['regles'], rulesAcceptedAt: new Date() } });
  await p().tempVoiceChannel.create({ data: { channelId: '840000000000000001', ownerDiscordId: discordId } });
  await p().structureBackup.create({ data: { label: 'copie', kind: 'MANUAL', digest: 'x', snapshot: {}, createdByUserId: userId } });
  return { ticket, app };
}

describe('13.7.5 — RGPD du SERVER MANAGER', () => {
  it('l’export et la simulation couvrent les tables nouvelles, sans notes internes', async () => {
    await seed();
    const exp = await exportMemberData(p(), discordId, new Date());
    const d = exp.discordServerManager;
    expect(d.tickets).toHaveLength(1);
    expect(d.tickets[0]).toMatchObject({ category: 'Assistance', subject: 'Problème de Jean Dupont' });
    expect(d.applications).toHaveLength(1);
    expect(d.applications[0]?.internalNotes).toMatch(/2 note/);
    expect(JSON.stringify(d)).not.toContain('Jean me semble fiable');
    expect(d.onboarding?.stepsDone).toEqual(['regles']);
    expect(d.temporaryVoiceChannelsOwned).toBe(1);
    const sim = JSON.stringify(await simulateErasure(p(), discordId));
    expect(sim).toContain('SERVER MANAGER');
  });

  it('l’effacement neutralise tickets, candidatures, notes, intégration et vocaux ; l’historique et les statuts restent', async () => {
    const { ticket, app } = await seed();
    await p().$queryRaw`SELECT public."robrun_privacy_anonymize"(${discordId}, false)`;
    const t = await p().ticket.findUniqueOrThrow({ where: { id: ticket.id } });
    expect(t).toMatchObject({ openerDiscordId: NEUTRAL, subject: '[supprimé]', status: 'OPEN', assigneeUserId: null });
    expect(t.answers).toEqual([]);
    const events = await p().ticketEvent.findMany({ where: { ticketId: ticket.id }, orderBy: { id: 'asc' } });
    expect(events).toHaveLength(2);
    expect(events[0]).toMatchObject({ kind: 'OPENED', actorDiscordId: null, detail: null });
    expect(events[1]).toMatchObject({ kind: 'ASSIGNED', actorUserId: null });
    const a = await p().application.findUniqueOrThrow({ where: { id: app.id }, include: { notes: true } });
    expect(a).toMatchObject({ applicantDiscordId: NEUTRAL, publicReason: null, decidedByUserId: null, status: 'NEW' });
    expect(a.answers).toEqual([]);
    expect(a.notes.every((n) => n.text === '[supprimé]')).toBe(true);
    expect(a.notes.every((n) => n.authorUserId === null || n.authorUserId === otherId)).toBe(true);
    expect(await p().onboardingProgress.count({ where: { discordId } })).toBe(0);
    expect((await p().tempVoiceChannel.findFirstOrThrow()).ownerDiscordId).toBe(NEUTRAL);
    expect((await p().structureBackup.findFirstOrThrow()).createdByUserId).toBeNull();
  });

  it('l’historique des tickets reste en ajout seul pour le rôle applicatif', async () => {
    const { ticket } = await seed();
    await expect(p().ticketEvent.deleteMany({ where: { ticketId: ticket.id } })).rejects.toThrow(/ajout seul/);
    await expect(p().ticketEvent.updateMany({ where: { ticketId: ticket.id }, data: { kind: 'X' } })).rejects.toThrow(/ajout seul/);
  });
});
