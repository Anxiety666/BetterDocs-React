import { beforeEach, describe, expect, it } from 'vitest';
import { writeAudit } from '../src';
import { resetDb, testPrisma } from '../../../test-support/db';

const prisma = testPrisma();
beforeEach(resetDb);

describe("journal d'audit en ajout seul (garanti par la base)", () => {
  it('une insertion reste possible', async () => {
    await writeAudit(prisma, { category: 'SYSTEM', action: 'test.insert' });
    expect(await prisma.auditLog.count()).toBe(1);
  });
  it('UPDATE refusé par la base, y compris en SQL brut', async () => {
    await writeAudit(prisma, { category: 'SYSTEM', action: 'test.insert' });
    await expect(prisma.auditLog.updateMany({ data: { action: 'falsifie' } })).rejects.toThrow(/ajout seul/);
    await expect(prisma.$executeRawUnsafe(`UPDATE "AuditLog" SET "action" = 'falsifie'`)).rejects.toThrow(/ajout seul/);
    expect((await prisma.auditLog.findFirstOrThrow()).action).toBe('test.insert');
  });
  it('DELETE refusé par la base, y compris en SQL brut', async () => {
    await writeAudit(prisma, { category: 'SYSTEM', action: 'test.insert' });
    await expect(prisma.auditLog.deleteMany({})).rejects.toThrow(/ajout seul/);
    await expect(prisma.$executeRawUnsafe(`DELETE FROM "AuditLog"`)).rejects.toThrow(/ajout seul/);
    expect(await prisma.auditLog.count()).toBe(1);
  });
});
