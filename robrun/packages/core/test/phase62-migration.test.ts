import { spawnSync } from 'node:child_process';
import { readdirSync } from 'node:fs';
import path from 'node:path';
import { afterAll, describe, expect, it } from 'vitest';

/**
 * Migration de la phase 6.2 (RGPD) sur une installation EXISTANTE : additive, aucune donnée ni permission touchée, purges désactivées.
 * La version déjà en ligne (qui ignore les nouvelles tables et la colonne `leftGuildAt`) doit continuer de fonctionner.
 */
const ROOT = path.resolve(__dirname, '../../..');
const MIGRATIONS = path.join(ROOT, 'packages/db/prisma/migrations');
const DB = 'robrun_phase62migration_test';

const admin = new URL(process.env.TEST_DATABASE_URL ?? 'postgresql://x@localhost/x_test');
const pgEnv = {
  ...process.env,
  PGHOST: admin.hostname,
  PGPORT: admin.port || '5432',
  PGUSER: decodeURIComponent(admin.username),
  PGPASSWORD: decodeURIComponent(admin.password),
};
const hasPsql = spawnSync('psql', ['--version']).status === 0;
const psql = (db: string, args: string[]) => {
  const r = spawnSync('psql', ['--no-psqlrc', '-v', 'ON_ERROR_STOP=1', '-Atq', '-d', db, ...args], { env: pgEnv, encoding: 'utf8' });
  return { ok: r.status === 0, out: `${r.stdout}${r.stderr}`.trim() };
};
const sql = (q: string) => psql(DB, ['-c', q]);
const apply = (dir: string) => psql(DB, ['-f', path.join(MIGRATIONS, dir, 'migration.sql')]);

const all = readdirSync(MIGRATIONS)
  .filter((d) => /^\d{14}_/.test(d))
  .sort();
const phase62 = all.find((d) => d.endsWith('_phase62_privacy'));
const before = all.filter((d) => phase62 !== undefined && d < phase62);

let canRun = hasPsql && phase62 !== undefined;
if (canRun) {
  psql('postgres', ['-c', `DROP DATABASE IF EXISTS ${DB}`]);
  canRun = psql('postgres', ['-c', `CREATE DATABASE ${DB}`]).ok;
}
afterAll(() => {
  if (hasPsql) psql('postgres', ['-c', `DROP DATABASE IF EXISTS ${DB}`]);
});

const NEW_TABLES = ['PrivacyRequest', 'PrivacyRequestApproval', 'PrivacyLog', 'PrivacySettings', 'PrivacyExclusion'];
const data = () =>
  sql(
    `SELECT md5(string_agg(t, '|' ORDER BY t)) FROM (
       SELECT 'U:' || id || "discordId" || username AS t FROM "User"
       UNION ALL SELECT 'C:' || id || amount || "memberDiscordId" || coalesce(comment, '') FROM "Contribution"
       UNION ALL SELECT 'P:' || id || "roleId" || permission FROM "RolePermission") x`,
  ).out;

describe.skipIf(!canRun)('migration de la phase 6.2 sur une installation existante', () => {
  it('est additive : données et permissions inchangées, purges désactivées par défaut', () => {
    expect(sql('CREATE TABLE IF NOT EXISTS _prisma_migrations (id int)').ok).toBe(true);
    for (const m of before) expect(apply(m).ok, m).toBe(true);
    const seed = [
      `INSERT INTO "User"(id, "discordId", username, "updatedAt") VALUES ('u1', '900000000000000001', 'ancien', now())`,
      `INSERT INTO "DiscordRole"(id, name, "updatedAt") VALUES ('700000000000000001', 'Admin', now())`,
      `INSERT INTO "RolePermission"(id, "roleId", permission) VALUES ('p1', '700000000000000001', 'announcements.view')`,
      `INSERT INTO "Contribution"(id, "memberDiscordId", amount, "originalAmount", "contributedAt", comment, "idempotencyKey", "recordedByDiscordId", "recordedByName", "recordedAt")
         VALUES ('c1', '900000000000000001', 1500, 1500, now(), 'don', 'idempotency-key-0001', '900000000000000001', 'ancien', now())`,
    ];
    for (const q of seed) expect(sql(q).ok, q).toBe(true);
    const d0 = data();
    const permissions = sql('SELECT count(*) FROM "RolePermission"').out;

    const r = apply(phase62!);
    expect(r.ok, r.out).toBe(true);

    expect(data()).toBe(d0);
    expect(sql('SELECT count(*) FROM "RolePermission"').out).toBe(permissions);
    for (const t of NEW_TABLES.filter((n) => n !== 'PrivacySettings')) expect(sql(`SELECT count(*) FROM "${t}"`).out, t).toBe('0');
    expect(
      sql(
        'SELECT "purgeIpEnabled" OR "purgeAuthEnabled" OR "purgeAuditEnabled" OR "purgeAnnouncementsEnabled" OR "anonymizeFormerEnabled" FROM "PrivacySettings"',
      ).out,
    ).toBe('f');
    // L'ancienne version continue d'écrire (nouvelle contribution, mise à jour d'un membre).
    expect(
      sql(
        `INSERT INTO "Contribution"(id, "memberDiscordId", amount, "originalAmount", "contributedAt", "idempotencyKey", "recordedByDiscordId", "recordedByName", "recordedAt")
           VALUES ('c2', '900000000000000001', 10, 10, now(), 'idempotency-key-0002', '900000000000000001', 'ancien', now())`,
      ).ok,
    ).toBe(true);
    expect(sql(`UPDATE "User" SET username = 'renomme' WHERE id = 'u1'`).ok).toBe(true);
  });

  it('les immuabilités tiennent après la migration (montant, date, statut) et les fonctions sont verrouillées', () => {
    expect(sql(`UPDATE "Contribution" SET amount = 1 WHERE id = 'c1'`).ok).toBe(false);
    expect(sql(`UPDATE "Contribution" SET status = 'CANCELLED' WHERE id = 'c1'`).ok).toBe(false);
    expect(sql(`SELECT has_function_privilege('public', 'robrun_privacy_erase_member(text,boolean)', 'EXECUTE')`).out).toBe('f');
    expect(sql(`SELECT has_function_privilege('public', 'robrun_privacy_purge(text)', 'EXECUTE')`).out).toBe('f');
  });

  it('rejouer la migration échoue proprement (Prisma ne la rejoue jamais)', () => {
    expect(apply(phase62!).ok).toBe(false);
  });
});
