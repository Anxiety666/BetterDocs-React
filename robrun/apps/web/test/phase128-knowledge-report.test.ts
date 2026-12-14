import { beforeEach, describe, expect, it } from 'vitest';
import { ensureKnowledge, explainSearch, knowledgeReport, resetKnowledgeReadyCache } from '@robrun/core';
import { testPrisma } from '../../../test-support/db';
import { OWNER_ID, setup, type Env } from './helpers';

/** PHASE 12.8 — rapport de santé des connaissances : lecture seule, explique pourquoi l'assistant ne trouve pas. */
describe('rapport de santé des connaissances', () => {
  let env: Env;
  const clear = async () => {
    const p = testPrisma();
    for (const t of ['knowledgeRelation', 'knowledgeChunk', 'knowledgeRevision', 'knowledgeSource', 'knowledgeEntry'] as const)
      await (p[t] as unknown as { deleteMany: () => Promise<unknown> }).deleteMany();
    resetKnowledgeReadyCache();
  };
  beforeEach(async () => {
    await clear();
    env = await setup({ ADMIN_DISCORD_USER_IDS: OWNER_ID });
  });

  it('base vide : le verdict dit que l’encyclopédie n’est pas initialisée et tous les types manquent', async () => {
    const r = await knowledgeReport(env.deps.prisma);
    expect(r.knowledge.state).toBe('EMPTY');
    expect(r.knowledge.published).toBe(0);
    expect(r.verdict.join(' ')).toMatch(/n’a pas été initialisée/);
    expect(r.missingKinds.length).toBeGreaterThan(5);
  });

  it('après import du contenu rédigé : fiches, index, sources et catégories sont comptés ; rien n’est écrit par le rapport', async () => {
    await ensureKnowledge({ prisma: env.deps.prisma }, { metaForge: 'never' });
    const p = testPrisma();
    const before = { entries: await p.knowledgeEntry.count(), audits: await p.auditLog.count() };
    const r = await knowledgeReport(env.deps.prisma);
    expect(r.knowledge.published).toBeGreaterThan(20);
    expect(r.knowledge.chunks).toBeGreaterThan(0);
    expect(r.categories.length).toBeGreaterThan(0);
    expect(r.sources.length).toBeGreaterThan(0);
    expect(r.gaps.withoutChunk).toBe(0);
    expect(r.imports.some((i) => i.source === 'editorial' || i.source === 'metaforge') || r.knowledge.lastImportAt !== null).toBe(true);
    // Lecture seule : aucune écriture.
    expect(await p.knowledgeEntry.count()).toBe(before.entries);
    expect(await p.auditLog.count()).toBe(before.audits);
    // Aucune donnée personnelle dans le rapport.
    expect(JSON.stringify(r)).not.toMatch(new RegExp(OWNER_ID));
  });

  it('explainSearch : question sans rapport → aucune piste et explication ; question valide → pistes', async () => {
    await ensureKnowledge({ prisma: env.deps.prisma }, { metaForge: 'never' });
    const none = await explainSearch(env.deps.prisma, 'zzqxv wkjh plorb');
    expect(none.hits).toEqual([]);
    expect(none.reason).toMatch(/Aucun passage/);
    const some = await explainSearch(env.deps.prisma, 'police');
    expect(some.hits.length).toBeGreaterThan(0);
    expect((await explainSearch(env.deps.prisma, ' ')).reason).toMatch(/trop courte/);
  });
});
