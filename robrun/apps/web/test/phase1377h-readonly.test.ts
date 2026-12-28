import { beforeEach, describe, expect, it } from 'vitest';
import { analyzeServerReadOnly, readOnlyDiscord, READONLY_DISCORD_METHODS } from '@robrun/core';
import { GUILD_ID, OWNER_ID, setup, type Env } from './helpers';
import { renderReport } from '../../../scripts/autopilot-analyse';

/** PHASE 13.7.7 — analyse en LECTURE SEULE : un seul type d'appel autorisé (lecture), aucune écriture, aucune base. */
let env: Env;
beforeEach(async () => {
  env = await setup({ ADMIN_DISCORD_USER_IDS: OWNER_ID });
  env.fake.guildOwnerId = OWNER_ID;
  env.fake.addRole('780000000000000002', 'El Zobbot', 10, {
    permissions: String((1n << 4n) | (1n << 10n) | (1n << 11n) | (1n << 14n) | (1n << 16n)),
    managed: true,
    tags: { bot_id: '990000000000000001' },
  });
  env.fake.botRoles = ['780000000000000002'];
});

describe('analyse lecture seule du serveur', () => {
  it('produit un plan et un rapport sans rien créer, modifier ni écrire', async () => {
    const before = [...env.fake.channels.keys()].sort();
    const r = await analyzeServerReadOnly(env.deps.discord, GUILD_ID, 'BALANCED');
    expect(r.readOnly).toBe(true);
    expect(r.plan.totals.createChannels).toBeGreaterThan(0);
    expect([...env.fake.channels.keys()].sort()).toEqual(before);
    const md = renderReport(r.plan, r.guild);
    expect(md).toContain('Rien n’a été créé');
    expect(md).toContain('## Automatisations');
  });

  it('toute écriture Discord est refusée par le proxy', () => {
    const safe = readOnlyDiscord(env.deps.discord);
    for (const m of [
      'createChannel',
      'createMessage',
      'editMessage',
      'deleteChannel',
      'addMemberRole',
      'createRole',
      'deleteRole',
      'modifyRole',
    ])
      expect(() => (safe as unknown as Record<string, () => unknown>)[m]?.(), m).toThrow(/interdit/);
    expect(READONLY_DISCORD_METHODS.every((m) => /^(get|list)/.test(m))).toBe(true);
  });
});
