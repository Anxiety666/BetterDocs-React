import { beforeEach, describe, expect, it } from 'vitest';
import { exitCode, formatReport, runDoctor, type CheckResult, type DoctorOptions } from '../src';
import { FakeDiscord, GUILD_ID, OWNER_ID } from '../../../test-support/fake-discord';

/**
 * PHASE 5.1 — diagnostic `doctor` avec plusieurs administrateurs principaux (faux Discord en mémoire, sans base ni site).
 */
const TOKEN = ['MTIzNDU2Nzg5MDEyMzQ1Njc4', 'GabcDE', 'SECRETTOKENMARKER0123456789abcd'].join('.');
const SECRET = 'SECRETCLIENTMARKER-0123456789abcdef';
const SESSION = 'SECRETSESSIONMARKER-0123456789-abcdefghijklmnop';
const ADMIN2 = '900000000000000002';
const ADMIN3 = '900000000000000003';

const baseEnv = (over: Record<string, string> = {}): Record<string, string> => ({
  DATABASE_URL: 'postgresql://robrun:SECRETDBMARKERpassw0rd@localhost:5432/robrun_test',
  DISCORD_CLIENT_ID: '222222222222222222',
  DISCORD_CLIENT_SECRET: SECRET,
  DISCORD_BOT_TOKEN: TOKEN,
  DISCORD_GUILD_ID: GUILD_ID,
  DISCORD_REDIRECT_URI: 'http://localhost:3000/api/auth/callback',
  SESSION_SECRET: SESSION,
  ...over,
});

let fake: FakeDiscord;
beforeEach(() => {
  fake = new FakeDiscord();
  fake.addRole('700000000000000001', 'Admin');
  fake.addMember({ id: OWNER_ID, username: 'un', roles: [] });
  fake.addMember({ id: ADMIN2, username: 'deux', roles: [] });
});

const run = (env: Record<string, string>, over: Partial<DoctorOptions> = {}): Promise<CheckResult[]> =>
  runDoctor({ env, fetch: fake.fetch, db: null, skipWeb: true, nodeVersion: 'v22.5.0', ...over });
const named = (rs: CheckResult[], start: string) => rs.filter((r) => r.title.startsWith(start));

describe('diagnostic — administrateurs principaux', () => {
  it('liste valide : une ligne de configuration et un contrôle d’appartenance PAR administrateur', async () => {
    const rs = await run(baseEnv({ ADMIN_DISCORD_USER_IDS: `${OWNER_ID},${ADMIN2}` }));
    expect(rs.find((r) => r.title === 'ADMIN_DISCORD_USER_IDS')).toMatchObject({ status: 'ok' });
    const members = named(rs, 'Administrateur principal n°');
    expect(members).toHaveLength(2);
    expect(members.every((m) => m.status === 'ok')).toBe(true);
    expect(members[0]?.title).toContain(OWNER_ID);
    expect(members[1]?.title).toContain(ADMIN2);
    expect(rs.filter((r) => r.status === 'fail')).toEqual([]);
  });

  it('un seul administrateur : titre historique « Administrateur principal » conservé', async () => {
    const rs = await run(baseEnv({ ADMIN_DISCORD_USER_IDS: OWNER_ID }));
    expect(rs.find((r) => r.title === 'Administrateur principal')?.status).toBe('ok');
  });

  it('ancienne variable seule : acceptée, avec mention explicite', async () => {
    const rs = await run(baseEnv({ ADMIN_DISCORD_USER_ID: OWNER_ID }));
    expect(rs.find((r) => r.title === 'ADMIN_DISCORD_USER_ID')).toMatchObject({
      status: 'ok',
      detail: expect.stringContaining('ancienne') as string,
    });
    expect(rs.find((r) => r.title === 'Administrateur principal')?.status).toBe('ok');
    expect(rs.filter((r) => r.status === 'fail')).toEqual([]);
  });

  it('les deux variables : avertissement « ignorée » (la liste fait foi), pas d’erreur', async () => {
    const rs = await run(baseEnv({ ADMIN_DISCORD_USER_IDS: OWNER_ID, ADMIN_DISCORD_USER_ID: ADMIN2 }));
    expect(rs.find((r) => r.title === 'ADMIN_DISCORD_USER_ID')).toMatchObject({
      status: 'warn',
      detail: expect.stringContaining('ignorée') as string,
    });
    expect(exitCode(rs)).toBe(0);
  });

  it('un administrateur absent du serveur : avertissement (les autres peuvent se connecter)', async () => {
    fake.members.delete(ADMIN2);
    const rs = await run(baseEnv({ ADMIN_DISCORD_USER_IDS: `${OWNER_ID},${ADMIN2}` }));
    expect(named(rs, 'Administrateur principal n° 2')[0]).toMatchObject({
      status: 'warn',
      detail: expect.stringContaining('AUCUN droit') as string,
    });
    expect(named(rs, 'Administrateur principal n° 1')[0]?.status).toBe('ok');
  });

  it('AUCUN administrateur présent sur le serveur : échec (personne ne pourrait se connecter)', async () => {
    fake.members.delete(OWNER_ID);
    fake.members.delete(ADMIN2);
    const rs = await run(baseEnv({ ADMIN_DISCORD_USER_IDS: `${OWNER_ID},${ADMIN2}` }));
    expect(named(rs, 'Administrateur principal n°').every((r) => r.status === 'fail')).toBe(true);
    expect(exitCode(rs)).toBe(1);
  });

  it('identifiant invalide dans la liste : échec explicite SANS afficher la valeur, et aucun contrôle Discord par identifiant', async () => {
    const rs = await run(baseEnv({ ADMIN_DISCORD_USER_IDS: `${OWNER_ID},valeur-secrete-erronee` }));
    const r = rs.find((x) => x.title === 'ADMIN_DISCORD_USER_IDS');
    expect(r?.status).toBe('fail');
    expect(r?.detail).toContain('n° 2');
    expect(formatReport(rs)).not.toContain('valeur-secrete-erronee');
    expect(named(rs, 'Administrateur principal')).toEqual([]);
  });

  it('aucune des deux variables : échec avec indication des deux noms', async () => {
    const rs = await run(baseEnv());
    const r = rs.find((x) => x.title === 'ADMIN_DISCORD_USER_ID');
    expect(r?.status).toBe('fail');
    expect(r?.detail).toContain('ADMIN_DISCORD_USER_IDS');
    expect(exitCode(rs)).toBe(1);
  });

  it('valeur d’exemple : refusée', async () => {
    const rs = await run(baseEnv({ ADMIN_DISCORD_USER_IDS: 'change-me,change-me' }), { skipDiscord: true });
    expect(rs.find((x) => x.title === 'ADMIN_DISCORD_USER_IDS')).toMatchObject({
      status: 'fail',
      detail: expect.stringContaining('exemple') as string,
    });
  });

  it('liste longue : avertissement (chacun détient tous les droits)', async () => {
    const many = Array.from({ length: 12 }, (_, i) => String(910000000000000000n + BigInt(i))).join(',');
    const rs = await run(baseEnv({ ADMIN_DISCORD_USER_IDS: many }), { skipDiscord: true });
    expect(rs.find((x) => x.title === 'Nombre d’administrateurs principaux')?.status).toBe('warn');
  });

  it('le rapport ne contient jamais de secret avec plusieurs administrateurs', async () => {
    fake.members.delete(ADMIN2);
    const text = formatReport(await run(baseEnv({ ADMIN_DISCORD_USER_IDS: `${OWNER_ID},${ADMIN2},${ADMIN3}` })));
    for (const s of [TOKEN, SECRET, SESSION, 'SECRETDBMARKERpassw0rd']) expect(text).not.toContain(s);
  });
});
