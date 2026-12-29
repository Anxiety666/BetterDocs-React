import { describe, expect, it } from 'vitest';
import { classifyMigrationSql, redact } from '../../../scripts/lib/maj-outils';

describe('rapport de diagnostic anonymisé', () => {
  it('masque identifiants de connexion, secrets, jetons, identifiants Discord, e-mails et dossiers personnels', () => {
    const t = [
      'DATABASE_URL=postgresql://robrun:motdepasse@localhost:5432/robrun',
      'connexion postgresql://robrun:motdepasse@localhost:5432/robrun échouée',
      `DISCORD_BOT_TOKEN: ${['MTIzNDU2', 'Nzg5MDEyMzQ1Njc4OQ'].join('')}.${'Gabcd' + 'E'}.${'abcdefghijklmnop' + 'qrstuvwxyz0123456'}`,
      'Authorization: Bearer abcdefghijklmnop1234',
      'membre 123456789012345678 écrit à jean.dupont@example.com',
      'C:\\Users\\Antonio\\robrun et /home/antonio/robrun',
      `clé ${'A'.repeat(48)}`,
      `commit ${'a'.repeat(40)}`,
    ].join('\n');
    const r = redact(t);
    for (const secret of [
      'motdepasse',
      'MTIzNDU2',
      '123456789012345678',
      'dupont',
      'Antonio',
      'antonio',
      'AAAAAAAA',
      'abcdefghijklmnop1234',
    ])
      expect(r).not.toContain(secret);
    expect(r).toContain('localhost:5432/robrun');
    expect(r).toContain('a'.repeat(40));
  });
});

describe('compatibilité du retour en arrière', () => {
  it('une migration additive ne bloque pas', () => {
    expect(classifyMigrationSql('CREATE TABLE "X" (id text); ALTER TABLE "Y" ADD COLUMN "z" text;')).toEqual({
      blocking: [],
      warnings: [],
    });
  });
  it('suppression, renommage, colonne obligatoire ou changement de type bloquent', () => {
    const v = classifyMigrationSql(
      'ALTER TABLE "A" DROP COLUMN "b"; DROP TABLE "C"; ALTER TABLE "D" RENAME COLUMN "x" TO "y"; ALTER TABLE "E" ALTER COLUMN "f" SET NOT NULL; ALTER TABLE "G" ALTER COLUMN "h" TYPE integer;',
    );
    expect(v.blocking).toHaveLength(5);
  });
  it('les commentaires SQL sont ignorés ; remplacer une fonction ou retirer des droits = avertissement', () => {
    expect(classifyMigrationSql('-- DROP TABLE "X" (ancienne version)\nSELECT 1;')).toEqual({ blocking: [], warnings: [] });
    const v = classifyMigrationSql('DROP FUNCTION f(text); REVOKE ALL ON TABLE t FROM robrun_app;');
    expect(v.blocking).toEqual([]);
    expect(v.warnings.length).toBe(2);
  });
});
