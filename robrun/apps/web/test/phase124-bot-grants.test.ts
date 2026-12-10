import { describe, expect, it } from 'vitest';
import { testPrisma } from '../../../test-support/db';

/**
 * PHASE 12.4 — droits PostgreSQL EXACTS du rôle `robrun_bot` sur les tables de l'assistant : il lit les réglages et journalise une question
 * (INSERT seul, sans identifiant de membre) ; il n'a aucun droit sur les conversations, messages, préférences ni avis.
 */
const usingBotRole = Boolean(process.env.TEST_BOT_DATABASE_URL);
const can = async (table: string, priv: string) => {
  const rows = await testPrisma().$queryRawUnsafe<{ ok: boolean }[]>(
    `SELECT has_table_privilege('robrun_bot', 'public."${table}"', '${priv}') AS ok`,
  );
  return rows[0]?.ok === true;
};

describe.runIf(usingBotRole)('rôle robrun_bot : tables de l’assistant', () => {
  it('réglages en lecture seule, journal en ajout seul', async () => {
    expect(await can('AssistantSettings', 'SELECT')).toBe(true);
    for (const p of ['INSERT', 'UPDATE', 'DELETE']) expect(await can('AssistantSettings', p), `Settings ${p}`).toBe(false);
    expect(await can('AssistantQuestionLog', 'INSERT')).toBe(true);
    for (const p of ['SELECT', 'UPDATE', 'DELETE']) expect(await can('AssistantQuestionLog', p), `Log ${p}`).toBe(false);
  });
  it('aucun droit sur les données privées des conversations', async () => {
    for (const t of ['AssistantConversation', 'AssistantMessage', 'AssistantPreference', 'AssistantFeedback'])
      for (const p of ['SELECT', 'INSERT', 'UPDATE', 'DELETE']) expect(await can(t, p), `${t} ${p}`).toBe(false);
  });
  it('encyclopédie en lecture seule', async () => {
    for (const t of ['KnowledgeEntry', 'KnowledgeChunk', 'KnowledgeRelation', 'KnowledgeSource']) {
      expect(await can(t, 'SELECT')).toBe(true);
      for (const p of ['INSERT', 'UPDATE', 'DELETE']) expect(await can(t, p), `${t} ${p}`).toBe(false);
    }
  });
});
