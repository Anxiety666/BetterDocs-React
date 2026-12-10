import { beforeEach, describe, expect, it } from 'vitest';
import { COMMANDS } from '@robrun/core';
import { handleButtonInteraction } from '../../bot/src/commands/handler';
import { helpEmbed, type ReplyPayload } from '../../bot/src/commands/embeds';
import { CAPITAINE, FakeButton, person, setupCommands, slash, type Ctx } from './phase4-helpers';

/** PHASE 12.4 — `/aide` interactive : champs ≤ 1 024 caractères, une catégorie à la fois, boutons réservés à l'auteur, droits revérifiés. */
const all = COMMANDS.map((spec) => ({ spec, available: true as const }));
const rows = (p: ReplyPayload) => p.components.flatMap((r) => r.components);
let c: Ctx;
beforeEach(async () => {
  c = await setupCommands();
});

describe('/aide interactive', () => {
  it('respecte les limites Discord même avec les 34 commandes (champs, total, rangées, boutons)', () => {
    const { embed, components } = helpEmbed(all, 0, 'https://clan.example', { userId: '740000000000000401', view: 'home' });
    for (const f of embed.fields ?? []) {
      expect(f.value.length).toBeLessThanOrEqual(1024);
      expect(f.name.length).toBeLessThanOrEqual(256);
    }
    expect(JSON.stringify(embed).length).toBeLessThanOrEqual(6000);
    expect((embed.fields ?? []).length).toBeLessThanOrEqual(25);
    expect(components.length).toBeLessThanOrEqual(5);
    for (const r of components) expect(r.components.length).toBeLessThanOrEqual(5);
    for (const b of components.flatMap((r) => r.components)) expect((b.custom_id ?? '').length).toBeLessThanOrEqual(100);
    // Toutes les commandes restent listées.
    const text = JSON.stringify(embed);
    for (const spec of COMMANDS) expect(text, spec.name).toContain(`/${spec.name}`);
  });

  it('une catégorie ouvre sa vue détaillée, « Tout » revient à l’accueil', () => {
    const nav = { userId: '740000000000000401', view: 4 } as const;
    const { embed, components } = helpEmbed(all, 3, 'https://clan.example', nav);
    expect(embed.title).toContain('ZOBIUM');
    expect((embed.fields ?? []).every((f) => f.name.startsWith('🧠'))).toBe(true);
    const labels = components.flatMap((r) => r.components).map((b) => b.label);
    expect(labels).toContain('Tout');
    expect(components.flatMap((r) => r.components).find((b) => b.label === 'ZOBIUM')?.disabled).toBe(true);
  });

  it('boutons : seul l’auteur les utilise, les droits sont revérifiés au clic', async () => {
    const alice = await person(c, 'alice', [CAPITAINE]);
    const bob = await person(c, 'bob', [CAPITAINE]);
    const h = await slash(c, 'aide', alice.id);
    const first = h.edits.at(-1)!;
    const cats = rows(first).filter((b) => b.custom_id?.startsWith('aide:'));
    expect(cats.length).toBeGreaterThan(0);
    const cid = cats[0]!.custom_id!;
    expect(cid).toContain(alice.id);
    const intruder = new FakeButton(cid, bob.id);
    await handleButtonInteraction(c.cmd, intruder);
    expect(intruder.edits).toHaveLength(0);
    expect(intruder.text).toContain('autre personne');
    const own = new FakeButton(cid, alice.id);
    await handleButtonInteraction(c.cmd, own);
    expect(own.deferred).toBe(1);
    expect(own.edits).toHaveLength(1);
    expect(own.text).toContain('El Zobbot');
    const wrong = new FakeButton(cid.replace(/:\d+$/u, ':99'), alice.id);
    await handleButtonInteraction(c.cmd, wrong);
    expect(wrong.edits.length + wrong.privates.length).toBeGreaterThan(0);
  });
});
