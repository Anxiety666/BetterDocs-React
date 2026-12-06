import { spawnSync } from 'node:child_process';
import { readdirSync } from 'node:fs';
import path from 'node:path';
import { afterAll, describe, expect, it } from 'vitest';

/**
 * Migration du complément de la phase 3 (catégorie « argent rapporté / argent dépensé ») appliquée sur une installation
 * de phase 3 EXISTANTE contenant déjà des dons : tous deviennent des « CONTRIBUTION », aucun montant n'est modifié, aucune
 * permission n'est accordée, la catégorie est immuable et le rôle restreint de l'application garde ses limites.
 */
const ROOT = path.resolve(__dirname, '../../..');
const MIGRATIONS = path.join(ROOT, 'packages/db/prisma/migrations');
const SCRIPT = path.join(ROOT, 'docker/postgres-init/01-app-role.sh');
const DB = 'robrun_phase3finance_test';
const ROLE = 'robrun_phase3fin_test_role';
const PASSWORD = 'pw-phase3fin-0123456789';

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
const finance = all.find((d) => d.endsWith('_phase3_finance'));
const before = all.filter((d) => finance !== undefined && d < finance);

let canRun = hasPsql && finance !== undefined;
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

const DONOR = '910000000000000001';
const WHO = '910000000000000002';
const insert = (id: string, amount: number, kind?: string) =>
  `INSERT INTO "Contribution"(id, "memberDiscordId", amount, "originalAmount", "contributedAt", status, version, "idempotencyKey", "recordedByDiscordId", "recordedByName", "recordedAt"${kind ? ', kind' : ''})
   VALUES ('${id}', '${DONOR}', ${amount}, ${amount}, now(), 'ACTIVE', 1, 'cle-${id}-0123456789abcdef', '${WHO}', 'capitaine', now()${kind ? `, '${kind}'` : ''})`;

describe.skipIf(!canRun)('migration « comptabilité » sur une installation de phase 3 existante', () => {
  it('les dons existants deviennent des « argent rapporté » ; montants, historique, permissions inchangés', () => {
    expect(sql('CREATE TABLE IF NOT EXISTS _prisma_migrations (id int)').ok).toBe(true);
    for (const m of before) expect(apply(m).ok, m).toBe(true);
    for (const q of [
      `INSERT INTO "User"(id, "discordId", username, "inGuild", "updatedAt") VALUES ('u1', '${DONOR}', 'donateur', true, now())`,
      `INSERT INTO "User"(id, "discordId", username, "inGuild", "updatedAt") VALUES ('u2', '${WHO}', 'capitaine', true, now())`,
      `INSERT INTO "DiscordRole"(id, name, position, "updatedAt") VALUES ('700000000000000001', 'Admin', 40, now())`,
      `INSERT INTO "RolePermission"(id, "roleId", permission) VALUES ('p1', '700000000000000001', 'admin.access')`,
      insert('c1', 1000),
      insert('c2', 2500),
    ]) {
      expect(sql(q).ok, q).toBe(true);
    }
    const snap = () =>
      sql(
        `SELECT md5(string_agg(id || amount::text || "originalAmount"::text || version || status || "contributedAt"::text, '|' ORDER BY id)) FROM "Contribution"`,
      ).out;
    const before1 = snap();
    const perms = sql(`SELECT count(*) FROM "RolePermission"`).out;

    const r = apply(finance!);
    expect(r.ok, r.out).toBe(true);

    expect(snap()).toBe(before1);
    expect(sql(`SELECT kind || ':' || count(*) FROM "Contribution" GROUP BY kind`).out).toBe('CONTRIBUTION:2');
    expect(sql(`SELECT sum(amount) FROM "Contribution" WHERE kind = 'CONTRIBUTION' AND status = 'ACTIVE'`).out).toBe('3500');
    expect(sql(`SELECT count(*) FROM "RolePermission"`).out).toBe(perms); // aucune permission accordée
    expect(
      sql(
        `SELECT count(*) FROM "RolePermission" WHERE roleId IN ('1571924444367028272','1571926147065847938')`.replace('roleId', '"roleId"'),
      ).out,
    ).toBe('0');
  }, 60_000);

  it('rejouer la migration échoue proprement sans rien détruire', () => {
    const c = sql(`SELECT count(*) FROM "Contribution"`).out;
    expect(apply(finance!).ok).toBe(false);
    expect(sql(`SELECT count(*) FROM "Contribution"`).out).toBe(c);
  });

  it('seules les deux catégories sont acceptées ; défaut = argent rapporté ; une dépense s’enregistre', () => {
    expect(sql(insert('e1', 400, 'EXPENSE')).ok).toBe(true);
    expect(sql(`SELECT kind FROM "Contribution" WHERE id = 'e1'`).out).toBe('EXPENSE');
    expect(sql(insert('x1', 10, 'DON')).ok).toBe(false);
    expect(sql(insert('x2', 10, 'expense')).ok).toBe(false);
    expect(sql(insert('d1', 10)).ok).toBe(true);
    expect(sql(`SELECT kind FROM "Contribution" WHERE id = 'd1'`).out).toBe('CONTRIBUTION');
  });

  it('la catégorie est immuable (même avec une révision valide) ; suppression toujours impossible', () => {
    expect(
      sql(`INSERT INTO "ContributionRevision"(id, "contributionId", kind, version, "previousAmount", "newAmount", "previousContributedAt", reason, "byDiscordId", "byName", at)
           VALUES ('rv1', 'e1', 'CORRECTED', 2, 400, 400, now(), 'tentative de changement de catégorie', '${WHO}', 'capitaine', now())`).ok,
    ).toBe(true);
    const r = sql(`UPDATE "Contribution" SET kind = 'CONTRIBUTION', version = 2 WHERE id = 'e1'`);
    expect(r.ok).toBe(false);
    expect(r.out).toContain('immuables');
    expect(sql(`SELECT kind FROM "Contribution" WHERE id = 'e1'`).out).toBe('EXPENSE');
    expect(sql(`DELETE FROM "Contribution" WHERE id = 'e1'`).ok).toBe(false);
  });

  it('le rôle restreint de l’application peut enregistrer une dépense et réviser, jamais supprimer ni changer la catégorie', () => {
    const env = { ...pgEnv, POSTGRES_USER: pgEnv.PGUSER, POSTGRES_DB: DB, APP_ROLE: ROLE, POSTGRES_APP_PASSWORD: PASSWORD };
    expect(spawnSync('sh', [SCRIPT], { env, encoding: 'utf8' }).status).toBe(0);
    const app = (q: string) => sql(q, { user: ROLE, password: PASSWORD });
    expect(app(insert('e2', 100, 'EXPENSE')).ok).toBe(true);
    expect(
      app(`INSERT INTO "ContributionRevision"(id, "contributionId", kind, version, "previousAmount", "newAmount", "previousContributedAt", reason, "byDiscordId", "byName", at)
           VALUES ('rv2', 'e2', 'CORRECTED', 2, 100, 150, now(), 'erreur de saisie', '${WHO}', 'capitaine', now())`).ok,
    ).toBe(true);
    expect(app(`UPDATE "Contribution" SET amount = 150, version = 2 WHERE id = 'e2'`).ok).toBe(true);
    expect(app(`DELETE FROM "Contribution" WHERE id = 'e2'`).ok).toBe(false);
    expect(app(`UPDATE "Contribution" SET kind = 'CONTRIBUTION', version = 3 WHERE id = 'e2'`).ok).toBe(false);
    expect(app(`ALTER TABLE "Contribution" DROP COLUMN kind`).ok).toBe(false);
    expect(app(`TRUNCATE "Contribution"`).ok).toBe(false);
  }, 60_000);
});
