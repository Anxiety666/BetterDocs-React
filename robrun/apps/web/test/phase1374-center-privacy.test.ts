import { beforeEach, describe, expect, it } from 'vitest';
import { exportMemberData, simulateErasure } from '@robrun/core';
import { testPrisma } from '../../../test-support/db';
import { OWNER_ID, setup, type Env } from './helpers';
import { seedKnownMember } from './phase2-helpers';

/** PHASE 13.7.4 — RGPD du centre Discord : export, simulation, effacement (revue de sécurité : tables nouvelles hors de la chaîne). */
const p = () => testPrisma();
let env: Env;
let discordId: string;
let userId: string;
let otherId: string;
const NOW = new Date();

beforeEach(async () => {
  env = await setup({ ADMIN_DISCORD_USER_IDS: OWNER_ID });
  discordId = '820000000000009001';
  userId = (await seedKnownMember(env, { id: discordId, username: 'cible' })).id;
  otherId = (await seedKnownMember(env, { id: '820000000000009002', username: 'autre' })).id;
});

async function seed() {
  const ch = '740000000000000001';
  await p().moderationCase.create({
    data: {
      action: 'TIMEOUT',
      status: 'DONE',
      targetDiscordId: discordId,
      targetLabel: 'cible',
      reason: 'Spam répété de Jean Dupont',
      actorUserId: otherId,
      idempotencyKey: 'k000001abcdefghij',
      appliedAt: NOW,
    },
  });
  await p().moderationReport.create({
    data: { channelId: ch, messageId: '760000000000000001', targetDiscordId: discordId, reporterUserId: otherId, note: 'Insultes' },
  });
  await p().moderationReport.create({
    data: {
      channelId: ch,
      messageId: '760000000000000002',
      targetDiscordId: '830000000000000009',
      reporterUserId: userId,
      note: 'Texte du membre',
    },
  });
  await p().discordScheduledAnnouncement.create({
    data: {
      channelId: ch,
      actorUserId: userId,
      title: 'Réunion',
      compose: { content: 'Texte privé de l’auteur' },
      poll: { question: 'Q ?', answers: ['A', 'B'] },
      scheduledFor: new Date(NOW.getTime() + 3_600_000),
      idempotencyKey: 'k000002abcdefghij',
    },
  });
  await p().discordCenterDraft.create({ data: { kind: 'DRAFT', name: 'Brouillon privé', payload: { content: 'x' }, createdBy: userId } });
  await p().discordCenterDraft.create({ data: { kind: 'TEMPLATE', name: 'Modèle partagé', payload: { content: 'y' }, createdBy: userId } });
  await p().discordCenterPref.create({ data: { userId, favorites: [ch], lastRead: { [ch]: '1' } } });
}

describe('13.7.4 — RGPD du centre Discord', () => {
  it('l’export et la simulation couvrent les nouvelles tables', async () => {
    await seed();
    const exp = await exportMemberData(p(), discordId, NOW);
    const d = exp.discordControlCenter;
    expect(d.scheduledAnnouncements).toHaveLength(1);
    expect(d.draftsAndTemplates).toHaveLength(2);
    expect(d.favoritesAndReadMarkers?.favorites).toHaveLength(1);
    expect(d.moderationConcerningYou).toHaveLength(1);
    expect(d.moderationConcerningYou[0]).toMatchObject({ action: 'TIMEOUT', reason: 'Spam répété de Jean Dupont' });
    expect(d.reportsConcerningYou).toHaveLength(1);
    expect(d.reportsYouMade).toHaveLength(1);
    // Jamais l'identité des modérateurs ni le motif d'un autre membre.
    expect(JSON.stringify(d)).not.toContain(otherId);
    const sim = JSON.stringify(await simulateErasure(p(), discordId));
    expect(sim).toContain('Centre Discord');
    expect(sim).toContain('modèle(s) de message partagé(s)');
  });

  it('l’effacement pseudonymise la modération, vide les annonces, supprime brouillons et favoris — l’historique reste', async () => {
    await seed();
    await p().$queryRaw`SELECT public."robrun_privacy_anonymize"(${discordId}, false)`;
    const c = await p().moderationCase.findFirstOrThrow();
    expect(c).toMatchObject({ action: 'TIMEOUT', status: 'DONE', targetLabel: 'Membre supprimé', reason: '[supprimé]' });
    expect(c.targetDiscordId).toBe('00000000000000000');
    expect(c.actorUserId).toBe(otherId); // l'acteur de modération reste traçable
    expect(c.appliedAt).not.toBeNull();
    const reports = await p().moderationReport.findMany({ orderBy: { createdAt: 'asc' } });
    expect(reports.map((r) => r.note)).toEqual(['[supprimé]', '[supprimé]']);
    expect(reports.some((r) => r.targetDiscordId === discordId)).toBe(false);
    expect(reports[1]!.targetDiscordId).toBe('830000000000000009'); // la personne signalée par le membre n'est pas touchée
    const a = await p().discordScheduledAnnouncement.findFirstOrThrow();
    expect(a).toMatchObject({ title: 'Annonce supprimée', status: 'CANCELLED', poll: null });
    expect(JSON.stringify(a.compose)).not.toContain('privé');
    expect(await p().discordCenterDraft.findMany({ select: { kind: true, createdBy: true } })).toEqual([
      { kind: 'TEMPLATE', createdBy: null },
    ]);
    expect(await p().discordCenterPref.count()).toBe(0);
  });

  it('l’historique de modération reste en ajout seul pour tout autre rôle ; la purge d’audit ne touche pas aux actions du centre', async () => {
    await seed();
    const c = await p().moderationCase.findFirstOrThrow();
    await expect(p().$executeRaw`UPDATE "ModerationCase" SET "reason" = 'x' WHERE "id" = ${c.id}`).rejects.toThrow();
    await expect(p().$executeRaw`DELETE FROM "ModerationCase" WHERE "id" = ${c.id}`).rejects.toThrow();
    const rows = await p().$queryRaw<{ a: boolean; b: boolean; c: boolean }[]>`
      SELECT public."robrun_privacy_audit_purgeable"('SYSTEM', 'discord_center.message_sent') AS a,
             public."robrun_privacy_audit_purgeable"('SYSTEM', 'moderation.sanction_applied') AS b,
             public."robrun_privacy_audit_purgeable"('SYSTEM', 'announcement.created') AS c`;
    expect(rows[0]).toEqual({ a: false, b: false, c: true });
  });
});
