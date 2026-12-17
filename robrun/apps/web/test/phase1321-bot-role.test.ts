import { describe, expect, it } from 'vitest';
import { botPrisma, testPrisma } from '../../../test-support/db';

/**
 * PHASE 13.2.1 — séparation TECHNIQUE des droits du bot (appliquée par PostgreSQL, pas par une convention de code) :
 * le rôle `robrun_bot` lit la copie Discord de la mémoire, ne peut ni l'écrire ni toucher à la table source des préférences.
 * S'exécute sous le vrai rôle quand TEST_BOT_DATABASE_URL est défini (CI : job « rôles restreints »).
 */
const usingBotRole = Boolean(process.env.TEST_BOT_DATABASE_URL);

describe.runIf(usingBotRole)('rôle PostgreSQL du bot — mémoire de l’assistant', () => {
  const bot = () => botPrisma();
  it('peut lire la copie Discord', async () => {
    await expect(bot().assistantDiscordMemory.findMany({ take: 1 })).resolves.toBeDefined();
  });
  it('ne peut ni insérer, ni modifier, ni supprimer la copie', async () => {
    await testPrisma().user.upsert({
      where: { discordId: '323456789012345679' },
      update: {},
      create: { discordId: '323456789012345679', username: 'rolecheck', inGuild: true },
    });
    const u = await testPrisma().user.findUniqueOrThrow({ where: { discordId: '323456789012345679' } });
    await expect(bot().assistantDiscordMemory.create({ data: { userId: u.id, memory: {} } })).rejects.toThrow();
    await expect(bot().assistantDiscordMemory.updateMany({ data: { memory: {} } })).rejects.toThrow();
    await expect(bot().assistantDiscordMemory.deleteMany({})).rejects.toThrow();
  });
  it('n’a aucun droit sur la table source des préférences', async () => {
    await expect(bot().assistantPreference.findMany({ take: 1 })).rejects.toThrow();
    await expect(bot().assistantPreference.updateMany({ data: { memoryOn: true } })).rejects.toThrow();
    await expect(bot().assistantConversation.findMany({ take: 1 })).rejects.toThrow();
  });
});
