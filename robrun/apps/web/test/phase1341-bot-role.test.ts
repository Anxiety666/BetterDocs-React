import { describe, expect, it } from 'vitest';
import { botPrisma } from '../../../test-support/db';

/**
 * PHASE 13.4.1 — le rôle PostgreSQL du bot n'a accès qu'au plan d'opération et à ses objectifs (annonce Discord, bouton Briefing) :
 * les tables personnelles du COMMAND CENTER (disponibilités, équipement déclaré, escouades, missions, compositions) lui sont fermées.
 * S'exécute sous le vrai rôle quand TEST_BOT_DATABASE_URL est défini (CI : job « rôles restreints »).
 */
const usingBotRole = Boolean(process.env.TEST_BOT_DATABASE_URL);

describe.runIf(usingBotRole)('rôle PostgreSQL du bot — COMMAND CENTER', () => {
  const bot = () => botPrisma();
  it('lit le plan et les objectifs', async () => {
    await expect(bot().operationPlan.findMany({ take: 1 })).resolves.toBeDefined();
    await expect(bot().operationObjective.findMany({ take: 1 })).resolves.toBeDefined();
  });
  it('ne peut que lire et retirer une ligne de composition (clic « Absent »), jamais en créer ni en modifier', async () => {
    await expect(bot().operationRosterEntry.findMany({ take: 1 })).resolves.toBeDefined();
    await expect(bot().operationRosterEntry.deleteMany({ where: { eventId: 'inconnu' } })).resolves.toBeDefined();
    await expect(bot().operationRosterEntry.updateMany({ where: { eventId: 'inconnu' }, data: { slot: 'SUBSTITUTE' } })).rejects.toThrow(
      /permission denied|42501/i,
    );
    await expect(bot().operationRosterEntry.create({ data: { eventId: 'x', userId: 'y', addedBy: 'z' } })).rejects.toThrow();
  });
  it('lit le matériel planifié d’une opération mais ne l’écrit jamais', async () => {
    await expect(bot().operationLoadoutItem.findMany({ take: 1 })).resolves.toBeDefined();
    await expect(bot().operationLoadoutItem.deleteMany({ where: { eventId: 'inconnu' } })).rejects.toThrow(/permission denied|42501/i);
    await expect(bot().operationLoadoutItem.updateMany({ where: { eventId: 'inconnu' }, data: { quantity: 2 } })).rejects.toThrow(
      /permission denied|42501/i,
    );
  });
  it.each([
    ['MemberAvailability', () => bot().memberAvailability.findMany({ take: 1 })],
    ['MemberGear', () => bot().memberGear.findMany({ take: 1 })],
    ['MemberPreference', () => bot().memberPreference.findMany({ take: 1 })],
    ['Squad', () => bot().squad.findMany({ take: 1 })],
    ['SquadMember', () => bot().squadMember.findMany({ take: 1 })],
    ['Mission', () => bot().mission.findMany({ take: 1 })],
    ['MissionComment', () => bot().missionComment.findMany({ take: 1 })],
    ['OperationChecklistTick', () => bot().operationChecklistTick.findMany({ take: 1 })],
    ['CommandSettings', () => bot().commandSettings.findMany({ take: 1 })],
  ])('refuse la lecture de %s', async (_name, read) => {
    await expect(read()).rejects.toThrow(/permission denied|42501/i);
  });
});
