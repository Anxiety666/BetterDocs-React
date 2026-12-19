import { spawnSync } from 'node:child_process';
import { readdirSync } from 'node:fs';
import path from 'node:path';
import { afterAll, describe, expect, it } from 'vitest';

/**
 * Migration de la phase 3 sur une installation de phase 2 EXISTANTE : les migrations précédentes sont appliquées, des données
 * réelles sont insérées, puis la migration de la phase 3 est appliquée seule. Rien ne doit être perdu ni modifié, aucune
 * permission ne doit être accordée, et la base elle-même (hors application) doit refuser toute suppression ou réécriture
 * d'une contribution ou de son historique.
 */
const ROOT = path.resolve(__dirname, '../../..');
const MIGRATIONS = path.join(ROOT, 'packages/db/prisma/migrations');
const SCRIPT = path.join(ROOT, 'docker/postgres-init/01-app-role.sh');
const DB = 'robrun_phase3migration_test';
const ROLE = 'robrun_phase3_test_role';
const PASSWORD = 'pw-phase3-0123456789';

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
const phase3 = all.find((d) => d.endsWith('_phase3_contributions'));
const before = all.filter((d) => phase3 !== undefined && d < phase3);

let canRun = hasPsql && phase3 !== undefined;
if (canRun) {
  psql('postgres', ['-c', `DROP DATABASE IF EXISTS ${DB}`]);
  canRun = psql('postgres', ['-c', `CREATE DATABASE ${DB}`]).ok;
}
afterAll(() => {
  if (!hasPsql) return;
  psql(DB, ['-c', `DROP OWNED BY ${ROLE}`]);
  psql('postgres', ['-c', `DROP DATABASE IF EXISTS ${DB}`]);
  psql('postgres', ['-c', `DROP ROLE IF EXISTS ${ROLE}`]);
}, 60_000);

const DONOR = '900000000000000001';
const WHO = '900000000000000002';
const insertContribution = (id: string, extra = '') =>
  `INSERT INTO "Contribution"(id, "memberDiscordId", amount, "originalAmount", "contributedAt", status, version, "idempotencyKey", "recordedByDiscordId", "recordedByName", "recordedAt"${extra ? ', ' + extra.split('|')[0] : ''})
   VALUES ('${id}', '${DONOR}', 1000, 1000, now(), 'ACTIVE', 1, 'cle-${id}-0123456789abcdef', '${WHO}', 'capitaine', now()${extra ? ', ' + extra.split('|')[1] : ''})`;

describe.skipIf(!canRun)('migration de la phase 3 sur une installation de phase 2 existante', () => {
  const snapshot = () =>
    sql(
      `SELECT md5(string_agg(t, '|' ORDER BY t)) FROM (
         SELECT 'U:' || id || username || "discordId" || "roleIds"::text || coalesce("robPseudo",'') AS t FROM "User"
         UNION ALL SELECT 'S:' || id || "tokenHash" FROM "Session"
         UNION ALL SELECT 'R:' || id || name || position FROM "DiscordRole"
         UNION ALL SELECT 'P:' || id || "roleId" || permission FROM "RolePermission"
         UNION ALL SELECT 'A:' || id || action FROM "AuditLog"
         UNION ALL SELECT 'N:' || id || title FROM "Announcement"
         UNION ALL SELECT 'T:' || id || "displayName" || version FROM "SiteSettings") x`,
    ).out;

  it('conserve intégralement les données de phase 2 ; n’accorde AUCUNE permission ; ne rattache aucun rôle à un modèle', () => {
    expect(sql('CREATE TABLE IF NOT EXISTS _prisma_migrations (id int)').ok).toBe(true);
    for (const m of before) expect(apply(m).ok, m).toBe(true);
    const seed = [
      `INSERT INTO "User"(id, "discordId", username, "roleIds", "inGuild", "firstLoginAt", "robPseudo", "updatedAt") VALUES ('u1', '${DONOR}', 'donateur', ARRAY['700000000000000001'], true, now(), 'Donateur', now())`,
      `INSERT INTO "User"(id, "discordId", username, "inGuild", "updatedAt") VALUES ('u2', '${WHO}', 'capitaine', true, now())`,
      `INSERT INTO "Session"(id, "tokenHash", "userId", "expiresAt") VALUES ('s1', 'hash', 'u1', now() + interval '1 day')`,
      `INSERT INTO "DiscordRole"(id, name, position, "updatedAt") VALUES ('700000000000000001', 'Admin', 40, now())`,
      `INSERT INTO "RolePermission"(id, "roleId", permission) VALUES ('p1', '700000000000000001', 'admin.access')`,
      `INSERT INTO "AuditLog"(id, category, action) VALUES ('a1', 'PERMISSIONS', 'permission.granted')`,
      `INSERT INTO "Announcement"(id, title, content, "publishAt", "createdById", "createdBy", "updatedAt") VALUES ('an1', 'Bienvenue', 'c', now(), '1', 'a', now())`,
    ];
    for (const q of seed) expect(sql(q).ok, q).toBe(true);
    const snap = snapshot();

    const r = apply(phase3!);
    expect(r.ok, r.out).toBe(true);

    expect(snapshot()).toBe(snap);
    expect(sql(`SELECT permission FROM "RolePermission"`).out).toBe('admin.access'); // aucune permission de contribution accordée
    expect(sql(`SELECT count(*) FROM "RolePermission" WHERE permission LIKE 'contributions.%'`).out).toBe('0');
    expect(sql(`SELECT count(*) FROM "DiscordRole" WHERE "templateKey" IS NOT NULL OR "templateAppliedAt" IS NOT NULL`).out).toBe('0');
    expect(
      sql(
        `SELECT (SELECT count(*) FROM "Contribution") || '/' || (SELECT count(*) FROM "ContributionRevision") || '/' || (SELECT count(*) FROM "PermissionTemplate")`,
      ).out,
    ).toBe('0/0/0');
    expect(sql(`UPDATE "AuditLog" SET action = 'x'`).ok).toBe(false); // le journal reste en ajout seul
  }, 60_000);

  it('rejouer la migration échoue proprement sans rien détruire', () => {
    const snap = snapshot();
    expect(apply(phase3!).ok).toBe(false);
    expect(snapshot()).toBe(snap);
  });

  it('une contribution s’enregistre ; la base refuse montants, commentaires, clés et dates invalides, et un donateur inexistant', () => {
    expect(sql(insertContribution('c1')).ok).toBe(true);
    const bad = [
      insertContribution('c2').replace('1000, 1000', '0, 0'),
      insertContribution('c3').replace('1000, 1000', '-5, -5'),
      insertContribution('c4').replace('1000, 1000', '1000000000000001, 1000000000000001'),
      insertContribution('c5').replace('1000, 1000', '10.5, 10.5'), // NUMERIC(24,0) : décimales arrondies, mais jamais acceptées comme telles
      insertContribution('c6').replace("'cle-c6-0123456789abcdef'", "'court'"),
      insertContribution('c7').replace(`'${DONOR}', 1000`, `'999999999999999999', 1000`), // donateur inconnu
      insertContribution('c8', `comment|'${'x'.repeat(301)}'`),
      insertContribution('c9').replace("'cle-c9-0123456789abcdef'", "'cle-c1-0123456789abcdef'"), // même clé, même auteur
    ];
    for (const q of bad) {
      const r = sql(q);
      if (q.includes('10.5')) continue; // arrondi par NUMERIC(24,0) : vérifié ci-dessous
      expect(r.ok, q).toBe(false);
    }
    expect(sql(`SELECT amount FROM "Contribution" WHERE id = 'c5'`).out).toBe('11'); // jamais de fraction stockée
    expect(sql(`DELETE FROM "Contribution" WHERE id = 'c5'`).ok).toBe(false); // (et même ce don arrondi ne peut plus être supprimé)
    expect(sql(insertContribution('c8', `comment|'${'x'.repeat(300)}'`)).ok).toBe(true);
  });

  it('la base refuse toute suppression de contribution, même au propriétaire de la base, et la suppression d’un donateur ayant des dons', () => {
    expect(sql(`DELETE FROM "Contribution" WHERE id = 'c1'`).out).toContain('jamais supprimée');
    expect(sql(`DELETE FROM "Contribution"`).ok).toBe(false);
    expect(sql(`DELETE FROM "User" WHERE "discordId" = '${DONOR}'`).ok).toBe(false); // un donateur ayant des dons ne peut pas être supprimé (RESTRICT)
    expect(sql(`SELECT count(*) FROM "Contribution" WHERE id = 'c1'`).out).toBe('1');
  });

  it('les champs d’origine sont immuables ; une modification sans révision correspondante est refusée', () => {
    for (const set of [
      `"originalAmount" = 5`,
      `"memberDiscordId" = '${WHO}'`,
      `"recordedByDiscordId" = '${DONOR}'`,
      `"recordedByName" = 'autre'`,
      `"recordedAt" = now() - interval '1 year'`,
      `"idempotencyKey" = 'cle-modifiee-0123456789abcdef'`,
    ]) {
      expect(sql(`UPDATE "Contribution" SET ${set} WHERE id = 'c1'`).ok, set).toBe(false);
    }
    // Montant modifié sans révision, ou sans incrémenter la version : refusé.
    expect(sql(`UPDATE "Contribution" SET amount = 1 WHERE id = 'c1'`).ok).toBe(false);
    expect(sql(`UPDATE "Contribution" SET amount = 1, version = 2 WHERE id = 'c1'`).ok).toBe(false);
    expect(sql(`UPDATE "Contribution" SET status = 'CANCELLED', version = 2 WHERE id = 'c1'`).ok).toBe(false);
    expect(sql(`SELECT amount || '/' || version || '/' || status FROM "Contribution" WHERE id = 'c1'`).out).toBe('1000/1/ACTIVE');
  });

  const revision = (id: string, version: number, kind: string, extra = '') =>
    `INSERT INTO "ContributionRevision"(id, "contributionId", kind, version, "previousAmount", "newAmount", "previousContributedAt", reason, "byDiscordId", "byName", at${extra ? ', ' + extra.split('|')[0] : ''})
     VALUES ('${id}', 'c1', '${kind}', ${version}, 1000, ${kind === 'CORRECTED' ? 1200 : 'NULL'}, now(), 'erreur de saisie', '${WHO}', 'capitaine', now()${extra ? ', ' + extra.split('|')[1] : ''})`;

  it('correction : révision d’abord, puis mise à jour (version +1) ; motif trop court refusé ; historique en ajout seul', () => {
    expect(sql(revision('r0', 2, 'CORRECTED').replace("'erreur de saisie'", "'x'")).ok).toBe(false); // motif < 5 caractères
    expect(sql(revision('r1', 2, 'CORRECTED')).ok).toBe(true);
    expect(
      sql(`UPDATE "Contribution" SET amount = 1200, version = 2, "lastModifiedAt" = now(), "lastModifiedBy" = '${WHO}' WHERE id = 'c1'`).ok,
    ).toBe(true);
    expect(sql(`SELECT "originalAmount" || '/' || amount || '/' || version FROM "Contribution" WHERE id = 'c1'`).out).toBe('1000/1200/2');
    // Deux révisions de même version pour un même don : impossible (aucune correction « concurrente » ne passe deux fois).
    expect(sql(revision('r2', 2, 'CORRECTED')).ok).toBe(false);
    // L'historique ne se modifie ni ne se supprime.
    expect(sql(`UPDATE "ContributionRevision" SET reason = 'réécrit' WHERE id = 'r1'`).ok).toBe(false);
    expect(sql(`DELETE FROM "ContributionRevision" WHERE id = 'r1'`).ok).toBe(false);
    expect(sql(`DELETE FROM "ContributionRevision"`).ok).toBe(false);
  });

  it('annulation : jamais de suppression, la ligne reste ; une contribution annulée est définitivement figée', () => {
    expect(sql(revision('r3', 3, 'CANCELLED')).ok).toBe(true);
    expect(
      sql(
        `UPDATE "Contribution" SET status = 'CANCELLED', version = 3, "lastModifiedAt" = now(), "lastModifiedBy" = '${WHO}' WHERE id = 'c1'`,
      ).ok,
    ).toBe(true);
    expect(sql(`SELECT status || '/' || "originalAmount" FROM "Contribution" WHERE id = 'c1'`).out).toBe('CANCELLED/1000');
    expect(sql(`UPDATE "Contribution" SET status = 'ACTIVE', version = 4 WHERE id = 'c1'`).ok).toBe(false); // pas de « dés-annulation » silencieuse
    expect(sql(`UPDATE "Contribution" SET amount = 9 WHERE id = 'c1'`).ok).toBe(false);
    expect(sql(`DELETE FROM "Contribution" WHERE id = 'c1'`).ok).toBe(false);
    expect(sql(`SELECT count(*) FROM "ContributionRevision" WHERE "contributionId" = 'c1'`).out).toBe('2');
  });

  it('modèles de permissions et rattachement des rôles : seules les trois clés connues sont acceptées', () => {
    expect(
      sql(
        `INSERT INTO "PermissionTemplate"(key, permissions, "updatedBy", "updatedAt") VALUES ('capitaine', ARRAY['contributions.create'], '${WHO}', now())`,
      ).ok,
    ).toBe(true);
    expect(
      sql(`INSERT INTO "PermissionTemplate"(key, permissions, "updatedBy", "updatedAt") VALUES ('autre', ARRAY[]::text[], '${WHO}', now())`)
        .ok,
    ).toBe(false);
    expect(sql(`UPDATE "DiscordRole" SET "templateKey" = 'membre', "templateAppliedAt" = now() WHERE id = '700000000000000001'`).ok).toBe(
      true,
    );
    expect(sql(`UPDATE "DiscordRole" SET "templateKey" = 'chef' WHERE id = '700000000000000001'`).ok).toBe(false);
  });

  it('le rôle restreint peut enregistrer et réviser mais jamais supprimer ; l’historique est en lecture/ajout seuls', () => {
    const env = { ...pgEnv, POSTGRES_USER: pgEnv.PGUSER, POSTGRES_DB: DB, APP_ROLE: ROLE, POSTGRES_APP_PASSWORD: PASSWORD };
    expect(spawnSync('sh', [SCRIPT], { env, encoding: 'utf8' }).status).toBe(0);
    const app = (q: string) => sql(q, { user: ROLE, password: PASSWORD });
    const ok = (q: string) => {
      const r = app(q);
      expect(r.ok, `${q} -> ${r.out}`).toBe(true);
    };
    ok(`SELECT count(*) FROM "Contribution"`);
    ok(insertContribution('c20'));
    ok(`INSERT INTO "ContributionRevision"(id, "contributionId", kind, version, "previousAmount", "newAmount", "previousContributedAt", reason, "byDiscordId", "byName", at)
        VALUES ('r20', 'c20', 'CORRECTED', 2, 1000, 1500, now(), 'erreur de saisie', '${WHO}', 'capitaine', now())`);
    ok(`UPDATE "Contribution" SET amount = 1500, version = 2 WHERE id = 'c20'`);
    ok(`SELECT count(*) FROM "ContributionRevision"`);
    ok(
      `INSERT INTO "PermissionTemplate"(key, permissions, "updatedBy", "updatedAt") VALUES ('membre', ARRAY['contributions.view'], '${WHO}', now())`,
    );

    for (const q of [
      `DELETE FROM "Contribution" WHERE id = 'c20'`,
      `TRUNCATE "Contribution"`,
      `TRUNCATE "ContributionRevision"`,
      `UPDATE "ContributionRevision" SET reason = 'réécrit' WHERE id = 'r20'`,
      `DELETE FROM "ContributionRevision" WHERE id = 'r20'`,
      `DROP TABLE "Contribution"`,
      `ALTER TABLE "Contribution" DISABLE TRIGGER "Contribution_guard"`,
      `DROP TRIGGER "ContributionRevision_append_only" ON "ContributionRevision"`,
      `UPDATE "AuditLog" SET action = 'x'`,
    ]) {
      expect(app(q).ok, q).toBe(false);
    }
  }, 60_000);

  it('rejouer le script du rôle restreint ne rend PAS le droit de suppression (idempotent)', () => {
    const env = { ...pgEnv, POSTGRES_USER: pgEnv.PGUSER, POSTGRES_DB: DB, APP_ROLE: ROLE, POSTGRES_APP_PASSWORD: PASSWORD };
    expect(spawnSync('sh', [SCRIPT], { env, encoding: 'utf8' }).status).toBe(0);
    expect(sql(`DELETE FROM "Contribution" WHERE id = 'c20'`, { user: ROLE, password: PASSWORD }).ok).toBe(false);
    expect(sql(`UPDATE "ContributionRevision" SET reason = 'réécrit'`, { user: ROLE, password: PASSWORD }).ok).toBe(false);
    expect(sql(`SELECT has_table_privilege('${ROLE}', '"Contribution"', 'DELETE')`).out).toBe('f');
    expect(sql(`SELECT has_table_privilege('${ROLE}', '"ContributionRevision"', 'UPDATE')`).out).toBe('f');
  }, 60_000);
});
