import { beforeEach, describe, expect, it } from 'vitest';
import { AUTOMATIONS, BUILDERS, latestOccurrence, nextOccurrence, type AutomationConfigView } from '@robrun/core';
import { testPrisma } from '../../../test-support/db';
import { setup, OWNER_ID } from './helpers';

/**
 * PHASE 13.7.7 (suite) — automatisations ajoutées par SMART AUTOPILOT : planification mensuelle, désactivées par défaut, nombres agrégés
 * seulement, catégories confidentielles exclues, classements en expérience publique (visibilité « Clan »). Base de test, aucun envoi réel.
 */
const NEW_KEYS = [
  'clan_monthly_report',
  'leaderboard_weekly',
  'leaderboard_monthly',
  'collective_goals_summary',
  'availability_collection',
  'community_poll',
  'tech_bot_report',
  'community_recruitment_review',
  'community_tickets_summary',
];
const db = () => testPrisma();
const NOW = new Date();

type P = Record<string, string | number | boolean>;
const run = (automation: string, params: P = {}) => {
  const cfg = { key: automation, enabled: true, params } as unknown as AutomationConfigView;
  return BUILDERS[automation]!({ db: db(), now: NOW, occurrence: NOW, cfg, siteName: 'EL ZOBIUM' });
};

beforeEach(async () => {
  await setup({ ADMIN_DISCORD_USER_IDS: OWNER_ID });
});

describe('planification mensuelle', () => {
  it('la dernière et la prochaine occurrence tombent le bon jour du mois, à l’heure de Paris', () => {
    const p = { monthday: 15, time: '09:00' };
    const now = new Date('2027-03-20T12:00:00Z');
    expect(latestOccurrence('monthly', p, now)?.toISOString()).toBe('2027-03-15T08:00:00.000Z');
    expect(nextOccurrence('monthly', p, now)?.toISOString()).toBe('2027-04-15T07:00:00.000Z');
  });
  it('refuse un jour hors 1..28', () => {
    expect(latestOccurrence('monthly', { monthday: 31, time: '09:00' }, NOW)).toBeNull();
    expect(latestOccurrence('monthly', { monthday: 0, time: '09:00' }, NOW)).toBeNull();
  });
  it('franchit un changement d’année', () => {
    const now = new Date('2027-01-05T12:00:00Z');
    expect(latestOccurrence('monthly', { monthday: 28, time: '10:00' }, now)?.toISOString()).toBe('2026-12-28T09:00:00.000Z');
  });
});

describe('catalogue', () => {
  it('les 9 nouvelles automatisations existent et ont un constructeur', () => {
    for (const name of NEW_KEYS) {
      expect(
        AUTOMATIONS.some((a) => a.key === name),
        name,
      ).toBe(true);
      expect(BUILDERS[name], name).toBeTypeOf('function');
    }
  });
  it('aucune n’est activée par défaut', async () => {
    expect(await db().automationConfig.count({ where: { key: { in: NEW_KEYS }, enabled: true } })).toBe(0);
  });
  it('sans donnée, les rapports agrégés répondent « rien à signaler »', async () => {
    for (const name of [
      'clan_monthly_report',
      'leaderboard_weekly',
      'leaderboard_monthly',
      'collective_goals_summary',
      'community_recruitment_review',
      'community_tickets_summary',
    ]) {
      const r = await run(name);
      expect(r.kind, name).toBe('skip');
    }
  });
});

describe('contenu', () => {
  it('le sondage porte un sondage natif à gabarit fixe (2 à 10 réponses, durée bornée)', async () => {
    const r = await run('community_poll', { template: 'schedule', hours: 9999 });
    expect(r.kind).toBe('send');
    if (r.kind !== 'send') return;
    const poll = (r.body as unknown as { poll: { answers: unknown[]; duration: number } }).poll;
    expect(poll.answers.length).toBeGreaterThanOrEqual(2);
    expect(poll.answers.length).toBeLessThanOrEqual(10);
    expect(poll.duration).toBeLessThanOrEqual(168);
    expect(JSON.stringify(r.body)).not.toMatch(/@everyone|@here/);
  });
  it('le rapport du bot est un message de nombres', async () => {
    expect((await run('tech_bot_report')).kind).toBe('send');
  });
  it('la collecte de disponibilités ne publie qu’un compte', async () => {
    await db().user.create({ data: { id: 'u-av1', discordId: '830000000000000001', username: 'membre-alpha', inGuild: true } });
    await db().memberAvailability.create({ data: { userId: 'u-av1', kind: 'WEEKLY', weekday: 2, startMinute: 1200, endMinute: 1320 } });
    const r = await run('availability_collection');
    expect(r.kind).toBe('send');
    expect(JSON.stringify(r)).not.toContain('membre-alpha');
  });
});
