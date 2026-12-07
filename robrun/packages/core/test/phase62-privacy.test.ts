import { beforeEach, describe, expect, it } from 'vitest';
import { createPrisma } from '@robrun/db';
import {
  applyMemberState,
  attestApproval,
  changePrivacySettings,
  previewPurge,
  resolvePendingSettings,
  approveErasure,
  createPrivacyRequest,
  executeErasure,
  getPrivacySettings,
  isExcluded,
  runPrivacyPurges,
  simulateErasure,
} from '../src';
import { TEST_ATTEST_KEY as KEY, resetDb, testPrisma } from '../../../test-support/db';

const prisma = testPrisma();
beforeEach(resetDb);

const SUBJECT = '111111111111111111';
const A1 = '222222222222222222';
const A2 = '333333333333333333';
const actor = (discordId: string) => ({ discordId, username: `u${discordId.slice(0, 4)}`, ip: null });

async function seed() {
  await prisma.user.create({ data: { discordId: SUBJECT, username: 'Jeanne Dupont', inGuild: true } });
  await prisma.user.create({ data: { discordId: A1, username: 'admin-un', inGuild: true } });
  await prisma.user.create({ data: { discordId: A2, username: 'admin-deux', inGuild: true } });
  const c = await prisma.contribution.create({
    data: {
      memberDiscordId: SUBJECT,
      amount: 1500,
      originalAmount: 1500,
      contributedAt: new Date('2026-01-10T10:00:00Z'),
      comment: 'don de Jeanne Dupont',
      idempotencyKey: 'k1-idempotency-key-0001',
      recordedByDiscordId: A1,
      recordedByName: 'admin-un',
      recordedAt: new Date('2026-01-10T10:00:00Z'),
    },
  });
  return c;
}

/** Antidate une demande (le propriétaire de test neutralise brièvement le garde : en production les dates sont imposées par la base). */
async function backdate(id: string, daysAgo: number) {
  await prisma.$transaction([
    prisma.$executeRawUnsafe('ALTER TABLE "PrivacyRequest" DISABLE TRIGGER "PrivacyRequest_guard"'),
    prisma.$executeRawUnsafe(
      `UPDATE "PrivacyRequest" SET "receivedAt" = now() - make_interval(days => ${daysAgo}), "dueAt" = now() - make_interval(days => ${daysAgo}) + interval '30 days', "executeAfter" = now() - make_interval(days => ${daysAgo}) + interval '14 days' WHERE "id" = $1`,
      id,
    ),
    prisma.$executeRawUnsafe('ALTER TABLE "PrivacyRequest" ENABLE TRIGGER "PrivacyRequest_guard"'),
  ]);
}

/** Fait avancer le temps de la demande (le propriétaire de test ne peut pas contourner la machine à états autrement que par les dates). */
async function approved(withTwo = true, daysAgo = 0) {
  await seed();
  const created = await createPrivacyRequest(prisma, actor(SUBJECT), { type: 'ERASURE', message: 'efface' }, new Date());
  if (!created.ok) throw new Error('création');
  const id = created.request.id;
  if (daysAgo > 0) await backdate(id, daysAgo);
  await approveErasure(prisma, actor(A1), id, {}, new Date(), KEY);
  if (withTwo) await approveErasure(prisma, actor(A2), id, {}, new Date(), KEY);
  return id;
}

describe('effacement : garde-fous vérifiés EN BASE', () => {
  it('refuse sans demande approuvée / avec délai de rétractation / avec une seule validation', async () => {
    const id = await approved(false);
    await expect(executeErasure(prisma, actor(A1), id, { scrubMentions: false })).resolves.toMatchObject({ ok: false, code: 'not_ready' });
    const id2 = await approved(true).catch(() => null);
    expect(id2).toBeNull(); // deuxième demande identique refusée (une seule ouverte)
  });
  it('refuse pendant le délai de rétractation même avec deux validations', async () => {
    const id = await approved(true);
    expect((await prisma.privacyRequest.findUniqueOrThrow({ where: { id } })).status).toBe('APPROVED');
    await expect(executeErasure(prisma, actor(A1), id, { scrubMentions: false })).resolves.toMatchObject({ ok: false, code: 'not_ready' });
    expect(await prisma.user.count({ where: { discordId: SUBJECT } })).toBe(1);
  });
  it('un administrateur ne peut pas valider sa propre demande ni deux fois', async () => {
    await seed();
    const c = await createPrivacyRequest(prisma, actor(SUBJECT), { type: 'ERASURE' }, new Date());
    if (!c.ok) throw new Error('x');
    await expect(approveErasure(prisma, actor(SUBJECT), c.request.id, {}, new Date(), KEY)).resolves.toMatchObject({
      ok: false,
      code: 'forbidden',
    });
    await approveErasure(prisma, actor(A1), c.request.id, {}, new Date(), KEY);
    await expect(approveErasure(prisma, actor(A1), c.request.id, {}, new Date(), KEY)).resolves.toMatchObject({
      ok: false,
      code: 'duplicate',
    });
  });
  it('effacement complet : identité remplacée, montants et totaux intacts, exclusion posée', async () => {
    const id = await approved(true, 15);
    const before = await prisma.contribution.aggregate({ _sum: { amount: true } });
    const res = await executeErasure(prisma, actor(A1), id, { scrubMentions: true });
    expect(res.ok).toBe(true);
    const after = await prisma.contribution.findFirstOrThrow();
    expect(after.memberDiscordId).toMatch(/^anon_[0-9a-f]{32}$/);
    expect(after.comment ?? '').not.toMatch(/Jeanne/);
    expect(Number(after.amount)).toBe(1500);
    expect((await prisma.contribution.aggregate({ _sum: { amount: true } }))._sum.amount).toEqual(before._sum.amount);
    expect(await prisma.user.count({ where: { discordId: SUBJECT } })).toBe(0);
    expect(await isExcluded(prisma, SUBJECT)).toBe(true);
    expect((await prisma.privacyRequest.findUniqueOrThrow({ where: { id } })).status).toBe('COMPLETED');
    // Rejouer l'exécution est refusé (déjà terminée).
    await expect(executeErasure(prisma, actor(A1), id, { scrubMentions: false })).resolves.toMatchObject({ ok: false });
  });
  it('exception : une validation justifiée après 20 jours suffit ; sans justification, non', async () => {
    await seed();
    const c = await createPrivacyRequest(prisma, actor(SUBJECT), { type: 'ERASURE' }, new Date());
    if (!c.ok) throw new Error('x');
    const id = c.request.id;
    await backdate(id, 25);
    const late = await approveErasure(prisma, actor(A1), id, {}, new Date(), KEY);
    expect(late).toMatchObject({ ok: true, status: 'recorded' });
    const just = await approveErasure(prisma, actor(A2), id, { justification: 'Échéance légale proche' }, new Date(), KEY);
    expect(just.ok).toBe(true);
    expect((await prisma.privacyRequest.findUniqueOrThrow({ where: { id } })).status).toBe('APPROVED');
  });
  it('la simulation ne modifie rien', async () => {
    const id = await approved(true);
    const snap = await prisma.contribution.findMany();
    await simulateErasure(prisma, id);
    expect(await prisma.contribution.findMany()).toEqual(snap);
    expect(await prisma.user.count({ where: { discordId: SUBJECT } })).toBe(1);
  });
});

describe('immuabilité : montants, dates et statuts restent infalsifiables', () => {
  it('UPDATE du montant, de la date ou du statut refusé en SQL brut', async () => {
    const c = await seed();
    for (const set of [`"amount" = 1`, `"contributedAt" = now()`, `"status" = 'CANCELLED'`, `"version" = 9`]) {
      await expect(prisma.$executeRawUnsafe(`UPDATE "Contribution" SET ${set} WHERE "id" = '${c.id}'`)).rejects.toThrow();
    }
    expect(Number((await prisma.contribution.findUniqueOrThrow({ where: { id: c.id } })).amount)).toBe(1500);
  });
  it('les fonctions SECURITY DEFINER sont verrouillées (propriétaire dédié, PUBLIC révoqué, search_path figé)', async () => {
    const rows = await prisma.$queryRawUnsafe<{ proname: string; owner: string; cfg: string[] | null; pub: boolean }[]>(
      `SELECT p.proname, pg_get_userbyid(p.proowner) AS owner, p.proconfig AS cfg,
              has_function_privilege('public', p.oid, 'EXECUTE') AS pub
         FROM pg_proc p JOIN pg_namespace n ON n.oid = p.pronamespace
        WHERE n.nspname = 'public' AND p.proname IN ('robrun_privacy_anonymize','robrun_privacy_erase_member','robrun_privacy_purge')`,
    );
    expect(rows).toHaveLength(3);
    for (const r of rows) {
      expect(r.owner).toBe('robrun_privacy');
      expect(r.pub).toBe(false);
      expect(r.cfg?.join(',')).toMatch(/search_path=pg_catalog, pg_temp/);
    }
  });
});

describe('durcissement : dates et validations imposées par la base', () => {
  it('les dates d’une demande ne sont pas celles fournies par l’appelant (rétractation, échéance)', async () => {
    await seed();
    const past = new Date(Date.now() - 40 * 86_400_000);
    const c = await createPrivacyRequest(prisma, actor(SUBJECT), { type: 'ERASURE' }, past);
    if (!c.ok) throw new Error('x');
    const row = await prisma.privacyRequest.findUniqueOrThrow({ where: { id: c.request.id } });
    expect(Date.now() - row.receivedAt.getTime()).toBeLessThan(60_000);
    expect(row.executeAfter!.getTime()).toBeGreaterThan(Date.now() + 13 * 86_400_000);
  });
  it('un validateur inconnu du serveur est refusé en base', async () => {
    await seed();
    const c = await createPrivacyRequest(prisma, actor(SUBJECT), { type: 'ERASURE' }, new Date());
    if (!c.ok) throw new Error('x');
    await expect(
      prisma.$executeRawUnsafe(
        `INSERT INTO "PrivacyRequestApproval" ("id","requestId","approverDiscordId","at") VALUES ('f1','${c.request.id}','999999999999999999', now())`,
      ),
    ).rejects.toThrow();
  });
  it('passer APPROUVÉ sans deux validations est refusé en base', async () => {
    await seed();
    const c = await createPrivacyRequest(prisma, actor(SUBJECT), { type: 'ERASURE' }, new Date());
    if (!c.ok) throw new Error('x');
    await approveErasure(prisma, actor(A1), c.request.id, {}, new Date(), KEY);
    await expect(
      prisma.$executeRawUnsafe(`UPDATE "PrivacyRequest" SET "status" = 'APPROVED' WHERE "id" = '${c.request.id}'`),
    ).rejects.toThrow();
  });
  it('forger une « confirmation » (proposition vide ou différente) est refusé en base', async () => {
    await seed();
    await expect(
      prisma.$executeRawUnsafe(
        `UPDATE "PrivacySettings" SET "purgeAuditEnabled" = true, "updatedBy" = '${A2}', "pendingBy" = '${A1}', "pendingChange" = NULL`,
      ),
    ).rejects.toThrow();
    await prisma.$executeRawUnsafe(`UPDATE "PrivacySettings" SET "pendingChange" = '{}'::jsonb, "pendingBy" = '${A1}'`);
    await expect(
      prisma.$executeRawUnsafe(`UPDATE "PrivacySettings" SET "purgeAuditEnabled" = true, "updatedBy" = '${A2}', "pendingChange" = NULL`),
    ).rejects.toThrow(/proposition/);
    await expect(prisma.$executeRawUnsafe(`UPDATE "PrivacySettings" SET "coolingOffDays" = 0`)).rejects.toThrow();
  });
});

describe('phase 6.3 : attestation, purge d’audit par catégories, simulation', () => {
  it('rôle bot (s’il existe) : purge seule, aucun effacement ni écriture RGPD ni accès à la clé', async () => {
    const r = await prisma.$queryRaw<{ n: bigint }[]>`SELECT count(*) AS n FROM pg_roles WHERE rolname = 'robrun_bot'`;
    if (Number(r[0]?.n) === 0) return; // rôle facultatif absent de ce serveur de test
    const q = async (sql: string) => (await prisma.$queryRawUnsafe<{ v: boolean }[]>(sql))[0]?.v;
    const fn = (f: string) => `SELECT has_function_privilege('robrun_bot', '${f}', 'EXECUTE') AS v`;
    const tb = (t: string, p: string) => `SELECT has_table_privilege('robrun_bot', 'public."${t}"', '${p}') AS v`;
    expect(await q(fn('robrun_privacy_purge(text)'))).toBe(true);
    for (const f of ['robrun_privacy_erase_member(text,boolean)', 'robrun_privacy_hmac(text)', 'robrun_privacy_set_key(text)'])
      expect(await q(fn(f)), f).toBe(false);
    expect(await q(tb('PrivacyKey', 'SELECT'))).toBe(false);
    for (const t of ['PrivacyRequest', 'PrivacyRequestApproval', 'PrivacyLog', 'PrivacySettings', 'PrivacyExclusion'])
      expect(await q(tb(t, 'INSERT,UPDATE,DELETE')), t).toBe(false);
    expect(await q(tb('PrivacyExclusion', 'SELECT'))).toBe(true);
  });
  it('fonctions de clé et de signature fermées à PUBLIC ; PrivacyKey illisible', async () => {
    const rows = await prisma.$queryRaw<{ fn: string; pub: boolean }[]>`
      SELECT p.oid::regprocedure::text AS fn, has_function_privilege('public', p.oid, 'EXECUTE') AS pub
      FROM pg_proc p WHERE p.proname IN ('robrun_privacy_hmac','robrun_privacy_set_key','robrun_privacy_purge','robrun_privacy_erase_member','robrun_privacy_purge_preview','robrun_privacy_key_status')`;
    expect(rows.length).toBeGreaterThanOrEqual(6);
    for (const r of rows) expect(r.pub, r.fn).toBe(false);
    const t = await prisma.$queryRaw<{ pub: boolean }[]>`SELECT has_table_privilege('public', '"PrivacyKey"', 'SELECT') AS pub`;
    expect(t[0]?.pub).toBe(false);
  });
  it('une validation forgée (sans attestation ou signée avec une autre clé) est refusée en base', async () => {
    await seed();
    const c = await createPrivacyRequest(prisma, actor(SUBJECT), { type: 'ERASURE' }, new Date());
    if (!c.ok) throw new Error('x');
    const ins = (sig: string | null) =>
      prisma.$executeRawUnsafe(
        `INSERT INTO "PrivacyRequestApproval" ("id","requestId","approverDiscordId","at","attestation") VALUES ('f${Math.random()}','${c.request.id}','${A1}', now(), ${sig ? `'${sig}'` : 'NULL'})`,
      );
    await expect(ins(null)).rejects.toThrow(/Attestation/);
    await expect(ins(attestApproval('une-autre-cle-0123456789-0123456789', c.request.id, A1, null))).rejects.toThrow(/Attestation/);
    await ins(attestApproval(KEY, c.request.id, A1, null)); // la bonne signature passe
    expect(await prisma.privacyRequestApproval.count()).toBe(1);
  });
  it('sans clé provisionnée côté site, la validation est refusée', async () => {
    await seed();
    const c = await createPrivacyRequest(prisma, actor(SUBJECT), { type: 'ERASURE' }, new Date());
    if (!c.ok) throw new Error('x');
    await expect(approveErasure(prisma, actor(A1), c.request.id, {}, new Date(), null)).resolves.toMatchObject({ ok: false });
  });
  it('la purge d’audit ne touche ni les permissions, ni les finances, ni le RGPD ; la simulation le sait sans rien supprimer', async () => {
    const rows: [string, string, string][] = [
      ['PERMISSIONS', 'permission.granted', 'a'],
      ['SYSTEM', 'contribution.created', 'b'],
      ['SYSTEM', 'treasury.entry_created', 'c'],
      ['SYSTEM', 'privacy.settings_changed', 'd'],
      ['SYSTEM', 'announcement.created', 'e'],
      ['SYNC', 'reconcile.changes', 'f'],
    ];
    for (const [cat, act, id] of rows)
      await prisma.$executeRawUnsafe(
        `INSERT INTO "AuditLog" ("id","category","action","createdAt") VALUES ('${id}','${cat}','${act}', now() - interval '900 days')`,
      );
    const p = await previewPurge(prisma, 'audit');
    expect(p.count).toBe(2); // annonces + synchro seulement
    expect(await prisma.auditLog.count()).toBe(6);
    // Activation légitime (proposition + confirmation signée d'un autre administrateur) puis purge exécutée par la fonction.
    await seed();
    await changePrivacySettings(prisma, actor(A1), { purgeAuditEnabled: true }, new Date());
    const refused = await resolvePendingSettings(prisma, actor(A2), 'confirm', new Date(), { attestKey: KEY });
    expect(refused).toMatchObject({ ok: false, code: 'ack_required' });
    await resolvePendingSettings(prisma, actor(A2), 'confirm', new Date(), { attestKey: KEY, acknowledged: { audit: 2 } });
    const out = await prisma.$queryRawUnsafe<{ r: { count: number } }[]>(`SELECT public.robrun_privacy_purge('audit') AS r`);
    expect(out[0]!.r.count).toBe(2);
    expect(
      (await prisma.auditLog.findMany({ select: { id: true }, orderBy: { id: 'asc' } })).map((x) => x.id).filter((i) => 'abcd'.includes(i)),
    ).toEqual(['a', 'b', 'c', 'd']);
  });
  it('l’effacement pseudonymise aussi RolePermission.grantedById', async () => {
    const id = await approved(true, 15);
    await prisma.discordRole.create({ data: { id: '700000000000000009', name: 'R', position: 1 } });
    await prisma.rolePermission.create({ data: { roleId: '700000000000000009', permission: 'members.view', grantedById: SUBJECT } });
    await executeErasure(prisma, actor(A1), id, { scrubMentions: false });
    expect((await prisma.rolePermission.findFirstOrThrow()).grantedById).toMatch(/^anon_/);
  });
});

describe('purges et réglages', () => {
  it('toutes les purges sont désactivées par défaut : aucune donnée touchée', async () => {
    const s = await getPrivacySettings(prisma);
    expect([s.purgeIpEnabled, s.purgeAuthEnabled, s.purgeAuditEnabled, s.purgeAnnouncementsEnabled, s.anonymizeFormerEnabled]).toEqual([
      false,
      false,
      false,
      false,
      false,
    ]);
    await prisma.$executeRawUnsafe(
      `INSERT INTO "AuditLog" ("id","category","action","ip","createdAt") VALUES ('old1','AUTH','auth.login','1.2.3.4', now() - interval '900 days')`,
    );
    const out = await runPrivacyPurges(prisma);
    expect(out.every((o) => o.skipped === 'disabled')).toBe(true);
    expect(await prisma.auditLog.count()).toBe(1);
  });
  it('activer une purge directement par SQL sans second administrateur est refusé', async () => {
    await expect(prisma.$executeRawUnsafe(`UPDATE "PrivacySettings" SET "purgeIpEnabled" = true`)).rejects.toThrow();
    await expect(prisma.$executeRawUnsafe(`UPDATE "PrivacySettings" SET "ipRetentionDays" = 30`)).rejects.toThrow();
  });
});

describe('synchronisation : jamais de recréation des données effacées', () => {
  it('un membre exclu n’est pas recréé par la synchronisation, même s’il est toujours sur le serveur', async () => {
    const id = await approved(true, 15);
    expect((await executeErasure(prisma, actor(A1), id, { scrubMentions: false })).ok).toBe(true);
    const back = await applyMemberState(prisma, { discordId: SUBJECT, username: 'Jeanne Dupont', roleIds: [] }, { guildId: 'g' });
    expect(back).toBeNull();
    expect(await prisma.user.count({ where: { discordId: SUBJECT } })).toBe(0);
  });
});

const APP_URL = process.env.TEST_APP_DATABASE_URL;
describe.skipIf(!APP_URL)('rôle applicatif restreint : aucun contournement possible', () => {
  it('ne peut ni modifier les historiques, ni appeler l’anonymisation, ni effacer sans demande approuvée', async () => {
    const app = createPrisma(APP_URL!);
    try {
      const c = await seed();
      await expect(app.$executeRawUnsafe(`UPDATE "Contribution" SET "memberDiscordId" = 'anon_${'a'.repeat(32)}'`)).rejects.toThrow();
      await expect(app.$queryRawUnsafe(`SELECT public.robrun_privacy_anonymize('${SUBJECT}', false)`)).rejects.toThrow(/permission/i);
      await expect(app.$queryRawUnsafe(`SELECT public.robrun_privacy_erase_member('inconnu', false)`)).rejects.toThrow();
      await prisma.privacyLog.create({ data: { kind: 'test.row' } });
      await expect(app.$queryRawUnsafe(`SELECT public.robrun_privacy_purge('audit')`)).rejects.toThrow(/permission/i);
      await expect(app.$queryRawUnsafe(`SELECT "secret" FROM "PrivacyKey"`)).rejects.toThrow(/permission/i);
      await expect(app.$queryRawUnsafe(`SELECT public.robrun_privacy_hmac('x')`)).rejects.toThrow(/permission/i);
      await expect(app.$queryRawUnsafe(`SELECT public.robrun_privacy_set_key('${'x'.repeat(40)}')`)).rejects.toThrow(/permission/i);
      await expect(app.$executeRawUnsafe(`DELETE FROM "PrivacyLog"`)).rejects.toThrow();
      await expect(app.$executeRawUnsafe(`UPDATE "PrivacyLog" SET "kind" = 'falsifie'`)).rejects.toThrow();
      expect(await prisma.contribution.count({ where: { id: c.id, memberDiscordId: SUBJECT } })).toBe(1);
      expect(await prisma.user.count({ where: { discordId: SUBJECT } })).toBe(1);
    } finally {
      await app.$disconnect();
    }
  });
});
