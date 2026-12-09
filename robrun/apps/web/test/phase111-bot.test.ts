import { beforeEach, describe, expect, it } from 'vitest';
import { COMMANDS, REMINDER_OPTOUT_ID } from '@robrun/core';
import { handleButtonInteraction, type ButtonInteractionLike } from '../../bot/src/commands/handler';
import { helpEmbed, type ReplyPayload } from '../../bot/src/commands/embeds';
import { testPrisma } from '../../../test-support/db';
import { person, RECRUE, setupCommands, type Ctx } from './phase4-helpers';

/** PHASE 11 — bot : /aide regroupée avec boutons du site ; bouton « Ne plus recevoir de rappels » d'un message privé. */
let c: Ctx;
beforeEach(async () => {
  c = await setupCommands();
});

const entries = (names: string[]) => COMMANDS.filter((s) => names.includes(s.name)).map((spec) => ({ spec, available: true as const }));

describe('/aide regroupée', () => {
  it('commandes par thème, uniquement celles fournies, et boutons vers le site selon les commandes disponibles', () => {
    const { embed, components } = helpEmbed(entries(['profil', 'finances', 'site', 'aide']), 3, 'https://clan.example');
    const titles = (embed.fields ?? []).map((f) => f.name);
    expect(titles).toEqual(['👤 Profil et finances des joueurs', '🔗 Pratique', 'Droits insuffisants']);
    const labels = (components[0]?.components ?? []).map((b) => b.label);
    expect(labels).toEqual(['Ouvrir le site', 'Finances']);
    expect(components[0]?.components.every((b) => b.style === 5 && b.url?.startsWith('https://clan.example'))).toBe(true);
  });

  it('sans lien de site configuré : aucun bouton ; aucune commande : message explicite', () => {
    expect(helpEmbed(entries(['aide']), 0, null).components).toEqual([]);
    expect(helpEmbed([], 5, 'https://clan.example').embed.description).toContain('Aucune commande');
  });
});

describe('bouton « Ne plus recevoir de rappels » (message privé)', () => {
  const press = (userId: string, edits: ReplyPayload[]): ButtonInteractionLike => ({
    id: '1',
    guildId: null, // message privé : aucun serveur
    user: { id: userId, bot: false },
    customId: REMINDER_OPTOUT_ID,
    deferUpdate: () => Promise.resolve(),
    editReply: (p) => {
      edits.push(p);
      return Promise.resolve();
    },
    followUpPrivate: () => Promise.resolve(),
  });

  it('enregistre le refus (idempotent), annule les rappels en attente et confirme sans bouton', async () => {
    const u = await person(c, 'recrue', [RECRUE]);
    const row = await testPrisma().user.findUniqueOrThrow({ where: { discordId: u.id } });
    await testPrisma().reminderDelivery.create({
      data: { userId: row.id, kind: 'MANUAL', status: 'PENDING', batchId: 'b', nonce: 'optout-nonce-0001' },
    });
    const edits: ReplyPayload[] = [];
    await handleButtonInteraction(c.cmd, press(u.id, edits));
    await handleButtonInteraction(c.cmd, press(u.id, edits));
    expect(await testPrisma().reminderOptOut.count({ where: { userId: row.id } })).toBe(1);
    expect(await testPrisma().reminderDelivery.findFirstOrThrow()).toMatchObject({ status: 'CANCELLED', errorCode: 'opted_out' });
    expect(edits).toHaveLength(2);
    expect(edits[0]?.embeds[0]?.title).toBe('C’est noté');
    expect(edits[0]?.components).toEqual([]);
  });

  it('un membre inconnu de la base ne provoque aucune erreur ni aucune écriture', async () => {
    const edits: ReplyPayload[] = [];
    await handleButtonInteraction(c.cmd, press('850000000000000777', edits));
    expect(await testPrisma().reminderOptOut.count()).toBe(0);
    expect(edits).toHaveLength(1);
  });
});
