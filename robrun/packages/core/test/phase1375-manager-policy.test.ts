import { describe, expect, it } from 'vitest';
import { bitOf, parseBits } from '../src/discord-manager/bits';
import {
  checkRoleAssign,
  checkRoleEdit,
  compareRoles,
  grantableMask,
  isSelfAssignableRole,
  previewRoleChange,
  type RoleActor,
  type RoleBot,
} from '../src/discord-manager/role-policy';
import {
  captureSnapshot,
  checkChannelRights,
  checkOverwrite,
  diffSnapshots,
  exportSnapshot,
  parseImport,
  planReorder,
  planRestore,
  restoreConfirmPhrase,
} from '../src/discord-manager/structure';
import type { DiscordManagedChannel, DiscordRoleData } from '../src/discord/types';

const G = '100000000000000001';
const R = (n: number) => `2000000000000000${String(n).padStart(2, '0')}`;
const MR = bitOf('MANAGE_ROLES');
const ADMIN = bitOf('ADMINISTRATOR');
const SEND = bitOf('SEND_MESSAGES');
const KICK = bitOf('KICK_MEMBERS');

const role = (n: number, position: number, perms = 0n, extra: Partial<DiscordRoleData> = {}): DiscordRoleData => ({
  id: R(n),
  name: `r${n}`,
  color: 0,
  position,
  managed: false,
  permissions: perms.toString(),
  ...extra,
});
const actor = (top: number, perms: bigint, isOwner = false): RoleActor => ({ isOwner, discordPerms: perms, topPosition: top });
const bot: RoleBot = { discordPerms: MR | SEND | KICK, topPosition: 20 };

describe('gestion des rôles : hiérarchie et anti-élévation', () => {
  const base = { guildId: G, bot, protectedRoleIds: [] as string[] };
  it('refuse sans droit Discord de l’acteur ou du bot', () => {
    expect(checkRoleEdit({ ...base, actor: actor(10, SEND), target: role(1, 3), action: 'update' })).toMatchObject({
      ok: false,
      code: 'acteur_sans_droit_discord',
    });
    expect(
      checkRoleEdit({ ...base, bot: { discordPerms: SEND, topPosition: 20 }, actor: actor(10, MR), target: role(1, 3), action: 'update' }),
    ).toMatchObject({ ok: false, code: 'bot_sans_droit' });
  });
  it('refuse un rôle au niveau ou au-dessus de l’acteur, et au-dessus du bot', () => {
    expect(checkRoleEdit({ ...base, actor: actor(5, MR), target: role(1, 5), action: 'update' })).toMatchObject({
      code: 'hierarchie_acteur',
    });
    expect(checkRoleEdit({ ...base, actor: actor(30, MR), target: role(1, 25), action: 'update' })).toMatchObject({
      code: 'hierarchie_bot',
    });
    expect(checkRoleEdit({ ...base, actor: actor(10, MR), target: role(1, 4), action: 'update' })).toEqual({ ok: true });
  });
  it('l’administrateur principal est hors hiérarchie du site mais pas de celle du bot', () => {
    expect(checkRoleEdit({ ...base, actor: actor(1, MR, true), target: role(1, 15), action: 'update' })).toEqual({ ok: true });
    expect(checkRoleEdit({ ...base, actor: actor(1, MR, true), target: role(1, 25), action: 'update' })).toMatchObject({
      code: 'hierarchie_bot',
    });
  });
  it('jamais Administrateur, jamais un droit non détenu, droit critique réservé', () => {
    const t = role(1, 3);
    expect(
      checkRoleEdit({ ...base, actor: actor(10, MR | ADMIN, true), target: t, action: 'update', newPermissions: String(ADMIN) }),
    ).toMatchObject({
      code: 'administrateur_interdit',
    });
    expect(
      checkRoleEdit({ ...base, actor: actor(10, MR | SEND), target: t, action: 'update', newPermissions: String(KICK) }),
    ).toMatchObject({
      code: 'escalade_refusee',
    });
    expect(checkRoleEdit({ ...base, actor: actor(10, MR | SEND), target: t, action: 'update', newPermissions: String(MR) })).toMatchObject({
      code: 'droit_critique',
    });
    expect(checkRoleEdit({ ...base, actor: actor(10, MR | SEND), target: t, action: 'update', newPermissions: String(SEND) })).toEqual({
      ok: true,
    });
  });
  it('protège @everyone, les rôles gérés et les rôles protégés', () => {
    const ev = role(0, 0, 0n, { id: G });
    expect(checkRoleEdit({ ...base, actor: actor(10, MR), target: ev, action: 'delete' })).toMatchObject({ code: 'role_everyone' });
    expect(checkRoleEdit({ ...base, actor: actor(10, MR), target: ev, action: 'update', newPermissions: '0' })).toMatchObject({
      code: 'everyone_reserve',
    });
    expect(checkRoleEdit({ ...base, actor: actor(10, MR), target: role(2, 3, 0n, { managed: true }), action: 'update' })).toMatchObject({
      code: 'role_gere',
    });
    expect(checkRoleEdit({ ...base, protectedRoleIds: [R(3)], actor: actor(10, MR), target: role(3, 3), action: 'update' })).toMatchObject({
      code: 'role_protege',
    });
    expect(checkRoleEdit({ ...base, actor: actor(10, MR), target: role(4, 3, MR), action: 'delete' })).toMatchObject({
      code: 'role_critique',
    });
  });
  it('grantableMask n’inclut jamais Administrateur', () => {
    expect((grantableMask(actor(10, ADMIN)) & ADMIN) === 0n).toBe(true);
    expect((grantableMask(actor(10, ADMIN)) & KICK) === KICK).toBe(true);
  });
});

describe('attribution de rôles à un membre', () => {
  const ok = {
    guildId: G,
    bot,
    actor: actor(10, MR),
    role: role(1, 3, SEND),
    memberTopPosition: 2,
    memberIsGuildOwner: false,
    protectedRoleIds: [] as string[],
    selfTarget: false,
  };
  it('accepte un cas normal', () => expect(checkRoleAssign(ok)).toEqual({ ok: true }));
  it('refuse hiérarchie du membre, propriétaire, rôle critique, rôle protégé, @everyone', () => {
    expect(checkRoleAssign({ ...ok, memberTopPosition: 12 })).toMatchObject({ code: 'membre_hierarchie_acteur' });
    expect(checkRoleAssign({ ...ok, memberTopPosition: 25 })).toMatchObject({ code: 'membre_hierarchie_bot' });
    expect(checkRoleAssign({ ...ok, memberIsGuildOwner: true })).toMatchObject({ code: 'proprietaire' });
    expect(checkRoleAssign({ ...ok, role: role(1, 3, MR) })).toMatchObject({ code: 'role_critique' });
    expect(checkRoleAssign({ ...ok, protectedRoleIds: [R(1)] })).toMatchObject({ code: 'role_protege' });
    expect(checkRoleAssign({ ...ok, role: role(0, 0, 0n, { id: G }) })).toMatchObject({ code: 'role_everyone' });
    expect(checkRoleAssign({ ...ok, role: role(5, 3, KICK), selfTarget: true })).toMatchObject({ code: 'auto_elevation' });
  });
  it('rôles proposables en auto-attribution : ni gérés, ni sensibles, ni au-dessus du bot', () => {
    expect(isSelfAssignableRole(role(1, 3, SEND), G, 20)).toBe(true);
    expect(isSelfAssignableRole(role(1, 3, KICK), G, 20)).toBe(false);
    expect(isSelfAssignableRole(role(1, 3, 0n, { managed: true }), G, 20)).toBe(false);
    expect(isSelfAssignableRole(role(1, 25, 0n), G, 20)).toBe(false);
  });
});

describe('aperçu et comparateur', () => {
  it('liste ajouts, retraits, membres concernés, avertissements', () => {
    const p = previewRoleChange({
      before: String(SEND),
      after: String(MR | bitOf('MENTION_EVERYONE')),
      memberRoleIds: [[R(1)], [R(2)], [R(1)]],
      roleId: R(1),
    });
    expect(p.added.map((d) => d.name).sort()).toEqual(['MANAGE_ROLES', 'MENTION_EVERYONE']);
    expect(p.removed.map((d) => d.name)).toEqual(['SEND_MESSAGES']);
    expect(p.danger).toBe('critique');
    expect(p.affectedMembers).toBe(2);
    expect(p.warnings.length).toBeGreaterThanOrEqual(3);
  });
  it('compare deux rôles', () => {
    const c = compareRoles(role(1, 1, SEND | KICK), role(2, 2, SEND | MR));
    expect(c.common.map((d) => d.name)).toEqual(['SEND_MESSAGES']);
    expect(c.onlyA.map((d) => d.name)).toEqual(['KICK_MEMBERS']);
    expect(c.onlyB.map((d) => d.name)).toEqual(['MANAGE_ROLES']);
  });
  it('masque invalide = 0', () => expect(parseBits('abc')).toBe(0n));
});

const ch = (n: number, type: DiscordManagedChannel['type'], position: number, parentId: string | null = null): DiscordManagedChannel => ({
  id: `3000000000000000${String(n).padStart(2, '0')}`,
  name: `c${n}`,
  type,
  position,
  parentId,
  topic: null,
  nsfw: false,
  slowmode: 0,
  userLimit: 0,
  bitrate: 0,
  overwrites: [],
});
const C = (n: number) => ch(n, 0, 0).id;

describe('salons : droits, surcharges, ordre', () => {
  it('exige « Gérer les salons » pour l’acteur ET le bot', () => {
    expect(checkChannelRights(bitOf('MANAGE_CHANNELS'), bitOf('MANAGE_CHANNELS'))).toEqual({ ok: true });
    expect(checkChannelRights(SEND, bitOf('MANAGE_CHANNELS'))).toMatchObject({ code: 'acteur_sans_droit_discord' });
    expect(checkChannelRights(bitOf('MANAGE_CHANNELS'), SEND)).toMatchObject({ code: 'bot_sans_droit' });
  });
  it('surcharges : pas d’élévation, pas de droit critique, pas de contradiction', () => {
    expect(checkOverwrite(SEND, SEND, 0n).ok).toBe(true);
    expect(checkOverwrite(SEND, KICK, 0n)).toMatchObject({ code: 'escalade_refusee' });
    expect(checkOverwrite(ADMIN, ADMIN, 0n)).toMatchObject({ code: 'droit_critique' });
    expect(checkOverwrite(ADMIN, MR, 0n)).toMatchObject({ code: 'droit_critique' });
    expect(checkOverwrite(SEND, SEND, SEND)).toMatchObject({ code: 'allow_deny' });
  });
  it('plan de réordonnancement : seulement ce qui bouge, validations', () => {
    const cat = ch(1, 4, 0);
    const a = ch(2, 0, 0, cat.id);
    const b = ch(3, 0, 1, cat.id);
    const cur = [cat, a, b];
    const r = planReorder(cur, [
      { id: cat.id, parentId: null },
      { id: b.id, parentId: cat.id },
      { id: a.id, parentId: cat.id },
    ]);
    expect(r).toEqual({
      ok: true,
      moves: [
        { id: b.id, position: 0, parent_id: cat.id },
        { id: a.id, position: 1, parent_id: cat.id },
      ],
    });
    expect(planReorder(cur, [{ id: cat.id, parentId: cat.id }])).toMatchObject({ code: 'categorie_imbriquee' });
    expect(planReorder(cur, [{ id: a.id, parentId: b.id }])).toMatchObject({ code: 'parent_invalide' });
    expect(
      planReorder(cur, [
        { id: a.id, parentId: null },
        { id: a.id, parentId: null },
      ]),
    ).toMatchObject({ code: 'doublon' });
    expect(planReorder(cur, [{ id: C(99), parentId: null }])).toMatchObject({ code: 'salon_introuvable' });
  });
});

describe('sauvegarde de structure : capture, export, comparaison, restauration', () => {
  const now = new Date('2026-12-27T10:00:00Z');
  const roles = [role(1, 3, SEND), role(2, 5, KICK | ADMIN), { ...role(3, 6, 0n), managed: true }];
  const channels = [
    ch(1, 4, 0),
    {
      ...ch(2, 0, 0, ch(1, 4, 0).id),
      overwrites: [
        { id: R(1), type: 'role' as const, allow: '1', deny: '0' },
        { id: '400000000000000001', type: 'member' as const, allow: '1', deny: '0' },
      ],
    },
  ];
  const snap = captureSnapshot({ guildId: G, now, roles, channels });
  it('ne conserve aucune surcharge propre à un membre ni donnée personnelle', () => {
    expect(snap.channels[1]!.overwrites).toHaveLength(1);
    expect(JSON.stringify(snap)).not.toMatch(/token|secret|password/i);
  });
  it('export → import : empreinte vérifiée, altération et champs inconnus refusés', () => {
    const env = exportSnapshot(snap);
    expect(parseImport(JSON.parse(JSON.stringify(env)))).toMatchObject({ ok: true });
    const tampered = JSON.parse(JSON.stringify(env)) as ReturnType<typeof exportSnapshot>;
    tampered.snapshot.roles[0]!.name = 'piraté';
    expect(parseImport(tampered)).toMatchObject({ ok: false, code: 'empreinte' });
    const extra = JSON.parse(JSON.stringify(env)) as { snapshot: Record<string, unknown> };
    extra.snapshot.botToken = 'x';
    expect(parseImport(extra)).toMatchObject({ ok: false, code: 'contenu' });
    expect(parseImport({ format: 'autre' })).toMatchObject({ ok: false, code: 'format' });
    expect(parseImport(null)).toMatchObject({ ok: false });
  });
  it('compare deux configurations', () => {
    const later = captureSnapshot({ guildId: G, now, roles: [role(1, 3, SEND | KICK), role(4, 4, 0n)], channels });
    const d = diffSnapshots(snap, later);
    expect(d.find((e) => e.id === R(1))).toMatchObject({ change: 'changed' });
    expect(d.find((e) => e.id === R(4))).toMatchObject({ change: 'added' });
    expect(d.find((e) => e.id === R(2))).toMatchObject({ change: 'removed' });
  });
  it('simulation de restauration : jamais de suppression, Administrateur non restauré, rôles gérés ignorés', () => {
    const current = captureSnapshot({ guildId: G, now, roles: [role(1, 3, SEND | KICK), role(9, 2, 0n)], channels: [ch(1, 4, 0)] });
    const plan = planRestore(snap, current);
    const ids = plan.ops.map((o) => o.opId);
    expect(ids).toContain(`role:${R(1)}`);
    expect(ids).toContain(`role:${R(2)}`);
    expect(plan.ops.find((o) => o.opId === `role:${R(2)}`)).toMatchObject({ action: 'create' });
    const created = plan.ops.find((o) => o.opId === `role:${R(2)}`);
    expect(created && 'role' in created && (BigInt(created.role.permissions) & ADMIN) === 0n).toBe(true);
    expect(ids).not.toContain(`role:${R(3)}`);
    expect(plan.ops.every((o) => o.action !== ('delete' as never))).toBe(true);
    expect(plan.ignored.join(' ')).toMatch(/jamais supprimés/);
    expect(plan.ignored.join(' ')).toMatch(/Administrateur non restauré/);
    expect(restoreConfirmPhrase(plan.ops)).toBe('CONFIRMER RESTAURATION');
    expect(restoreConfirmPhrase([])).toBeNull();
  });
});
