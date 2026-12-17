import { beforeEach, describe, expect, it } from 'vitest';
import {
  askInConversation,
  deleteAllConversations,
  deleteConversation,
  getConversation,
  getHistoryPreference,
  handleFeedback,
  listConversations,
  listFeedback,
  purgeOldAssistantData,
  sanitizeContext,
  setHistoryPreference,
  submitFeedback,
  assistantInsights,
  writeEntry,
  exportMemberData,
} from '../src';
import { resetDb, testPrisma } from '../../../test-support/db';

const NOW = new Date('2026-12-10T12:00:00Z');
const p = testPrisma();
let tick = 0;
// Horloge strictement croissante : l'ordre des messages ne dépend jamais d'une égalité d'horodatage.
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
      summary: 'Fusil de test',
      status: 'PUBLISHED',
      reliability: 'MULTI_SOURCE',
      verifiedAt: NOW,
      data: { buy: 40000, weapon: { damage: 30, cooldownMs: 200, range: 60, magazine: 10, reloadMs: 2000, pellets: 1, automatic: true } },
      sources: [{ publisher: 'MetaForge', retrievedAt: NOW }],
    },
    'IMPORT',
    undefined,
    NOW,
  );
});

describe('conversations privées', () => {
  it('conserve le contexte d’un tour à l’autre et ré-affiche l’historique', async () => {
    const t1 = await askInConversation(deps, 'u1', { question: 'Quelle arme acheter avec 50 000 $ ?' });
    expect(t1?.saved).toBe(true);
    const t2 = await askInConversation(deps, 'u1', {
      conversationId: t1!.conversationId,
      question: 'Et pour combattre à longue distance ?',
    });
    expect(t2?.answer.context.budget).toBe(50000);
    const conv = await getConversation(p, 'u1', t1!.conversationId!);
    expect(conv?.messages).toHaveLength(4);
    expect(conv?.messages[1]?.answer?.engine).toBe('rules-v1');
    expect((await listConversations(p, 'u1'))[0]?.title).toMatch(/Quelle arme/);
  });
  it('isole strictement les membres', async () => {
    const t = await askInConversation(deps, 'u1', { question: 'Quelle arme acheter avec 50 000 $ ?' });
    const id = t!.conversationId!;
    expect(await getConversation(p, 'u2', id)).toBeNull();
    expect(await listConversations(p, 'u2')).toHaveLength(0);
    expect(await askInConversation(deps, 'u2', { conversationId: id, question: 'Et avec 1 000 $ ?' })).toBeNull();
    expect(await deleteConversation(p, 'u2', id)).toBe(false);
    expect(await p.assistantMessage.count({ where: { conversationId: id } })).toBe(2);
    expect(await deleteConversation(p, 'u1', id)).toBe(true);
    expect(await p.assistantMessage.count()).toBe(0); // messages supprimés en cascade
  });
  it('n’enregistre rien quand l’historique est désactivé', async () => {
    await setHistoryPreference(p, 'u1', false);
    expect(await getHistoryPreference(p, 'u1')).toBe(false);
    const t = await askInConversation(deps, 'u1', { question: 'Quelle arme acheter avec 50 000 $ ?' });
    expect(t).toMatchObject({ conversationId: null, saved: false });
    expect(await p.assistantConversation.count()).toBe(0);
    expect(await p.assistantMessage.count()).toBe(0);
    // le contexte voyage alors avec le navigateur
    const t2 = await askInConversation(deps, 'u1', { question: 'Et pour combattre à longue distance ?', clientContext: t!.answer.context });
    expect(t2?.answer.context.budget).toBe(50000);
  });
  it('le contexte venant du client est assaini', () => {
    expect(
      sanitizeContext({ budget: 1e15, players: 99, intent: '<script>', slugs: ['ok-slug', '../x', 5], range: 'LONG', extra: 1 }),
    ).toEqual({
      range: 'LONG',
      slugs: ['ok-slug'],
    });
    expect(sanitizeContext('x')).toEqual({});
  });
  it('supprime tout l’historique à la demande et purge après 90 jours', async () => {
    await askInConversation(deps, 'u1', { question: 'Quelle arme acheter avec 50 000 $ ?' });
    await askInConversation(deps, 'u1', { question: 'Quelle arme acheter avec 10 000 $ ?' });
    expect(await deleteAllConversations(p, 'u1')).toBe(2);
    await askInConversation(deps, 'u1', { question: 'Quelle arme acheter avec 50 000 $ ?' });
    const old = new Date(NOW.getTime() - 91 * 86_400_000);
    await p.assistantConversation.updateMany({ data: { updatedAt: old } });
    expect((await purgeOldAssistantData(p, NOW)).conversations).toBe(1);
  });
});

describe('signalements de réponses', () => {
  it('relit la question et la réponse côté serveur et refuse le message d’autrui', async () => {
    const t = await askInConversation(deps, 'u1', { question: 'Quelle arme acheter avec 50 000 $ ?' });
    const conv = await getConversation(p, 'u1', t!.conversationId!);
    const mid = conv!.messages[1]!.id;
    expect(await submitFeedback(p, 'u2', { reason: 'WRONG', messageId: mid })).toBeNull();
    const ok = await submitFeedback(p, 'u1', { reason: 'WRONG', messageId: mid, question: 'falsifiée', comment: 'Mauvais prix' });
    expect(ok).not.toBeNull();
    const [f] = await listFeedback(p, 'OPEN');
    expect(f?.question).toMatch(/Quelle arme acheter/);
    expect(f?.slugs).toContain('rifle-test');
    // Jamais d'identité côté éditeur. Valeur ENTIÈRE `"u1"` (et non la sous-chaîne `u1`, qu'un identifiant aléatoire peut contenir par hasard).
    expect(JSON.stringify(f)).not.toMatch(/"u1"/);
    expect(Object.keys(f ?? {}).filter((k) => /user|member|author|discord/i.test(k))).toEqual([]);
    expect(await handleFeedback(p, ok!.id, 'editor', NOW)).toBe(true);
    expect(await handleFeedback(p, ok!.id, 'editor', NOW)).toBe(false);
    expect(await listFeedback(p, 'OPEN')).toHaveLength(0);
  });
  it('plafonne les signalements ouverts par membre', async () => {
    for (let i = 0; i < 20; i++) expect(await submitFeedback(p, 'u1', { reason: 'OTHER', question: `q${i}` })).not.toBeNull();
    expect(await submitFeedback(p, 'u1', { reason: 'OTHER', question: 'trop' })).toBeNull();
  });
});

describe('évaluation positive « Réponse utile »', () => {
  it('enregistre un avis utile dédoublonné, hors file de modération, sans identité', async () => {
    const q = { reason: 'USEFUL', question: 'Quelle arme acheter ?', answerTitle: 'Rifle Test', slugs: ['rifle-test'] } as const;
    const a = await submitFeedback(p, 'u1', q);
    const b = await submitFeedback(p, 'u1', q);
    expect(a).not.toBeNull();
    expect(b?.id).toBe(a?.id);
    expect(await listFeedback(p, 'OPEN')).toHaveLength(0);
    await submitFeedback(p, 'u2', { reason: 'WRONG', question: 'Autre', answerTitle: 'Rifle Test', slugs: ['rifle-test'] });
    const ins = await assistantInsights(p, NOW, 30);
    expect(ins.useful).toBe(1);
    expect(ins.reported).toBe(1);
    expect(JSON.stringify(ins)).not.toMatch(/"u1"|"u2"/);
  });
  it('ne compte pas les avis utiles dans le plafond de signalements', async () => {
    for (let i = 0; i < 25; i++)
      expect(await submitFeedback(p, 'u1', { reason: 'USEFUL', question: `utile ${i}`, answerTitle: 't' })).not.toBeNull();
    expect(await submitFeedback(p, 'u1', { reason: 'OTHER', question: 'ok' })).not.toBeNull();
  });
});

describe('RGPD', () => {
  const DID = '123456789012345678';
  it('l’export contient l’historique et l’effacement le supprime avec la fiche', async () => {
    const u = await p.user.create({ data: { discordId: DID, username: 'Alice', inGuild: true } });
    const t = await askInConversation(deps, u.id, { question: 'Quelle arme acheter avec 50 000 $ ?' });
    await submitFeedback(p, u.id, { reason: 'OTHER', question: 'q', comment: 'c' });
    await setHistoryPreference(p, u.id, true);
    const other = await askInConversation(deps, 'autre', { question: 'Quelle arme acheter avec 50 000 $ ?' });
    const exp = await exportMemberData(p, DID, NOW);
    expect(JSON.stringify(exp.assistant)).toContain('Quelle arme acheter');
    expect(t?.saved).toBe(true);
    const res = await p.$queryRawUnsafe<{ r: { counts: Record<string, number> } }[]>(
      `SELECT public.robrun_privacy_anonymize('${DID}', false) AS r`,
    );
    expect(res[0]!.r.counts['Assistant*']).toBeGreaterThanOrEqual(3);
    expect(await p.assistantConversation.count({ where: { userId: u.id } })).toBe(0);
    expect(await p.assistantMessage.count()).toBe(2); // ceux de l'autre membre seulement
    expect(await p.assistantFeedback.count({ where: { userId: u.id } })).toBe(0);
    expect(await p.assistantPreference.count({ where: { userId: u.id } })).toBe(0);
    expect(await p.assistantConversation.count({ where: { id: other!.conversationId! } })).toBe(1);
  });
});
