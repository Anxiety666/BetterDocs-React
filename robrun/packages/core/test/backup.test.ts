import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import {
  backupFileName,
  cleanBackupError,
  decryptFile,
  encryptFile,
  parseBackupFileName,
  restoreTargetRefusal,
  selectRetention,
  type RetentionItem,
} from '../src/backup';

describe('sauvegardes : fonctions pures', () => {
  it('noms de fichier : aller-retour, rien d’autre accepté', () => {
    const at = new Date('2026-12-16T09:05:03Z');
    const n = backupFileName('PRE_MIGRATION', at, true);
    expect(n).toBe('robrun-PRE_MIGRATION-20261216-090503.dump.enc');
    expect(parseBackupFileName(n)).toEqual({ kind: 'PRE_MIGRATION', at, encrypted: true });
    expect(parseBackupFileName('../../etc/passwd')).toBeNull();
  });

  it('chiffrement : aller-retour, mauvaise clé et clé courte refusées', async () => {
    const d = mkdtempSync(join(tmpdir(), 'bk-'));
    try {
      const src = join(d, 'a');
      writeFileSync(src, 'données fictives '.repeat(1000));
      const K = 'x'.repeat(40);
      await encryptFile(src, join(d, 'b'), K);
      expect(readFileSync(join(d, 'b')).includes(Buffer.from('fictives'))).toBe(false);
      await decryptFile(join(d, 'b'), join(d, 'c'), K);
      expect(readFileSync(join(d, 'c'), 'utf8')).toBe(readFileSync(src, 'utf8'));
      await expect(decryptFile(join(d, 'b'), join(d, 'e'), 'y'.repeat(40))).rejects.toThrow(/clé|altéré/);
      await expect(encryptFile(src, join(d, 'f'), 'court')).rejects.toThrow(/32/);
    } finally {
      rmSync(d, { recursive: true, force: true });
    }
  });

  it('rétention : jour/semaine/mois, dernière sauvegarde et pré-migration récente toujours conservées', () => {
    const items: RetentionItem[] = [];
    for (let i = 0; i < 90; i++) items.push({ name: `d${i}`, kind: 'SCHEDULED', at: new Date(Date.UTC(2026, 11, 16) - i * 86_400_000) });
    items.push({ name: 'pre', kind: 'PRE_MIGRATION', at: new Date(Date.UTC(2026, 11, 1, 5)) });
    const { keep, remove } = selectRetention(items, undefined, new Date('2026-12-16T12:00:00Z'));
    expect(keep).toContain('d0');
    expect(keep).toContain('pre');
    expect(keep.length).toBeLessThan(25);
    expect(remove.length + keep.length).toBe(items.length);
    expect(selectRetention([{ name: 'seule', kind: 'MANUAL', at: new Date(0) }]).remove).toEqual([]);
  });

  it('restauration : jamais vers une base configurée ni vers un nom sans « test/restore/drill/isole »', () => {
    const prod = 'postgresql://u:p@host.exemple:5432/railway';
    expect(restoreTargetRefusal(prod, [prod])).toMatch(/refusée/);
    expect(restoreTargetRefusal('postgresql://u:p@host.exemple:5432/robrun_prod', [])).toMatch(/nom/);
    expect(restoreTargetRefusal('postgresql://u:p@host.exemple:5432/robrun_restore', [prod])).toBeNull();
    const t = 'postgresql://u:p@host.exemple:5432/railway_test';
    expect(restoreTargetRefusal(t, [t])).toMatch(/refusée/);
    expect(restoreTargetRefusal('pas une url', [])).toMatch(/invalide/);
  });

  it('les erreurs ne contiennent ni mot de passe d’URL ni clé', () => {
    const m = cleanBackupError('échec postgresql://robrun:SuperSecret@h:5432/db avec CLEFSECRETE-1234', ['CLEFSECRETE-1234']);
    expect(m).not.toContain('SuperSecret');
    expect(m).not.toContain('CLEFSECRETE');
  });
});
