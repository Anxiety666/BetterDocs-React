import { beforeEach, describe, expect, it } from 'vitest';
import {
  applyMemory,
  clearMemory,
  exportMemberData,
  getMemoryState,
  loadSharedMemory,
  sanitizeMemory,
  saveMemory,
  setMemorySettings,
} from '../src';
import { resetDb, testPrisma } from '../../../test-support/db';

const p = testPrisma();
const DID = '223456789012345678';
const NOW = new Date('2026-12-10T12:00:00Z');

async function mk(discordId: string, username: string) {
  return p.user.create({ data: { discordId, username, inGuild: true } });
}

beforeEach(async () => {
  await resetDb();
});

describe('mémoire personnelle de l’assistant', () => {
  it('assainit les valeurs (bornes, liste fermée, balises)', () => {
    const m = sanitizeMemory({ budget: -5, players: 40, experience: 'GOD', goals: ['x'], equipment: ['<b>AK</b>', 3], extra: 1 });
    expect(m.budget).toBeUndefined();
    expect(m.players).toBeUndefined();
    expect(m.experience).toBeUndefined();
    expect(m.goals).toEqual([]);
    expect(JSON.stringify(m)).not.toContain('<');
    expect(JSON.stringify(m)).not.toContain('extra');
  });

  it('isole la mémoire de chaque membre', async () => {
    const a = await mk(DID, 'Alice');
    const b = await mk('323456789012345678', 'Bob');
    await saveMemory(p, a.id, { budget: 50000, players: 3 });
    expect((await getMemoryState(p, a.id)).memory).toEqual({ budget: 50000, players: 3 });
    expect((await getMemoryState(p, b.id)).memory).toEqual({});
  });

  it('la conversation prime sur la mémoire', () => {
    const ctx = applyMemory({ budget: 10 }, { budget: 99, players: 2 });
    expect(ctx.budget).toBe(10);
    expect(ctx.players).toBe(2);
  });

  it('n’enregistre rien quand la mémoire est coupée et vide son contenu', async () => {
    const a = await mk(DID, 'Alice');
    await saveMemory(p, a.id, { budget: 1000 });
    await setMemorySettings(p, a.id, { memoryOn: false });
    expect((await getMemoryState(p, a.id)).memory).toEqual({});
    expect(await saveMemory(p, a.id, { budget: 2000 })).toBe(false);
    expect((await getMemoryState(p, a.id)).memory).toEqual({});
  });

  it('la copie Discord n’existe qu’avec la continuité et disparaît quand on la coupe', async () => {
    const a = await mk(DID, 'Alice');
    await saveMemory(p, a.id, { budget: 1000 });
    expect(await p.assistantDiscordMemory.count()).toBe(0);
    expect(await loadSharedMemory(p, a.id)).toEqual({});
    await setMemorySettings(p, a.id, { discordSync: true });
    await saveMemory(p, a.id, { players: 4 });
    expect(await loadSharedMemory(p, a.id)).toEqual({ budget: 1000, players: 4 });
    await setMemorySettings(p, a.id, { discordSync: false });
    expect(await p.assistantDiscordMemory.count()).toBe(0);
    await setMemorySettings(p, a.id, { discordSync: true });
    await setMemorySettings(p, a.id, { memoryOn: false });
    expect(await p.assistantDiscordMemory.count()).toBe(0);
    expect((await getMemoryState(p, a.id)).discordSync).toBe(false);
  });

  it('« oublier » vide la mémoire et la copie, sans toucher aux réglages', async () => {
    const a = await mk(DID, 'Alice');
    await setMemorySettings(p, a.id, { discordSync: true, aiPrefs: true });
    await saveMemory(p, a.id, { budget: 1000 });
    await clearMemory(p, a.id);
    const s = await getMemoryState(p, a.id);
    expect(s.memory).toEqual({});
    expect(s.discordSync).toBe(true);
    expect(await p.assistantDiscordMemory.count()).toBe(0);
  });

  it('« oublier » purge aussi le contexte des conversations : la question suivante ne réapprend rien', async () => {
    const a = await mk(DID, 'Alice');
    await saveMemory(p, a.id, { budget: 4242 });
    const conv = await p.assistantConversation.create({
      data: { userId: a.id, title: 't', context: { budget: 4242 } },
    });
    await clearMemory(p, a.id);
    const after = await p.assistantConversation.findUnique({ where: { id: conv.id } });
    expect(after?.context).toBeNull();
    expect((await getMemoryState(p, a.id)).memory).toEqual({});
  });

  it('l’export la contient et l’effacement RGPD supprime la copie Discord', async () => {
    const a = await mk(DID, 'Alice');
    const b = await mk('323456789012345678', 'Bob');
    for (const u of [a, b]) {
      await setMemorySettings(p, u.id, { discordSync: true });
      await saveMemory(p, u.id, { budget: 7000 });
    }
    const exp = await exportMemberData(p, DID, NOW);
    expect(JSON.stringify(exp.assistant)).toContain('7000');
    await p.$queryRawUnsafe(`SELECT public.robrun_privacy_anonymize('${DID}', false) AS r`);
    expect(await p.assistantDiscordMemory.count({ where: { userId: a.id } })).toBe(0);
    expect(await p.assistantPreference.count({ where: { userId: a.id } })).toBe(0);
    expect(await p.assistantDiscordMemory.count({ where: { userId: b.id } })).toBe(1);
  });
});
