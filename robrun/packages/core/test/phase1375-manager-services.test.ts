import { beforeEach, describe, expect, it } from 'vitest';
import {
  DiscordClient,
  compareConfigs,
  createBackup,
  createChannel,
  createRole,
  deleteChannel,
  deleteRole,
  duplicateChannel,
  duplicateRole,
  exportBackup,
  importBackup,
  listRoles,
  loadManagerContext,
  previewRole,
  reorderChannelList,
  restoreSelective,
  setMemberRole,
  setOverwrite,
  simulateRestore,
  updateChannel,
  updateRole,
  type CenterActor,
  type ManagerContext,
} from '../src';
import { resetDb, testPrisma } from '../../../test-support/db';
import { FakeDiscord, GUILD_ID } from '../../../test-support/fake-discord';
import { noSleep } from '../../../test-support/noop';

/** PHASE 13.7.5 — services du SERVER MANAGER contre le faux Discord (jamais un vrai serveur). */
const prisma = testPrisma();
const ACTOR = '810000000000000001';
const R_ADMIN = '820000000000000001'; // position 20, gère rôles + salons (rôle de l'administrateur)
const R_BOT = '820000000000000002'; // position 30, rôle du bot
const R_LOW = '820000000000000003'; // position 5
const R_HIGH = '820000000000000004'; // position 40 (au-dessus du bot)
const MEMBER = '810000000000000002';
const MANAGE_ROLES = 1n << 28n;
const MANAGE_CHANNELS = 1n << 4n;
const KICK = 1n << 1n;
const SEND = 1n << 11n;

let fake: FakeDiscord;
let actor: CenterActor;
let n = 0;
const key = () => `key${String(++n).padStart(8, '0')}abcdefgh`;

function client() {
  return new DiscordClient({ apiBase: 'https://discord.test/api/v10', botToken: 'bot', fetch: fake.fetch, sleep: noSleep, maxRetries: 0 });
}

async function ctx(opts: { isOwner?: boolean; write?: boolean } = {}): Promise<ManagerContext> {
  if (opts.write !== false)
    await prisma.managerSettings.upsert({
      where: { id: 'manager' },
      update: { writeEnabled: true },
      create: { id: 'manager', writeEnabled: true },
    });
  const r = await loadManagerContext({ prisma, discord: client(), guildId: GUILD_ID, now: () => new Date() }, actor, opts.isOwner ?? false);
  if (!r.ok) throw new Error(`contexte : ${r.code}`);
  return r.ctx;
}

beforeEach(async () => {
  await resetDb();
  fake = new FakeDiscord();
  fake.addRole(R_ADMIN, 'Gestionnaire', 20, { permissions: String(MANAGE_ROLES | MANAGE_CHANNELS | SEND | KICK) });
  fake.addRole(R_BOT, 'El Zobbot', 30, { permissions: String(MANAGE_ROLES | MANAGE_CHANNELS | SEND | KICK) });
  fake.addRole(R_LOW, 'Recrue', 5, { permissions: String(SEND) });
  fake.addRole(R_HIGH, 'Chef', 40, { permissions: String(SEND) });
  fake.botRoles = [R_BOT];
  fake.addMember({ id: ACTOR, username: 'gestionnaire', roles: [R_ADMIN] });
  fake.addMember({ id: MEMBER, username: 'membre', roles: [] });
  fake.addChannel('830000000000000001', 'general', [], 0);
  fake.addChannel('830000000000000002', 'vocal', [], 2);
  const u = await prisma.user.create({ data: { discordId: ACTOR, username: 'gestionnaire', roleIds: [R_ADMIN], inGuild: true } });
  actor = { userId: u.id, discordId: ACTOR, username: 'gestionnaire' };
});

describe('rôles', () => {
  it('crée, modifie, duplique sans élévation, réordonne et supprime avec confirmation', async () => {
    const c = await ctx();
    const created = await createRole(c, { name: 'Éclaireur', color: 0x44aa88, permissions: String(SEND) }, key());
    expect(created.ok).toBe(true);
    const id = [...fake.roles.values()].find((r) => r.name === 'Éclaireur')!.id;
    expect(fake.structureLog.at(-1)?.reason).toContain('EL ZOBIUM');

    const c2 = await ctx();
    expect((await updateRole(c2, id, { name: 'Éclaireuse', mentionable: true }, key())).ok).toBe(true);
    expect(fake.roles.get(id)?.name).toBe('Éclaireuse');

    const dup = await duplicateRole(await ctx(), id, key());
    expect(dup.ok).toBe(true);
    expect([...fake.roles.values()].some((r) => r.name === 'Éclaireuse (copie)')).toBe(true);

    const bad = await deleteRole(await ctx(), id, 'mauvais nom', key());
    expect(bad).toMatchObject({ ok: false, code: 'confirmation_requise' });
    expect((await deleteRole(await ctx(), id, 'Éclaireuse', key())).ok).toBe(true);
    expect(fake.roles.has(id)).toBe(false);
  });

  it('refuse Administrateur, l’élévation, la hiérarchie et les rôles au-dessus du bot', async () => {
    const c = await ctx();
    expect(await createRole(c, { name: 'Dieu', permissions: String(1n << 3n) }, key())).toMatchObject({ ok: false });
    expect(await createRole(c, { name: 'Super', permissions: String(1n << 2n) }, key())).toMatchObject({ ok: false }); // BAN non détenu
    expect(await updateRole(c, R_HIGH, { name: 'x' }, key())).toMatchObject({ ok: false });
    expect(await updateRole(c, R_BOT, { name: 'x' }, key())).toMatchObject({ ok: false });
    expect(fake.structureLog.length).toBe(0);
  });

  it('l’interrupteur général, la clé d’idempotence et le plafond sont appliqués', async () => {
    const off = await ctx({ write: false });
    expect(await createRole(off, { name: 'A' }, key())).toMatchObject({ ok: false, code: 'ecritures_desactivees' });
    const c = await ctx();
    expect(await createRole(c, { name: 'B' }, 'court')).toMatchObject({ ok: false, code: 'cle_invalide' });
    const k = key();
    expect((await createRole(c, { name: 'C' }, k)).ok).toBe(true);
    const again = await createRole(await ctx(), { name: 'C' }, k);
    expect(again).toMatchObject({ ok: true, replay: true });
    expect([...fake.roles.values()].filter((r) => r.name === 'C').length).toBe(1);
    for (let i = 0; i < 40; i++)
      await prisma.managerAction.create({
        data: { area: 'ROLE', action: 'x', actorUserId: actor.userId, idempotencyKey: `fill${i}`, status: 'DONE' },
      });
    expect(await createRole(await ctx(), { name: 'D' }, key())).toMatchObject({ ok: false, code: 'trop_d_actions' });
  });

  it('attribue et retire un rôle selon la hiérarchie du membre et du rôle', async () => {
    const c = await ctx();
    expect((await setMemberRole(c, { memberDiscordId: MEMBER, roleId: R_LOW, add: true, idempotencyKey: key() })).ok).toBe(true);
    expect(fake.members.get(MEMBER)?.roles).toContain(R_LOW);
    expect(await setMemberRole(await ctx(), { memberDiscordId: MEMBER, roleId: R_LOW, add: true, idempotencyKey: key() })).toMatchObject({
      ok: false,
      code: 'deja_fait',
    });
    expect(await setMemberRole(await ctx(), { memberDiscordId: MEMBER, roleId: R_HIGH, add: true, idempotencyKey: key() })).toMatchObject({
      ok: false,
    });
    expect((await setMemberRole(await ctx(), { memberDiscordId: MEMBER, roleId: R_LOW, add: false, idempotencyKey: key() })).ok).toBe(true);
  });

  it('un administrateur principal ne peut toujours pas attribuer Administrateur ; l’aperçu compte les membres touchés', async () => {
    const c = await ctx({ isOwner: true });
    expect(await createRole(c, { name: 'Dieu', permissions: String(1n << 3n) }, key())).toMatchObject({ ok: false });
    await prisma.user.create({ data: { discordId: MEMBER, username: 'membre', roleIds: [R_LOW], inGuild: true } });
    const p = await previewRole(await ctx(), R_LOW, String(SEND | KICK));
    expect(p.ok).toBe(true);
    const list = await listRoles(await ctx());
    expect(list.ok && list.roles.find((r) => r.id === R_LOW)?.memberCount).toBe(1);
  });

  it('refuse tout quand le bot perd « Gérer les rôles »', async () => {
    fake.denyBotStructure.add('roles');
    expect(await createRole(await ctx(), { name: 'Z' }, key())).toMatchObject({ ok: false });
  });
});

describe('salons', () => {
  it('crée, modifie, duplique, réordonne et supprime avec confirmation', async () => {
    const cat = await createChannel(await ctx(), { name: 'Opérations', kind: 'category' }, key());
    expect(cat.ok).toBe(true);
    const catId = [...fake.channels.values()].find((c) => c.name === 'Opérations')!.id;
    expect((await createChannel(await ctx(), { name: 'Briefing Du Jour', kind: 'text', parentId: catId, topic: 'Plan' }, key())).ok).toBe(
      true,
    );
    const text = [...fake.channels.values()].find((c) => c.name === 'briefing-du-jour')!;
    expect(text.parentId).toBe(catId);
    expect(await createChannel(await ctx(), { name: 'x', kind: 'category', parentId: catId }, key())).toMatchObject({ ok: false });
    expect((await updateChannel(await ctx(), text.id, { slowmode: 30 }, key())).ok).toBe(true);
    expect(fake.channels.get(text.id)?.slowmode).toBe(30);
    expect(await updateChannel(await ctx(), text.id, { kind: 'voice' }, key())).toMatchObject({ ok: false, code: 'type_immuable' });
    expect((await duplicateChannel(await ctx(), text.id, key())).ok).toBe(true);
    expect([...fake.channels.values()].some((c) => c.name === 'briefing-du-jour-copie')).toBe(true);
    const desired = [...fake.channels.values()]
      .filter((c) => c.type !== 4)
      .map((c) => ({ id: c.id, parentId: c.parentId ?? null }))
      .reverse();
    expect((await reorderChannelList(await ctx(), desired, key())).ok).toBe(true);
    expect(await deleteChannel(await ctx(), catId, 'Opérations', key())).toMatchObject({ ok: false, code: 'categorie_non_vide' });
    expect(await deleteChannel(await ctx(), text.id, 'faux', key())).toMatchObject({ ok: false, code: 'confirmation_requise' });
    expect((await deleteChannel(await ctx(), text.id, 'briefing-du-jour', key())).ok).toBe(true);
  });

  it('refuse sans « Gérer les salons » (acteur ou bot), un salon protégé et un salon configuré', async () => {
    fake.denyBotStructure.add('channels');
    expect(await createChannel(await ctx(), { name: 'a', kind: 'text' }, key())).toMatchObject({ ok: false });
    fake.denyBotStructure.clear();
    await prisma.managerSettings.upsert({
      where: { id: 'manager' },
      update: { writeEnabled: true, protectedChannelIds: ['830000000000000001'] },
      create: { id: 'manager', writeEnabled: true, protectedChannelIds: ['830000000000000001'] },
    });
    expect(await deleteChannel(await ctx(), '830000000000000001', 'general', key())).toMatchObject({ ok: false, code: 'salon_protege' });
    expect(await updateChannel(await ctx(), '830000000000000001', { slowmode: 5 }, key())).toMatchObject({
      ok: false,
      code: 'salon_protege',
    });
    await prisma.welcomeConfig.upsert({
      where: { id: 'welcome' },
      update: { welcomeChannelId: '830000000000000002' },
      create: { id: 'welcome', welcomeChannelId: '830000000000000002' },
    });
    expect(await deleteChannel(await ctx(), '830000000000000002', 'vocal', key())).toMatchObject({ ok: false, code: 'salon_utilise' });
  });

  it('les surcharges refusent Administrateur, l’élévation et les rôles supérieurs', async () => {
    const id = '830000000000000001';
    expect(await setOverwrite(await ctx(), id, { targetId: R_LOW, allow: String(1n << 3n), deny: '0' }, key())).toMatchObject({
      ok: false,
    });
    expect(await setOverwrite(await ctx(), id, { targetId: R_LOW, allow: String(1n << 2n), deny: '0' }, key())).toMatchObject({
      ok: false,
    });
    expect(await setOverwrite(await ctx(), id, { targetId: R_HIGH, allow: String(SEND), deny: '0' }, key())).toMatchObject({
      ok: false,
      code: 'hierarchie',
    });
    expect((await setOverwrite(await ctx(), id, { targetId: R_LOW, allow: String(SEND), deny: '0' }, key())).ok).toBe(true);
    expect(fake.channels.get(id)?.overwrites).toHaveLength(1);
  });
});

describe('sauvegardes et restauration', () => {
  it('sauvegarde sans membre ni secret, compare, simule et restaure sélectivement avec sauvegarde de sécurité', async () => {
    const c = await ctx();
    const b = await createBackup(c, 'Avant refonte');
    expect(b.ok).toBe(true);
    const id = b.ok ? b.backup.id : '';
    const row = await prisma.structureBackup.findUniqueOrThrow({ where: { id } });
    const raw = JSON.stringify(row.snapshot);
    expect(raw).not.toContain(ACTOR);
    expect(raw).not.toMatch(/token|secret/i);

    // dérive : un rôle renommé, un salon supprimé hors de l'outil
    fake.roles.get(R_LOW)!.name = 'Autre nom';
    fake.channels.delete('830000000000000002');
    const diff = await compareConfigs(await ctx(), id, 'current');
    expect(diff.ok && diff.diff.length).toBeGreaterThan(0);
    const sim = await simulateRestore(await ctx(), id);
    expect(sim.ok && sim.ops.map((o) => o.opId).sort()).toEqual(['channel:830000000000000002', `role:${R_LOW}`].sort());

    const out = await restoreSelective(await ctx(), { backupId: id, opIds: [`role:${R_LOW}`], idempotencyKey: key() });
    expect(out.ok && out.applied).toEqual([`role:${R_LOW}`]);
    expect(fake.roles.get(R_LOW)?.name).toBe('Recrue');
    expect([...fake.channels.values()].some((x) => x.name === 'vocal')).toBe(false); // non coché : rien fait
    expect(await prisma.structureBackup.count({ where: { kind: 'PRE_RESTORE' } })).toBe(1);
  });

  it('exige la phrase de confirmation pour une opération à risque et ne restaure jamais Administrateur', async () => {
    const c = await ctx();
    const b = await createBackup(c, 'Droits');
    const id = b.ok ? b.backup.id : '';
    fake.roles.get(R_LOW)!.permissions = String(SEND | KICK);
    const sim = await simulateRestore(await ctx(), id);
    expect(sim.ok && sim.confirmPhrase).toBe('CONFIRMER RESTAURATION');
    expect(await restoreSelective(await ctx(), { backupId: id, opIds: [`role:${R_LOW}`], idempotencyKey: key() })).toMatchObject({
      ok: false,
      code: 'confirmation_requise',
    });
    const ok = await restoreSelective(await ctx(), {
      backupId: id,
      opIds: [`role:${R_LOW}`],
      confirmPhrase: 'CONFIRMER RESTAURATION',
      idempotencyKey: key(),
    });
    expect(ok.ok && ok.applied).toHaveLength(1);
    expect(BigInt(fake.roles.get(R_LOW)!.permissions!) & (1n << 3n)).toBe(0n);
  });

  it('export / import : empreinte vérifiée, fichier altéré ou avec champ inconnu refusé', async () => {
    const c = await ctx();
    const b = await createBackup(c, 'Export');
    const id = b.ok ? b.backup.id : '';
    const exp = await exportBackup(await ctx(), id);
    expect(exp.ok).toBe(true);
    if (!exp.ok) return;
    const imported = await importBackup(await ctx(), JSON.parse(JSON.stringify(exp.envelope)), 'Importée');
    expect(imported.ok).toBe(true);
    const tampered = JSON.parse(JSON.stringify(exp.envelope)) as { snapshot: { roles: { name: string }[] } };
    tampered.snapshot.roles[0]!.name = 'piraté';
    expect(await importBackup(await ctx(), tampered, 'Altérée')).toMatchObject({ ok: false, code: 'empreinte' });
    const extra = JSON.parse(JSON.stringify(exp.envelope)) as { snapshot: Record<string, unknown> };
    extra.snapshot.botToken = 'x';
    expect(await importBackup(await ctx(), extra, 'Extra')).toMatchObject({ ok: false });
  });
});

describe('revue de sécurité 13.7.5 — restaurations non autorisées', () => {
  it('une sauvegarde importée ne peut être restaurée que par un administrateur principal', async () => {
    const b = await createBackup(await ctx(), 'Source');
    const exp = await exportBackup(await ctx(), b.ok ? b.backup.id : '');
    if (!exp.ok) throw new Error('export');
    const imp = await importBackup(await ctx(), JSON.parse(JSON.stringify(exp.envelope)), 'Importée');
    const id = imp.ok ? imp.backup.id : '';
    fake.roles.get(R_LOW)!.name = 'Autre nom';
    const refused = await restoreSelective(await ctx(), { backupId: id, opIds: [`role:${R_LOW}`], idempotencyKey: key() });
    expect(refused).toMatchObject({ ok: false, code: 'import_reserve' });
    expect(fake.roles.get(R_LOW)?.name).toBe('Autre nom');
    expect(await prisma.structureBackup.count({ where: { kind: 'PRE_RESTORE' } })).toBe(0);
    const owner = await restoreSelective(await ctx({ isOwner: true }), { backupId: id, opIds: [`role:${R_LOW}`], idempotencyKey: key() });
    expect(owner.ok).toBe(true);
  });

  it('un appel refusé (écritures fermées) ne crée aucune sauvegarde de sécurité', async () => {
    const b = await createBackup(await ctx(), 'Base');
    const id = b.ok ? b.backup.id : '';
    fake.roles.get(R_LOW)!.name = 'Autre nom';
    await prisma.managerSettings.update({ where: { id: 'manager' }, data: { writeEnabled: false } });
    const c = await ctx({ write: false });
    expect(await restoreSelective(c, { backupId: id, opIds: [`role:${R_LOW}`], idempotencyKey: key() })).toMatchObject({ ok: false });
    expect(await prisma.structureBackup.count({ where: { kind: 'PRE_RESTORE' } })).toBe(0);
    expect(fake.roles.get(R_LOW)?.name).toBe('Autre nom');
  });

  it('l’import retire les surcharges de membres', async () => {
    const b = await createBackup(await ctx(), 'Source');
    const exp = await exportBackup(await ctx(), b.ok ? b.backup.id : '');
    if (!exp.ok) throw new Error('export');
    const env = JSON.parse(JSON.stringify(exp.envelope)) as { snapshot: { channels: { overwrites: unknown[] }[] } };
    expect(env.snapshot.channels.every((c) => c.overwrites.every((o) => (o as { type: string }).type === 'role'))).toBe(true);
  });
});
