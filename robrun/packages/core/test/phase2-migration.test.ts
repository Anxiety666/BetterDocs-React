import { spawnSync } from 'node:child_process';
import { readdirSync } from 'node:fs';
import path from 'node:path';
import { afterAll, describe, expect, it } from 'vitest';

/**
 * Migration de la phase 2 sur une installation EXISTANTE : les migrations précédentes sont appliquées, des données réelles sont
 * insérées, puis la migration de la phase 2 est appliquée seule. Rien ne doit être perdu ni modifié ; les nouvelles colonnes
 * sont vides ; les contraintes de la base refusent les valeurs invalides ; le rôle restreint obtient les droits attendus.
 */
const ROOT = path.resolve(__dirname, '../../..');
const MIGRATIONS = path.join(ROOT, 'packages/db/prisma/migrations');
const SCRIPT = path.join(ROOT, 'docker/postgres-init/01-app-role.sh');
const DB = 'robrun_phase2migration_test';
const ROLE = 'robrun_phase2_test_role';
const PASSWORD = 'pw-phase2-0123456789';

const admin = new URL(process.env.TEST_DATABASE_URL ?? 'postgresql://x@localhost/x_test');
const pgEnv = {
  ...process.env,
  PGHOST: admin.hostname,
  PGPORT: admin.port || '5432',
  PGUSER: decodeURIComponent(admin.username),
  PGPASSWORD: decodeURIComponent(admin.password),
};
const hasPsql = spawnSync('psql', ['--version']).status === 0;

function psql(db: string, args: string[], as?: { user: string; password: string }): { ok: boolean; out: string } {
  const env = as ? { ...pgEnv, PGUSER: as.user, PGPASSWORD: as.password } : pgEnv;
  const r = spawnSync('psql', ['--no-psqlrc', '-v', 'ON_ERROR_STOP=1', '-Atq', '-d', db, ...args], { env, encoding: 'utf8' });
  return { ok: r.status === 0, out: `${r.stdout}${r.stderr}`.trim() };
}
const sql = (q: string, as?: { user: string; password: string }) => psql(DB, ['-c', q], as);
const apply = (dir: string) => psql(DB, ['-f', path.join(MIGRATIONS, dir, 'migration.sql')]);

const all = readdirSync(MIGRATIONS)
  .filter((d) => /^\d{14}_/.test(d))
  .sort();
const phase2 = all.find((d) => d.endsWith('_phase2_members_announcements'));
// Seules les migrations ANTÉRIEURES à la phase 2 existent sur une installation « avant phase 2 » (les suivantes peuvent référencer ses tables).
const before = all.filter((d) => phase2 !== undefined && d < phase2);

let canRun = hasPsql && phase2 !== undefined;
if (canRun) {
  psql('postgres', ['-c', `DROP DATABASE IF EXISTS ${DB}`]);
  canRun = psql('postgres', ['-c', `CREATE DATABASE ${DB}`]).ok;
}
afterAll(() => {
  if (!hasPsql) return;
  psql(DB, ['-c', `DROP OWNED BY ${ROLE}`]);
  psql('postgres', ['-c', `DROP DATABASE IF EXISTS ${DB}`]);
  psql('postgres', ['-c', `DROP ROLE IF EXISTS ${ROLE}`]);
});

describe.skipIf(!canRun)('migration de la phase 2 sur une installation existante', () => {
  const snapshot = () =>
    sql(
      `SELECT md5(string_agg(t, '|' ORDER BY t)) FROM (
         SELECT 'U:' || id || username || "discordId" || "roleIds"::text || coalesce("firstLoginAt"::text,'') AS t FROM "User"
         UNION ALL SELECT 'S:' || id || "tokenHash" FROM "Session"
         UNION ALL SELECT 'R:' || id || name || position FROM "DiscordRole"
         UNION ALL SELECT 'P:' || id || "roleId" || permission FROM "RolePermission"
         UNION ALL SELECT 'A:' || id || action FROM "AuditLog") x`,
    ).out;

  it('conserve intégralement les données, les rôles, les permissions accordées et le journal ; n’accorde AUCUNE permission', () => {
    // Prisma crée sa table d'historique avant d'appliquer les migrations ; la migration « hardening » en retire l'accès au rôle restreint.
    expect(sql('CREATE TABLE IF NOT EXISTS _prisma_migrations (id int)').ok).toBe(true);
    for (const m of before) expect(apply(m).ok, m).toBe(true);
    const seed = [
      `INSERT INTO "User"(id, "discordId", username, "roleIds", "inGuild", "firstLoginAt", "lastLoginAt", "updatedAt") VALUES ('u1', '900000000000000001', 'ancien', ARRAY['700000000000000001'], true, now(), now(), now())`,
      `INSERT INTO "User"(id, "discordId", username, "updatedAt") VALUES ('u2', '900000000000000002', 'jamais-connecte', now())`,
      `INSERT INTO "Session"(id, "tokenHash", "userId", "expiresAt") VALUES ('s1', 'hash', 'u1', now() + interval '1 day')`,
      `INSERT INTO "DiscordRole"(id, name, "updatedAt") VALUES ('700000000000000001', 'Admin', now())`,
      `INSERT INTO "RolePermission"(id, "roleId", permission) VALUES ('p1', '700000000000000001', 'admin.access')`,
      `INSERT INTO "AuditLog"(id, category, action) VALUES ('a1', 'PERMISSIONS', 'permission.granted')`,
    ];
    for (const q of seed) expect(sql(q).ok, q).toBe(true);
    const snap = snapshot();
    const counts = sql(
      `SELECT (SELECT count(*) FROM "User") || '/' || (SELECT count(*) FROM "RolePermission") || '/' || (SELECT count(*) FROM "AuditLog")`,
    ).out;

    const r = apply(phase2!);
    expect(r.ok, r.out).toBe(true);

    expect(snapshot()).toBe(snap);
    expect(
      sql(
        `SELECT (SELECT count(*) FROM "User") || '/' || (SELECT count(*) FROM "RolePermission") || '/' || (SELECT count(*) FROM "AuditLog")`,
      ).out,
    ).toBe(counts);
    expect(sql(`SELECT permission FROM "RolePermission"`).out).toBe('admin.access'); // aucune permission ajoutée aux rôles existants
    // Nouvelles colonnes : vides pour tout le monde (aucune valeur inventée).
    expect(sql(`SELECT count(*) FROM "User" WHERE "robPseudo" IS NOT NULL OR bio IS NOT NULL OR "joinedGuildAt" IS NOT NULL`).out).toBe(
      '0',
    );
    // Distinction conservée : le membre jamais connecté reste sans première connexion.
    expect(sql(`SELECT count(*) FROM "User" WHERE "firstLoginAt" IS NULL`).out).toBe('1');
    // Réglages d'origine, annonces et état du bot vides.
    expect(sql(`SELECT id || '|' || "displayName" || '|' || "primaryColor" || '|' || version FROM "SiteSettings"`).out).toBe(
      'site|ROB RUN|#c0392b|1',
    );
    expect(sql(`SELECT (SELECT count(*) FROM "Announcement") || '/' || (SELECT count(*) FROM "BotHeartbeat")`).out).toBe('0/0');
    // Le journal reste en ajout seul.
    expect(sql(`UPDATE "AuditLog" SET action = 'x'`).ok).toBe(false);
  }, 60_000);

  it('rejouer la migration échoue proprement sans rien détruire (Prisma ne la rejoue jamais)', () => {
    const snap = snapshot();
    expect(apply(phase2!).ok).toBe(false);
    expect(snapshot()).toBe(snap);
  });

  it('les contraintes de la base refusent les valeurs invalides, même hors application', () => {
    const bad = [
      `UPDATE "SiteSettings" SET "primaryColor" = 'red'`,
      `UPDATE "SiteSettings" SET "primaryColor" = '#c0392b;x'`,
      `INSERT INTO "SiteSettings"(id, "updatedAt") VALUES ('autre', now())`,
      `INSERT INTO "BotHeartbeat"(id, "beatAt", "startedAt", version) VALUES ('autre', now(), now(), '1')`,
      `UPDATE "User" SET bio = repeat('x', 501) WHERE id = 'u1'`,
      `UPDATE "User" SET "robPseudo" = '' WHERE id = 'u1'`,
      `UPDATE "User" SET "robPseudo" = repeat('x', 33) WHERE id = 'u1'`,
      `INSERT INTO "Announcement"(id, title, content, "publishAt", "expiresAt", "createdById", "createdBy", "updatedAt") VALUES ('x', 't', 'c', now(), now() - interval '1 day', '1', 'a', now())`,
      `INSERT INTO "AnnouncementRole"("announcementId", "roleId") VALUES ('inexistante', '1')`,
    ];
    for (const q of bad) expect(sql(q).ok, q).toBe(false);
    expect(sql(`UPDATE "User" SET bio = repeat('x', 500), "robPseudo" = 'Valide' WHERE id = 'u1'`).ok).toBe(true);
  });

  it('une annonce supprimée emporte ses rôles ciblés (cascade) et rien d’autre', () => {
    expect(
      sql(
        `INSERT INTO "Announcement"(id, title, content, "publishAt", "createdById", "createdBy", "updatedAt") VALUES ('an1', 't', 'c', now(), '1', 'a', now())`,
      ).ok,
    ).toBe(true);
    expect(sql(`INSERT INTO "AnnouncementRole"("announcementId", "roleId") VALUES ('an1', '700000000000000001')`).ok).toBe(true);
    expect(sql(`DELETE FROM "Announcement" WHERE id = 'an1'`).ok).toBe(true);
    expect(sql(`SELECT count(*) FROM "AnnouncementRole"`).out).toBe('0');
    expect(sql(`SELECT count(*) FROM "DiscordRole"`).out).toBe('1');
  });

  it('le rôle restreint reçoit les droits DML sur les nouvelles tables (privilèges par défaut), sans aucun droit supplémentaire', () => {
    const env = { ...pgEnv, POSTGRES_USER: pgEnv.PGUSER, POSTGRES_DB: DB, APP_ROLE: ROLE, POSTGRES_APP_PASSWORD: PASSWORD };
    expect(spawnSync('sh', [SCRIPT], { env, encoding: 'utf8' }).status).toBe(0);
    const app = (q: string) => sql(q, { user: ROLE, password: PASSWORD });
    for (const q of [
      `INSERT INTO "Announcement"(id, title, content, "publishAt", "createdById", "createdBy", "updatedAt") VALUES ('an2', 't', 'c', now(), '1', 'a', now())`,
      `UPDATE "SiteSettings" SET "displayName" = 'Mon clan'`,
      `INSERT INTO "BotHeartbeat"(id, "beatAt", "startedAt", version) VALUES ('bot', now(), now(), '0.2.0')`,
      `UPDATE "BotHeartbeat" SET "gatewayConnected" = true`,
      `DELETE FROM "Announcement" WHERE id = 'an2'`,
    ]) {
      const r = app(q);
      expect(r.ok, `${q} -> ${r.out}`).toBe(true);
    }
    for (const q of [
      `TRUNCATE "SiteSettings"`,
      `DROP TABLE "Announcement"`,
      `ALTER TABLE "BotHeartbeat" ADD COLUMN z int`,
      `UPDATE "AuditLog" SET action = 'x'`,
    ]) {
      expect(app(q).ok, q).toBe(false);
    }
  }, 60_000);
});
