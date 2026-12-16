import { execFileSync, execSync } from 'node:child_process';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { pgConnEnv } from '../src/backup';
import { createBackup, listBackups, restoreBackup, tableCounts, verifyBackup } from '../src/backup/ops';

/**
 * EXERCICE DE RESTAURATION RÉEL (phase 13.1) : base source jetable avec les vraies migrations et des données FICTIVES,
 * sauvegarde chiffrée, contrôle d'intégrité, altération détectée, restauration dans une base isolée, comparaison des
 * volumes et des déclencheurs d'immuabilité. Aucune base de production n'est touchée.
 */
const base = process.env.TEST_DATABASE_URL ?? '';
const admin = (db: string) => base.replace(/\/[^/]+$/, `/${db}`);
const SRC = 'robrun_backup_src_test';
const DST = 'robrun_restore_drill_test';
const KEY = 'cle-de-sauvegarde-fictive-pour-les-tests-0123456789';
const psql = (url: string, sql: string) =>
  execFileSync('psql', ['-X', '-At', '-v', 'ON_ERROR_STOP=1', '-c', sql], {
    env: { PATH: process.env.PATH ?? '', ...pgConnEnv(url) },
  }).toString();

let dir: string;

beforeAll(() => {
  if (!base.includes('test')) throw new Error('TEST_DATABASE_URL requis');
  for (const db of [SRC, DST]) {
    psql(admin('postgres'), `DROP DATABASE IF EXISTS ${db}`);
    psql(admin('postgres'), `CREATE DATABASE ${db}`);
  }
  execSync('npx prisma migrate deploy', {
    cwd: path.resolve(__dirname, '../../db'),
    env: { ...process.env, DATABASE_URL: admin(SRC) },
    stdio: 'pipe',
  });
  // Données fictives.
  psql(
    admin(SRC),
    `INSERT INTO "User" (id, "discordId", username, "roleIds", "updatedAt") VALUES ('u_fict_1','900000000000000001','Fictif Un','{}', now()), ('u_fict_2','900000000000000002','Fictif Deux','{}', now())`,
  );
  psql(admin(SRC), `UPDATE "SiteSettings" SET "botName" = 'Bot Fictif' WHERE id = 'site'`);
  dir = mkdtempSync(path.join(tmpdir(), 'robrun-drill-'));
}, 120_000);

afterAll(() => {
  if (dir) rmSync(dir, { recursive: true, force: true });
  for (const db of [SRC, DST]) psql(admin('postgres'), `DROP DATABASE IF EXISTS ${db}`);
});

describe('exercice de sauvegarde et de restauration', () => {
  it('refuse une sauvegarde sans clé de chiffrement', async () => {
    await expect(createBackup({ databaseUrl: admin(SRC), dir, kind: 'DRILL' })).rejects.toThrow(/chiffrement/);
  });

  it('sauvegarde chiffrée → vérification → altération détectée → restauration isolée identique', async () => {
    const m = await createBackup({ databaseUrl: admin(SRC), dir, kind: 'DRILL', passphrase: KEY, now: new Date('2026-12-16T10:00:00Z') });
    expect(m.encrypted).toBe(true);
    expect(m.fileName).toBe('robrun-DRILL-20261216-100000.dump.enc');
    expect(m.tableCounts.User).toBe(2);
    expect(m.migrationsCount).toBeGreaterThan(30);
    const file = path.join(dir, m.fileName);
    // Le fichier chiffré ne contient aucune donnée lisible.
    expect(readFileSync(file).includes(Buffer.from('Fictif Un'))).toBe(false);
    expect((await listBackups(dir)).map((b) => b.name)).toEqual([m.fileName]);

    const ok = await verifyBackup(file, KEY);
    expect(ok.problems).toEqual([]);
    expect(ok.tablesInArchive).toBeGreaterThan(20);
    // Mauvaise clé : refus propre, sans fuite de la clé.
    const bad = await verifyBackup(file, `${KEY}-autre`);
    expect(bad.ok).toBe(false);
    expect(bad.problems.join(' ')).not.toContain(KEY);

    // Restauration vers la base isolée.
    const r = await restoreBackup({ file, targetUrl: admin(DST), passphrase: KEY, protectedUrls: [base, admin(SRC)] });
    expect(r.mismatches).toEqual([]);
    expect(r.tableCounts.User).toBe(2);
    expect(psql(admin(DST), `SELECT "botName" FROM "SiteSettings" WHERE id='site'`).trim()).toBe('Bot Fictif');
    expect(r.appendOnlyTriggers).toBeGreaterThan(0);
    expect(await tableCounts(admin(DST))).toEqual(await tableCounts(admin(SRC)));
    // L'immuabilité de l'audit est restaurée avec les données.
    psql(admin(DST), `INSERT INTO "AuditLog" (id, "createdAt", category, action) VALUES ('a_fict', now(), 'SYSTEM', 'drill')`);
    expect(() => psql(admin(DST), `UPDATE "AuditLog" SET action = 'x' WHERE id = 'a_fict'`)).toThrow();

    // Altération d'un octet : empreinte différente.
    const bytes = readFileSync(file);
    bytes[bytes.length - 40] = (bytes[bytes.length - 40] ?? 0) ^ 0xff;
    writeFileSync(file, bytes);
    const tampered = await verifyBackup(file, KEY);
    expect(tampered.ok).toBe(false);
    expect(tampered.problems.join(' ')).toMatch(/Empreinte/);
  }, 120_000);

  it('refuse de restaurer vers une base de production, vers la source ou vers une base non vide', async () => {
    const m = await createBackup({ databaseUrl: admin(SRC), dir, kind: 'DRILL', passphrase: KEY, now: new Date('2026-12-16T10:05:00Z') });
    const file = path.join(dir, m.fileName);
    const prod = 'postgresql://app:secret@db.exemple.test:5432/railway';
    await expect(restoreBackup({ file, targetUrl: prod, passphrase: KEY, protectedUrls: [prod] })).rejects.toThrow(/refusée/);
    await expect(restoreBackup({ file, targetUrl: admin(SRC), passphrase: KEY, protectedUrls: [] })).rejects.toThrow(/vide|données/);
    await expect(restoreBackup({ file, targetUrl: admin(DST), passphrase: KEY, protectedUrls: [admin(DST)] })).rejects.toThrow(/refusée/);
    await expect(restoreBackup({ file, targetUrl: admin(DST), passphrase: KEY, protectedUrls: [] })).rejects.toThrow(/données/);
  }, 120_000);
});
