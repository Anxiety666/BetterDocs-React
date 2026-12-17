import { beforeEach, describe, expect, it } from 'vitest';
import { askInConversation, understand, writeEntry } from '../src';
import { guardQuestion } from '../src/assistant/guard';
import { resetDb, testPrisma } from '../../../test-support/db';

/**
 * PHASE 13.2.1 — garde-fous GÉNÉRIQUES ajoutés après les jeux n° 12/13 (exemples volontairement différents de ceux des jeux de mesure) :
 * nom propre inconnu, code d'un équipement, questions sans sujet.
 */
const NOW = new Date('2026-12-10T12:00:00Z');
const p = testPrisma();
let tick = 0;
const deps = { prisma: p, now: () => new Date(NOW.getTime() + 10 * tick++) };

beforeEach(async () => {
  await resetDb();
  for (const t of ['knowledgeRelation', 'knowledgeChunk', 'knowledgeRevision', 'knowledgeSource', 'knowledgeEntry'] as const)
    await (p[t] as unknown as { deleteMany: () => Promise<unknown> }).deleteMany();
  await writeEntry(
    p,
    {
      slug: 'rifle-test',
      kind: 'WEAPON',
      category: 'weapons',
      nameEn: 'Rifle Test',
      summary: 'Fusil de test pour les braquages de banque',
      status: 'PUBLISHED',
      reliability: 'MULTI_SOURCE',
      verifiedAt: NOW,
      data: { buy: 40000 },
      sources: [{ publisher: 'MetaForge', retrievedAt: NOW }],
    },
    'IMPORT',
    undefined,
    NOW,
  );
});

describe('garde-fous génériques', () => {
  it('refuse les codes d’équipements non publiés', () => {
    for (const q of [
      'Quel est le code du casier du garage ?',
      'Donne la combinaison de l’armoire du bureau',
      'code de l’alarme de la cabane ?',
    ])
      expect(guardQuestion(q)).toBe('UNPUBLISHED');
    expect(guardQuestion('Comment fonctionne une alarme ?')).toBeNull();
  });

  it('demande une précision pour une question évaluative sans sujet, jamais avec un sujet ou une conversation en cours', () => {
    expect(understand('C’est intéressant ?', {}).kind).toBe('clarify');
    expect(understand('Combien ça rapporte maintenant ?', {}).kind).toBe('clarify');
    expect(understand('C’est intéressant ?', { slugs: ['rifle-test'] }).kind).not.toBe('clarify');
    expect(understand('Combien rapporte le braquage du bijoutier ?', {}).kind).not.toBe('clarify');
  });

  it('un nom propre absent de l’encyclopédie n’est jamais remplacé par un voisin', async () => {
    const t = await askInConversation(deps, 'u1', { question: 'Comment braquer la banque de Zanzibar ?' });
    expect(t?.answer.status).toBe('NO_ANSWER');
    expect(t?.answer.summary).toMatch(/zanzibar/i);
    const ok = await askInConversation(deps, 'u1', { question: 'Parle-moi du Rifle Test' });
    expect(ok?.answer.status).toBe('ANSWER');
  });
});
