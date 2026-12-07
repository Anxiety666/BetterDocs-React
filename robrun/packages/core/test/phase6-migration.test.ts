import { spawnSync } from 'node:child_process';
import { readdirSync } from 'node:fs';
import path from 'node:path';
import { afterAll, describe, expect, it } from 'vitest';

/**
 * Migration de la phase 6 (publication des annonces sur Discord) sur une installation EXISTANTE : elle est ADDITIVE.
 * Railway déploie la branche automatiquement : la version déjà en ligne doit continuer de fonctionner pendant et après la migration
 * (aucune table ni colonne existante modifiée, aucune donnée touchée, aucune permission accordée).
 */
const ROOT = path.resolve(__dirname, '../../..');
const MIGRATIONS = path.join(ROOT, 'packages/db/prisma/migrations');
const DB = 'robrun_phase6migration_test';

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
const phase6 = all.find((d) => d.endsWith('_phase6_announcement_discord'));
const before = all.filter((d) => phase6 !== undefined && d < phase6);

let canRun = hasPsql && phase6 !== undefined;
if (canRun) {
  psql('postgres', ['-c', `DROP DATABASE IF EXISTS ${DB}`]);
  canRun = psql('postgres', ['-c', `CREATE DATABASE ${DB}`]).ok;
}
afterAll(() => {
  if (hasPsql) psql('postgres', ['-c', `DROP DATABASE IF EXISTS ${DB}`]);
});

const NEW_TABLES = ['AnnouncementDiscord', 'AnnouncementDiscordSettings'];
const structure = () =>
  sql(
    `SELECT md5(string_agg(table_name || '.' || column_name || ':' || data_type || ':' || is_nullable || ':' || coalesce(column_default,''), '|' ORDER BY table_name, column_name))
       FROM information_schema.columns WHERE table_schema = 'public' AND table_name NOT IN ('${NEW_TABLES.join("','")}')`,
  ).out;
const data = () =>
  sql(
    `SELECT md5(string_agg(t, '|' ORDER BY t)) FROM (
       SELECT 'A:' || id || title || version AS t FROM "Announcement"
       UNION ALL SELECT 'R:' || "announcementId" || "roleId" FROM "AnnouncementRole"
       UNION ALL SELECT 'P:' || id || "roleId" || permission FROM "RolePermission"
       UNION ALL SELECT 'U:' || id || "discordId" FROM "User") x`,
  ).out;

describe.skipIf(!canRun)('migration de la phase 6 sur une installation existante', () => {
  it('est additive : structure et données existantes inchangées, nouvelles tables vides, aucune permission accordée', () => {
    expect(sql('CREATE TABLE IF NOT EXISTS _prisma_migrations (id int)').ok).toBe(true);
    for (const m of before) expect(apply(m).ok, m).toBe(true);
    const seed = [
      `INSERT INTO "User"(id, "discordId", username, "updatedAt") VALUES ('u1', '900000000000000001', 'ancien', now())`,
      `INSERT INTO "DiscordRole"(id, name, "updatedAt") VALUES ('700000000000000001', 'Admin', now())`,
      `INSERT INTO "RolePermission"(id, "roleId", permission) VALUES ('p1', '700000000000000001', 'announcements.view')`,
      `INSERT INTO "Announcement"(id, title, content, "publishAt", "createdById", "createdBy", "updatedAt") VALUES ('an1', 'T', 'C', now(), '900000000000000001', 'ancien', now())`,
      `INSERT INTO "AnnouncementRole"("announcementId", "roleId") VALUES ('an1', '700000000000000001')`,
    ];
    for (const q of seed) expect(sql(q).ok, q).toBe(true);
    const [s0, d0] = [structure(), data()];
    const permissions = sql('SELECT count(*) FROM "RolePermission"').out;

    const r = apply(phase6!);
    expect(r.ok, r.out).toBe(true);

    expect(structure()).toBe(s0);
    expect(data()).toBe(d0);
    expect(sql('SELECT count(*) FROM "RolePermission"').out).toBe(permissions);
    for (const t of NEW_TABLES) expect(sql(`SELECT count(*) FROM "${t}"`).out, t).toBe('0');
    // L'ancienne version (qui ignore ces tables) continue d'écrire et de lire les annonces.
    expect(
      sql(
        `INSERT INTO "Announcement"(id, title, content, "publishAt", "createdById", "createdBy", "updatedAt") VALUES ('an2', 'T2', 'C', now(), 'x', 'x', now())`,
      ).ok,
    ).toBe(true);
    expect(sql(`UPDATE "Announcement" SET title = 'T3' WHERE id = 'an2'`).ok).toBe(true);
  });

  it('contraintes : un seul réglage de salon, une publication par annonce, suppression en cascade', () => {
    expect(sql(`INSERT INTO "AnnouncementDiscordSettings"(id) VALUES ('autre')`).ok).toBe(false);
    expect(sql(`INSERT INTO "AnnouncementDiscordSettings"(id, "channelId") VALUES ('announcements', '810000000000000001')`).ok).toBe(true);
    const row = (nonce: string, id = 'an1') =>
      `INSERT INTO "AnnouncementDiscord"("announcementId", "channelId", "desiredVersion", nonce, "requestedBy", "updatedAt") VALUES ('${id}', '810000000000000001', 1, '${nonce}', 'x', now())`;
    expect(sql(row('n1')).ok).toBe(true);
    expect(sql(row('n2')).ok).toBe(false); // une seule publication par annonce
    expect(sql(row('n1', 'an2')).ok).toBe(false); // nonce unique
    expect(sql(`DELETE FROM "Announcement" WHERE id = 'an1'`).ok).toBe(true);
    expect(sql('SELECT count(*) FROM "AnnouncementDiscord"').out).toBe('0');
  });

  it('rejouer la migration échoue proprement (Prisma ne la rejoue jamais)', () => {
    expect(apply(phase6!).ok).toBe(false);
  });
});
