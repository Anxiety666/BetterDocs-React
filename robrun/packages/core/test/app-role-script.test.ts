import { execFileSync, spawnSync } from 'node:child_process';
import path from 'node:path';
import { afterAll, describe, expect, it } from 'vitest';

/**
 * Valide `docker/postgres-init/01-app-role.sh` : configuration du rôle PostgreSQL restreint, idempotente et non destructive,
 * utilisable sur une installation existante. Exécute le VRAI script avec le VRAI `psql` contre deux bases jetables
 * (nom contenant « test »). Nécessite `psql` et un propriétaire autorisé à créer des bases ; sinon les tests sont ignorés.
 */
const ROOT = path.resolve(__dirname, '../../..');
const SCRIPT = path.join(ROOT, 'docker/postgres-init/01-app-role.sh');
const ROLE = 'robrun_script_test_role';
const DB_EXISTING = 'robrun_rolescript_existing_test';
const DB_FRESH = 'robrun_rolescript_fresh_test';

const admin = new URL(process.env.TEST_DATABASE_URL ?? 'postgresql://x@localhost/x_test');
const pgEnv = {
  ...process.env,
  PGHOST: admin.hostname,
  PGPORT: admin.port || '5432',
  PGUSER: decodeURIComponent(admin.username),
  PGPASSWORD: decodeURIComponent(admin.password),
};

const hasPsql = spawnSync('psql', ['--version']).status === 0;

function psql(db: string, sql: string, as?: { user: string; password: string }): { ok: boolean; out: string } {
  const env = as ? { ...pgEnv, PGUSER: as.user, PGPASSWORD: as.password } : pgEnv;
  const r = spawnSync('psql', ['--no-psqlrc', '-v', 'ON_ERROR_STOP=1', '-Atq', '-d', db, '-c', sql], { env, encoding: 'utf8' });
  return { ok: r.status === 0, out: `${r.stdout}${r.stderr}`.trim() };
}

function runScript(db: string, password: string | undefined): { status: number | null; out: string } {
  const env: NodeJS.ProcessEnv = { ...pgEnv, POSTGRES_USER: pgEnv.PGUSER, POSTGRES_DB: db, APP_ROLE: ROLE };
  if (password !== undefined) env.POSTGRES_APP_PASSWORD = password;
  else delete env.POSTGRES_APP_PASSWORD;
  const r = spawnSync('sh', [SCRIPT], { env, encoding: 'utf8' });
  return { status: r.status, out: `${r.stdout}${r.stderr}` };
}

function migrate(db: string): void {
  const url = new URL(admin.toString());
  url.pathname = `/${db}`;
  execFileSync('npx', ['prisma', 'migrate', 'deploy'], {
    cwd: path.join(ROOT, 'packages/db'),
    env: { ...process.env, DATABASE_URL: url.toString() },
    stdio: 'pipe',
  });
}

function as(password: string) {
  return { user: ROLE, password };
}

let canRun = hasPsql;
if (canRun) {
  for (const db of [DB_EXISTING, DB_FRESH]) {
    psql('postgres', `DROP DATABASE IF EXISTS ${db}`);
    if (!psql('postgres', `CREATE DATABASE ${db}`).ok) canRun = false;
  }
}

afterAll(() => {
  if (!hasPsql) return;
  for (const db of [DB_EXISTING, DB_FRESH]) {
    psql(db, `DROP OWNED BY ${ROLE}`);
    psql('postgres', `DROP DATABASE IF EXISTS ${db}`);
  }
  psql('postgres', `DROP ROLE IF EXISTS ${ROLE}`);
});

describe.skipIf(!canRun)('script de configuration du rôle restreint (installation existante)', () => {
  it('sans mot de passe : refus net, rien n’est créé', () => {
    const r = runScript(DB_EXISTING, undefined);
    expect(r.status).not.toBe(0);
    expect(psql('postgres', `SELECT count(*) FROM pg_roles WHERE rolname = '${ROLE}'`).out).toBe('0');
  });

  it('installation existante : migrations et données déjà présentes, deux exécutions, rien n’est perdu, droits exacts', () => {
    migrate(DB_EXISTING);
    const owner = (sql: string) => psql(DB_EXISTING, sql);
    expect(owner(`INSERT INTO "User"(id, "discordId", username, "updatedAt") VALUES ('u1', '900000000000000001', 'x', now())`).ok).toBe(
      true,
    );
    expect(owner(`INSERT INTO "AuditLog"(id, category, action) VALUES ('a1', 'SYSTEM', 'test')`).ok).toBe(true);
    const before = owner(
      `SELECT (SELECT count(*) FROM "User") || '/' || (SELECT count(*) FROM "AuditLog") || '/' || (SELECT count(*) FROM _prisma_migrations)`,
    ).out;

    const first = runScript(DB_EXISTING, 'pw-one-0123456789');
    const second = runScript(DB_EXISTING, 'pw-one-0123456789');
    expect(first.status, first.out).toBe(0);
    expect(second.status, second.out).toBe(0);
    expect(second.out).toBe(first.out);
    // Non destructif : mêmes données, mêmes migrations enregistrées.
    expect(
      owner(
        `SELECT (SELECT count(*) FROM "User") || '/' || (SELECT count(*) FROM "AuditLog") || '/' || (SELECT count(*) FROM _prisma_migrations)`,
      ).out,
    ).toBe(before);

    const app = (sql: string) => psql(DB_EXISTING, sql, as('pw-one-0123456789'));
    // Autorisé : lecture/écriture des données, ajout au journal.
    expect(app(`SELECT count(*) FROM "User"`).out).toBe('1');
    expect(app(`UPDATE "User" SET username = 'y'`).ok).toBe(true);
    expect(app(`INSERT INTO "AuditLog"(id, category, action) VALUES ('a2', 'SYSTEM', 'test')`).ok).toBe(true);
    expect(app(`SELECT count(*) FROM "AuditLog"`).out).toBe('2');
    // Refusé : tout le reste, y compris par DROIT (pas seulement par le trigger du journal).
    for (const sql of [
      `UPDATE "AuditLog" SET action = 'z'`,
      `DELETE FROM "AuditLog"`,
      `TRUNCATE "User"`,
      `SELECT * FROM _prisma_migrations`,
      `DROP TABLE "User"`,
      `ALTER TABLE "User" ADD COLUMN zz int`,
      `CREATE TABLE zz (a int)`,
    ]) {
      const r = app(sql);
      expect(r.ok, sql).toBe(false);
      expect(r.out, sql).toMatch(/permission denied|must be owner/);
    }
    expect(psql('postgres', `SELECT rolsuper OR rolcreatedb OR rolcreaterole FROM pg_roles WHERE rolname = '${ROLE}'`).out).toBe('f');
    // Phase 7 : le script (octroi général + privilèges par défaut) ne doit PAS élargir les droits des tables d'opérations.
    const priv = (table: string, p: string) => psql(DB_EXISTING, `SELECT has_table_privilege('${ROLE}', 'public."${table}"', '${p}')`).out;
    for (const t of [
      'ClanEvent',
      'ClanEventParticipation',
      'ClanEventDiscord',
      'ClanEventReminder',
      'ClanEventNotice',
      'ClanEventSettings',
    ]) {
      expect(priv(t, 'SELECT'), t).toBe('t');
      expect(priv(t, 'INSERT'), t).toBe('t');
      expect(priv(t, 'UPDATE'), t).toBe('t');
      expect(priv(t, 'DELETE'), `${t} DELETE`).toBe('f');
      expect(priv(t, 'TRUNCATE'), `${t} TRUNCATE`).toBe('f');
    }
    expect(app(`DELETE FROM "ClanEvent"`).out).toMatch(/permission denied/);
    expect(app(`DELETE FROM "ClanEventParticipation"`).out).toMatch(/permission denied/);
    // Phase 11 : rappels privés — un refus est conservé (INSERT seul), l'historique n'est jamais effaçable.
    expect(priv('ReminderOptOut', 'INSERT')).toBe('t');
    for (const p of ['UPDATE', 'DELETE', 'TRUNCATE']) expect(priv('ReminderOptOut', p), `ReminderOptOut ${p}`).toBe('f');
    expect(priv('ReminderDelivery', 'UPDATE')).toBe('t');
    for (const p of ['DELETE', 'TRUNCATE']) expect(priv('ReminderDelivery', p), `ReminderDelivery ${p}`).toBe('f');
    expect(priv('ReminderSettings', 'DELETE')).toBe('f');
  }, 90_000);

  it('un nouveau mot de passe remplace l’ancien (resynchronisation avec .env)', () => {
    expect(runScript(DB_EXISTING, 'pw-two-0123456789').status).toBe(0);
    expect(psql(DB_EXISTING, 'SELECT 1', as('pw-one-0123456789')).ok).toBe(false);
    expect(psql(DB_EXISTING, 'SELECT 1', as('pw-two-0123456789')).ok).toBe(true);
  }, 30_000);

  it('ordre inverse (volume neuf : script AVANT les migrations) : mêmes droits ensuite', () => {
    const r = runScript(DB_FRESH, 'pw-fresh-0123456789');
    expect(r.status, r.out).toBe(0);
    migrate(DB_FRESH);
    const app = (sql: string) => psql(DB_FRESH, sql, as('pw-fresh-0123456789'));
    expect(app(`SELECT count(*) FROM "User"`).out).toBe('0');
    expect(app(`INSERT INTO "AuditLog"(id, category, action) VALUES ('a1', 'SYSTEM', 'test')`).ok).toBe(true);
    expect(app(`DELETE FROM "AuditLog"`).ok).toBe(false);
    expect(app(`TRUNCATE "User"`).ok).toBe(false);
    // `_prisma_migrations` n'existait pas encore au premier passage. Avec le vrai rôle `robrun_app`, la migration « hardening »
    // en retire l'accès (vérifié à part, avec ce nom exact) ; le rôle de ce test porte un autre nom, que la migration ne vise
    // pas : un second passage du script (idempotent) suffit à fermer l'accès.
    expect(runScript(DB_FRESH, 'pw-fresh-0123456789').status).toBe(0);
    expect(app(`SELECT * FROM _prisma_migrations`).ok).toBe(false);
  }, 90_000);
});
