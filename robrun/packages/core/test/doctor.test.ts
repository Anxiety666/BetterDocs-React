import { beforeEach, describe, expect, it } from 'vitest';
import { exitCode, formatReport, prismaDoctorDb, runDoctor, summarize, type CheckResult, type DoctorDb, type DoctorOptions } from '../src';
import { resetDb, testPrisma } from '../../../test-support/db';
import { FakeDiscord, GUILD_ID, OWNER_ID } from '../../../test-support/fake-discord';

/**
 * Tests de la commande de diagnostic, avec un FAUX Discord en mémoire, la vraie base de test et un faux site.
 * Ils ne prouvent PAS que les réponses réelles de Discord ont la forme simulée ici : voir docs/RAPPORT-PHASE-1.1.md.
 */
const prisma = testPrisma();

// Factice. Assemblé à l'exécution : le littéral entier ressemblerait à un vrai jeton et ferait bloquer les dépôts par les analyseurs de secrets.
const TOKEN = ['MTIzNDU2Nzg5MDEyMzQ1Njc4', 'GabcDE', 'SECRETTOKENMARKER0123456789abcd'].join('.');
const CLIENT_SECRET = 'SECRETCLIENTMARKER-0123456789abcdef';
const SESSION_SECRET = 'SECRETSESSIONMARKER-0123456789-abcdefghijklmnop';
const DB_PASSWORD = 'SECRETDBMARKERpassw0rd';
const SECRETS = [TOKEN, CLIENT_SECRET, SESSION_SECRET, DB_PASSWORD];
const CLIENT_ID = '222222222222222222';
const REDIRECT = 'http://localhost:3000/api/auth/callback';

const goodEnv = (over: Record<string, string> = {}): Record<string, string> => ({
  DATABASE_URL: `postgresql://robrun:${DB_PASSWORD}@localhost:5432/robrun_test`,
  DISCORD_CLIENT_ID: CLIENT_ID,
  DISCORD_CLIENT_SECRET: CLIENT_SECRET,
  DISCORD_BOT_TOKEN: TOKEN,
  DISCORD_GUILD_ID: GUILD_ID,
  DISCORD_REDIRECT_URI: REDIRECT,
  ADMIN_DISCORD_USER_ID: OWNER_ID,
  SESSION_SECRET,
  ...over,
});

let fake: FakeDiscord;
let web: { status: number | 'down' };

/** `fetch` unique : le site factice répond aux adresses locales, le faux Discord à tout le reste. */
const routedFetch: typeof fetch = (input, init) => {
  const url = typeof input === 'string' ? input : input instanceof URL ? input.toString() : input.url;
  if (url.startsWith('http://localhost:3000') || url.startsWith('https://rob.example.org')) {
    if (web.status === 'down') return Promise.reject(new TypeError('fetch failed'));
    return Promise.resolve(new Response(JSON.stringify({ status: 'ok' }), { status: web.status }));
  }
  return fake.fetch(input, init);
};

async function run(over: Partial<DoctorOptions> = {}, env: Record<string, string> = goodEnv()): Promise<CheckResult[]> {
  return runDoctor({ env, fetch: routedFetch, db: prismaDoctorDb(prisma), nodeVersion: 'v22.5.0', ...over });
}
/** Motif de recherche pour toMatchObject (typé `string` : le matcher Vitest renvoie `any`). */
const has = (part: string): string => expect.stringContaining(part) as string;
const find = (rs: CheckResult[], title: string) => rs.find((r) => r.title === title);

beforeEach(async () => {
  await resetDb();
  await prisma.discordRole.create({ data: { id: '700000000000000001', name: 'Admin' } });
  fake = new FakeDiscord();
  fake.botToken = TOKEN;
  fake.oauthClient = { id: CLIENT_ID, secret: CLIENT_SECRET };
  fake.application.redirect_uris = [REDIRECT];
  fake.addRole('700000000000000001', 'Admin');
  fake.addMember({ id: OWNER_ID, username: 'proprio', roles: [] });
  web = { status: 200 };
});

describe('diagnostic (npm run doctor) — configuration valide', () => {
  it('aucune erreur, et chaque contrôle attendu est présent', async () => {
    const rs = await run();
    expect(rs.filter((r) => r.status === 'fail')).toEqual([]);
    for (const t of [
      'Jeton du bot',
      'Cohérence jeton / identifiant d’application',
      'Intent « Server Members »',
      'Secret client OAuth2',
      'Bot présent sur le serveur',
      'Lecture des rôles',
      'Administrateur principal',
      'Adresse de retour déclarée dans le portail',
      'Connexion',
      'Tables',
      'Disponibilité',
    ]) {
      expect(find(rs, t)?.status, t).toBe('ok');
    }
    expect(exitCode(rs)).toBe(0);
    expect(formatReport(rs)).toContain('Tout est en ordre');
  });
});

describe('diagnostic — jamais de secret affiché', () => {
  it('rapport complet (cas heureux) : aucun secret', async () => {
    const text = formatReport(await run());
    for (const secret of SECRETS) expect(text).not.toContain(secret);
    expect(text).not.toMatch(/postgresql:\/\/[^\s]*@/); // pas d'URL avec identifiants
  });

  it('rapport avec de nombreuses erreurs (jeton, secret, base) : aucun secret non plus', async () => {
    fake.botToken = 'AUTRE';
    fake.oauthClient = { id: CLIENT_ID, secret: 'autre' };
    const broken: DoctorDb = {
      ping: () =>
        Promise.reject(Object.assign(new Error(`Can't reach postgresql://robrun:${DB_PASSWORD}@localhost:5432/robrun`), { code: 'P1001' })),
      existingTables: () => Promise.resolve([]),
      hasAuditTrigger: () => Promise.resolve(false),
      counts: () => Promise.resolve({ roles: 0, users: 0, lastVerifiedAt: null }),
    };
    const text = formatReport(await run({ db: broken }));
    for (const secret of SECRETS) expect(text).not.toContain(secret);
    expect(text).toContain('PostgreSQL est injoignable');
  });

  it('le rapport ne contient jamais le texte brut d’une exception', async () => {
    const throwing: DoctorDb = {
      ping: () => Promise.reject(new Error('MESSAGE-BRUT-INTERNE')),
      existingTables: () => Promise.resolve([]),
      hasAuditTrigger: () => Promise.resolve(false),
      counts: () => Promise.resolve({ roles: 0, users: 0, lastVerifiedAt: null }),
    };
    expect(formatReport(await run({ db: throwing }))).not.toContain('MESSAGE-BRUT-INTERNE');
  });
});

describe('diagnostic — configuration absente ou fausse', () => {
  it('aucune variable : explique comment créer le fichier .env, sans planter', async () => {
    const rs = await run({ db: null }, {});
    expect(find(rs, 'Fichier .env')?.hint).toContain('cp .env.example .env');
    for (const name of [
      'DISCORD_CLIENT_ID',
      'DISCORD_CLIENT_SECRET',
      'DISCORD_BOT_TOKEN',
      'DISCORD_GUILD_ID',
      'ADMIN_DISCORD_USER_ID',
      'DISCORD_REDIRECT_URI',
      'SESSION_SECRET',
      'DATABASE_URL',
    ]) {
      expect(find(rs, name)?.status, name).toBe('fail');
      expect(find(rs, name)?.hint, name).toBeTruthy();
    }
    expect(exitCode(rs)).toBe(1);
  });

  it('valeurs d’exemple de .env.example : refusées', async () => {
    const rs = await run(
      { skipDiscord: true, skipWeb: true },
      goodEnv({ DISCORD_BOT_TOKEN: 'change-me-token-0123456789-0123456789', SESSION_SECRET: 'change-me-' + 'x'.repeat(30) }),
    );
    expect(find(rs, 'DISCORD_BOT_TOKEN')).toMatchObject({ status: 'fail', detail: has('valeur d’exemple') });
    expect(find(rs, 'SESSION_SECRET')?.status).toBe('fail');
  });

  it('identifiant Discord mal formé (ex. un pseudo)', async () => {
    const rs = await run({ skipDiscord: true, skipWeb: true }, goodEnv({ DISCORD_GUILD_ID: 'MonSuperServeur' }));
    expect(find(rs, 'DISCORD_GUILD_ID')).toMatchObject({ status: 'fail', detail: has('17 à 20 chiffres') });
  });

  it('adresse de retour : mauvais chemin, HTTP non local, valeur absurde', async () => {
    const t = async (uri: string, extra: Record<string, string> = {}) =>
      find(await run({ skipDiscord: true, skipWeb: true }, goodEnv({ DISCORD_REDIRECT_URI: uri, ...extra })), 'Adresse de retour OAuth2');
    expect((await t('http://localhost:3000/callback'))?.status).toBe('fail');
    expect((await t('http://rob.example.org/api/auth/callback'))?.status).toBe('warn');
    expect((await t('http://rob.example.org/api/auth/callback', { NODE_ENV: 'production' }))?.status).toBe('fail');
    expect((await t('pas une adresse'))?.status).toBe('fail');
    expect((await t('https://rob.example.org/api/auth/callback?x=1'))?.status).toBe('fail');
    expect((await t('https://rob.example.org/api/auth/callback'))?.status).toBe('ok');
  });

  it('SESSION_SECRET trop court ou trop uniforme', async () => {
    expect(find(await run({ skipDiscord: true, skipWeb: true }, goodEnv({ SESSION_SECRET: 'court' })), 'SESSION_SECRET')?.status).toBe(
      'fail',
    );
    expect(
      find(await run({ skipDiscord: true, skipWeb: true }, goodEnv({ SESSION_SECRET: 'a'.repeat(48) })), 'SESSION_SECRET')?.status,
    ).toBe('warn');
  });

  it('ancienne variable de tolérance : avertissement « sans effet »', async () => {
    const rs = await run({ skipDiscord: true, skipWeb: true }, goodEnv({ PERMISSIONS_STALE_GRACE_SECONDS: '3600' }));
    expect(find(rs, 'PERMISSIONS_STALE_GRACE_SECONDS')?.status).toBe('warn');
  });

  it('délai de cache hors bornes : le site refuserait de démarrer, le diagnostic le dit', async () => {
    const rs = await run({ skipDiscord: true, skipWeb: true }, goodEnv({ PERMISSIONS_MAX_AGE_SECONDS: '300' }));
    expect(find(rs, 'Cohérence d’ensemble')).toMatchObject({
      status: 'fail',
      detail: has('PERMISSIONS_MAX_AGE_SECONDS'),
    });
  });
});

describe('diagnostic — Discord', () => {
  it('jeton du bot refusé (401) : erreur claire, vérifications dépendantes ignorées', async () => {
    fake.botToken = 'un-autre-jeton';
    const rs = await run();
    expect(find(rs, 'Jeton du bot')).toMatchObject({ status: 'fail', hint: has('Reset Token') });
    expect(find(rs, 'Bot présent sur le serveur')?.status).toBe('skip');
  });

  it('jeton d’une AUTRE application que DISCORD_CLIENT_ID', async () => {
    fake.application.id = '333333333333333333';
    expect(find(await run(), 'Cohérence jeton / identifiant d’application')?.status).toBe('fail');
  });

  it('intent « Server Members » désactivé', async () => {
    fake.application.flags = 0;
    expect(find(await run(), 'Intent « Server Members »')).toMatchObject({
      status: 'fail',
      hint: has('SERVER MEMBERS INTENT'),
    });
  });

  it('intents inutiles et bot public : avertissements (moindre privilège)', async () => {
    fake.application.flags = (1 << 14) | (1 << 12) | (1 << 18);
    fake.application.bot_public = true;
    const rs = await run();
    expect(find(rs, 'Intent « Presence »')?.status).toBe('warn');
    expect(find(rs, 'Intent « Message Content »')?.status).toBe('warn');
    expect(find(rs, 'Bot public')?.status).toBe('warn');
  });

  it('secret client faux : refusé par Discord', async () => {
    fake.oauthClient = { id: CLIENT_ID, secret: 'le-bon-secret-est-autre' };
    expect(find(await run(), 'Secret client OAuth2')).toMatchObject({ status: 'fail', hint: has('Reset Secret') });
  });

  it('adresse de retour non déclarée dans le portail', async () => {
    fake.application.redirect_uris = ['https://autre.example.org/api/auth/callback'];
    expect(find(await run(), 'Adresse de retour déclarée dans le portail')?.status).toBe('fail');
  });

  it('adresse de retour non vérifiable automatiquement : avertissement honnête (pas de faux « ok »)', async () => {
    fake.application.redirect_uris = null;
    expect(find(await run(), 'Adresse de retour déclarée dans le portail')?.status).toBe('warn');
  });

  it('bot absent du serveur : lien d’invitation fourni', async () => {
    fake.botInGuild = false;
    const r = find(await run(), 'Bot présent sur le serveur');
    expect(r?.status).toBe('fail');
    expect(r?.hint).toContain(`client_id=${CLIENT_ID}&scope=bot%20applications.commands&permissions=0`);
  });

  it('administrateur principal absent du serveur', async () => {
    fake.members.delete(OWNER_ID);
    expect(find(await run(), 'Administrateur principal')?.status).toBe('fail');
  });

  it('Discord injoignable : un seul message clair, pas de cascade d’erreurs', async () => {
    fake.down = true;
    const rs = await run();
    expect(rs.filter((r) => r.group === 'Discord')).toHaveLength(1);
    expect(find(rs, 'Accès à Discord')).toMatchObject({ status: 'fail', detail: has('impossible de joindre') });
  });

  it('mode hors ligne : aucune requête vers Discord', async () => {
    const before = fake.calls.length;
    await run({ skipDiscord: true });
    expect(fake.calls.length).toBe(before);
  });
});

describe('diagnostic — base de données', () => {
  it('base joignable et migrée : tables, journal protégé, rôles comptés', async () => {
    const rs = await run({ skipDiscord: true, skipWeb: true });
    expect(find(rs, 'Connexion')?.status).toBe('ok');
    expect(find(rs, 'Tables')?.status).toBe('ok');
    expect(find(rs, 'Journal d’audit protégé')?.status).toBe('ok');
    expect(find(rs, 'Rôles synchronisés')).toMatchObject({ status: 'ok', detail: has('1 rôle') });
  });

  it('migrations non appliquées : commande à lancer indiquée', async () => {
    const empty: DoctorDb = {
      ping: () => Promise.resolve(),
      existingTables: () => Promise.resolve(['User']),
      hasAuditTrigger: () => Promise.resolve(false),
      counts: () => Promise.resolve({ roles: 0, users: 0, lastVerifiedAt: null }),
    };
    expect(find(await run({ db: empty, skipDiscord: true, skipWeb: true }), 'Tables')).toMatchObject({
      status: 'fail',
      hint: has('npm run db:migrate:deploy'),
    });
  });

  it('aucun rôle synchronisé : avertissement qui renvoie vers le bot', async () => {
    await resetDb();
    expect(find(await run({ skipDiscord: true, skipWeb: true }), 'Rôles synchronisés')).toMatchObject({
      status: 'warn',
      hint: has('dev:bot'),
    });
  });

  it('base absente / identifiants refusés / base inexistante : messages distincts', async () => {
    const withCode = (code: string): DoctorDb => ({
      ping: () => Promise.reject(Object.assign(new Error('x'), { code })),
      existingTables: () => Promise.resolve([]),
      hasAuditTrigger: () => Promise.resolve(false),
      counts: () => Promise.resolve({ roles: 0, users: 0, lastVerifiedAt: null }),
    });
    const d = async (code: string) => find(await run({ db: withCode(code), skipDiscord: true, skipWeb: true }), 'Connexion')?.detail;
    expect(await d('P1001')).toContain('injoignable');
    expect(await d('P1000')).toContain('identifiants refusés');
    expect(await d('P1003')).toContain('n’existe pas');
  });
});

describe('diagnostic — site web', () => {
  it('site arrêté : avertissement (normal avant le premier lancement)', async () => {
    web = { status: 'down' };
    expect(find(await run({ skipDiscord: true }), 'Disponibilité')).toMatchObject({
      status: 'warn',
      hint: has('dev:web'),
    });
  });
  it('site qui ne joint pas sa base : erreur', async () => {
    web = { status: 503 };
    expect(find(await run({ skipDiscord: true }), 'Disponibilité')?.status).toBe('fail');
  });
  it('site mal configuré (500) : erreur', async () => {
    web = { status: 500 };
    expect(find(await run({ skipDiscord: true }), 'Disponibilité')?.status).toBe('fail');
  });
  it('adresse du site explicite (--site=)', async () => {
    const rs = await run({ skipDiscord: true, webUrl: 'https://rob.example.org' });
    expect(find(rs, 'Disponibilité')).toMatchObject({ status: 'ok', detail: has('rob.example.org') });
  });
});

describe('diagnostic — synthèse', () => {
  it('les avertissements ne bloquent pas (code 0), les erreurs oui (code 1)', () => {
    const base = { group: 'Discord' as const, title: 't', detail: 'd' };
    expect(exitCode([{ ...base, status: 'warn' }])).toBe(0);
    expect(
      exitCode([
        { ...base, status: 'warn' },
        { ...base, status: 'fail' },
      ]),
    ).toBe(1);
    expect(
      summarize([
        { ...base, status: 'ok' },
        { ...base, status: 'skip' },
      ]),
    ).toEqual({ ok: 1, warn: 0, fail: 0, skip: 1 });
  });
  it('version de Node trop ancienne', async () => {
    expect(find(await run({ nodeVersion: 'v20.11.0', skipDiscord: true, skipWeb: true }), 'Version de Node.js')?.status).toBe('fail');
  });
});
