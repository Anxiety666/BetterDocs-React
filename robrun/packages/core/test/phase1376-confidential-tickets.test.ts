import { beforeEach, describe, expect, it } from 'vitest';
import { confidentialTicketChannelIds } from '../src';
import { resetDb, testPrisma } from '../../../test-support/db';

/** PHASE 13.7.6 — les salons de tickets confidentiels ne doivent apparaître ni dans les statistiques par salon ni dans l'historique. */
const prisma = testPrisma();

beforeEach(async () => {
  await resetDb();
});

describe('salons de tickets confidentiels', () => {
  it('liste seulement les salons des catégories confidentielles', async () => {
    const secret = await prisma.ticketCategory.create({ data: { key: 'secret', label: 'Secret', confidential: true } });
    const open = await prisma.ticketCategory.create({ data: { key: 'aide', label: 'Aide', confidential: false } });
    await prisma.ticket.create({
      data: { categoryId: secret.id, openerDiscordId: '810000000000000001', subject: 'a', channelId: '830000000000000901' },
    });
    await prisma.ticket.create({
      data: { categoryId: open.id, openerDiscordId: '810000000000000002', subject: 'b', channelId: '830000000000000902' },
    });
    await prisma.ticket.create({ data: { categoryId: secret.id, openerDiscordId: '810000000000000003', subject: 'c' } });
    const ids = await confidentialTicketChannelIds(prisma);
    expect([...ids]).toEqual(['830000000000000901']);
  });
});
