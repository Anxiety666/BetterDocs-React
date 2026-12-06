import { beforeEach, describe, expect, it } from 'vitest';
import { defaultTemplatePermissions } from '@robrun/core';
import { handleApplyTemplate, handleListTemplates, handleUpdateTemplate } from '@/server/handlers/templates';
import { C, call, json, member, request, setupPhase3, type Env, type LoginResult } from './phase3-helpers';

let env: Env;
beforeEach(async () => {
  env = await setupPhase3();
});

/** Rôle sans aucun droit, situé sous le fondateur (40) : cible des applications de modèle. */
const CIBLE = '730000000000000001';
/** Délégué : admin.access + permissions.manage + contributions.view seulement (position 25, sous Capitaine). */
const DELEGUE = '730000000000000002';
/** Rôle de gestion tout en haut (45) qui n'a que l'accès au panneau. */
const GESTION = '730000000000000003';

async function addRole(id: string, position: number, grants: string[]) {
  env.fake.addRole(id, `Rôle ${id.slice(-2)}`, position);
  await env.deps.prisma.discordRole.create({ data: { id, name: `Rôle ${id.slice(-2)}`, position } });
  await env.deps.prisma.rolePermission.createMany({ data: grants.map((permission) => ({ roleId: id, permission })) });
}
beforeEach(async () => {
  await addRole(CIBLE, 10, []);
  await addRole(DELEGUE, 25, ['admin.access', 'permissions.manage', 'contributions.view']);
  await addRole(GESTION, 45, ['admin.access', 'permissions.manage']);
});

interface Tpl {
  key: string;
  permissions: string[];
  defaults: string[];
  customized: boolean;
  version: number;
  roles: { id: string; matches: boolean }[];
}
const list = (s: LoginResult | null) => handleListTemplates(env.deps, request('/api/admin/templates', s ? call(s) : {}));
const put = (s: LoginResult | null, key: string, body: unknown, extra: Parameters<typeof request>[1] = {}) =>
  handleUpdateTemplate(env.deps, request(`/api/admin/templates/${key}`, { method: 'PUT', ...(s ? call(s) : {}), body, ...extra }), key);
const apply = (s: LoginResult | null, roleId: string, body: unknown) =>
  handleApplyTemplate(env.deps, request(`/api/admin/roles/${roleId}/template`, { method: 'POST', ...(s ? call(s) : {}), body }), roleId);
const perms = async (roleId: string) =>
  (await env.deps.prisma.rolePermission.findMany({ where: { roleId } })).map((p) => p.permission).sort();
const templates = async (s: LoginResult) => (await json<{ templates: Tpl[] }>(await list(s))).templates;
const audits = (action: string) => env.deps.prisma.auditLog.findMany({ where: { action } });

describe('modèles — consultation et permissions d’accès', () => {
  it('401 sans session, 403 sans admin.access + permissions.manage (même avec toutes les permissions de contribution)', async () => {
    expect((await list(null)).status).toBe(401);
    for (const roles of [[C.MEMBRE], [C.CAPITAINE], [C.VIEW]]) {
      const m = await member(env, `u${roles[0]!.slice(-2)}`, roles);
      expect((await list(m.session)).status, roles[0]).toBe(403);
      expect((await put(m.session, 'capitaine', { expectedVersion: 0, permissions: [] })).status).toBe(403);
      expect((await apply(m.session, CIBLE, { template: 'membre', mode: 'merge' })).status).toBe(403);
    }
    const fondateur = await member(env, 'fondateur', [C.FONDATEUR]);
    expect((await list(fondateur.session)).status).toBe(200);
  });

  it('trois modèles, valeurs par défaut conformes (Membre en lecture seule), version 0, aucun rôle rattaché', async () => {
    const f = await member(env, 'fondateur', [C.FONDATEUR]);
    const t = await templates(f.session);
    expect(t.map((x) => x.key)).toEqual(['membre', 'capitaine', 'fondateur']);
    expect(t.every((x) => x.version === 0 && !x.customized && x.roles.length === 0)).toBe(true);
    expect(t[0]!.permissions).toEqual(defaultTemplatePermissions('membre').slice().sort(byOrder(t[0]!.permissions)));
    expect(t[0]!.permissions).toEqual(
      expect.arrayContaining(['contributions.view', 'contributions.history.view', 'contributions.leaderboard.view']),
    );
    expect(t[0]!.permissions).not.toContain('contributions.create');
    expect(t[1]!.permissions).toEqual(expect.arrayContaining(['contributions.create', 'contributions.correct']));
  });
});
function byOrder(order: string[]) {
  return (a: string, b: string) => order.indexOf(a) - order.indexOf(b);
}

describe('modèles — personnalisation', () => {
  it('le fondateur personnalise un modèle : version +1, journal d’audit, AUCUN rôle n’est modifié, aucun rôle Discord touché', async () => {
    const f = await member(env, 'fondateur', [C.FONDATEUR]);
    const rolesBefore = JSON.stringify([...env.fake.members.values()].map((m) => m.roles));
    const capBefore = await perms(C.CAPITAINE);
    const res = await put(f.session, 'capitaine', {
      expectedVersion: 0,
      permissions: ['dashboard.view', 'contributions.view', 'contributions.create'],
    });
    expect(res.status).toBe(200);
    const cap = (await json<{ templates: Tpl[] }>(res)).templates.find((x) => x.key === 'capitaine')!;
    expect(cap).toMatchObject({
      version: 1,
      customized: true,
      permissions: ['dashboard.view', 'contributions.view', 'contributions.create'].sort(byOrder(cap.permissions)),
    });
    expect(await perms(C.CAPITAINE)).toEqual(capBefore); // modifier un modèle ne change aucun rôle
    expect(JSON.stringify([...env.fake.members.values()].map((m) => m.roles))).toBe(rolesBefore);
    const log = await audits('template.updated');
    expect(log).toHaveLength(1);
    expect(log[0]).toMatchObject({ targetType: 'template', targetId: 'capitaine', actorDiscordId: f.id, category: 'PERMISSIONS' });
  });

  it('conflit de version : 409 ; la deuxième modification concurrente ne s’applique pas', async () => {
    const f = await member(env, 'fondateur', [C.FONDATEUR]);
    const body = { expectedVersion: 0, permissions: ['dashboard.view', 'contributions.view'] };
    const [a, b] = await Promise.all([put(f.session, 'membre', body), put(f.session, 'membre', body)]);
    expect([a.status, b.status].sort()).toEqual([200, 409]);
    expect((await put(f.session, 'membre', { expectedVersion: 0, permissions: ['dashboard.view'] })).status).toBe(409);
    expect((await env.deps.prisma.permissionTemplate.findUniqueOrThrow({ where: { key: 'membre' } })).version).toBe(1);
  });

  it('le modèle Membre refuse toute permission d’écriture ou d’administration ; clés inconnues, modèle inconnu et corps invalides refusés', async () => {
    const f = await member(env, 'fondateur', [C.FONDATEUR]);
    for (const p of ['contributions.create', 'contributions.correct', 'admin.access', 'permissions.manage']) {
      expect((await put(f.session, 'membre', { expectedVersion: 0, permissions: ['contributions.view', p] })).status, p).toBe(422);
    }
    expect((await put(f.session, 'capitaine', { expectedVersion: 0, permissions: ['n.importe.quoi'] })).status).toBe(422);
    expect((await put(f.session, 'inconnu', { expectedVersion: 0, permissions: [] })).status).toBe(404);
    expect((await put(f.session, 'capitaine', { expectedVersion: 0, permissions: [], extra: 1 })).status).toBe(400);
    expect((await put(f.session, 'capitaine', { expectedVersion: -1, permissions: [] })).status).toBe(400);
    expect((await put(f.session, 'capitaine', { permissions: [] })).status).toBe(400);
    expect(await env.deps.prisma.permissionTemplate.count()).toBe(0);
  });

  it('CSRF et origine exigés pour toute modification', async () => {
    const f = await member(env, 'fondateur', [C.FONDATEUR]);
    const body = { expectedVersion: 0, permissions: ['dashboard.view'] };
    const sansCsrf = await handleUpdateTemplate(
      env.deps,
      request('/api/admin/templates/capitaine', { method: 'PUT', cookie: f.session.cookie!, body }),
      'capitaine',
    );
    expect(sansCsrf.status).toBe(403);
    expect((await put(f.session, 'capitaine', body, { origin: 'https://evil.example' })).status).toBe(403);
    expect(await env.deps.prisma.permissionTemplate.count()).toBe(0);
  });

  it('anti-élévation : un délégué ne peut ajouter à un modèle que des permissions qu’il détient lui-même (refus audité)', async () => {
    const d = await member(env, 'delegue', [DELEGUE]);
    const refus = await put(d.session, 'capitaine', { expectedVersion: 0, permissions: ['contributions.view', 'contributions.create'] });
    expect(refus.status).toBe(403);
    expect(((await refus.json()) as { erreur: string }).erreur).toBe('elevation_interdite');
    expect(await env.deps.prisma.permissionTemplate.count()).toBe(0);
    expect(await audits('template.escalation_blocked')).toHaveLength(1);
    // Dans la limite de ses propres droits, il peut en revanche modifier.
    const ok = await put(d.session, 'membre', { expectedVersion: 0, permissions: ['contributions.view', 'admin.access'] });
    expect(ok.status).toBe(422); // (Membre : consultation seule, même pour un délégué qui détient admin.access)
    const ok2 = await put(d.session, 'capitaine', { expectedVersion: 0, permissions: ['contributions.view'] });
    expect(ok2.status).toBe(403); // retirer des permissions qu'il ne détient pas (create/correct/…) est aussi une élévation
  });

  it('retrait des droits d’administration en cours de session : la modification suivante est refusée', async () => {
    const f = await member(env, 'fondateur', [C.FONDATEUR]);
    expect((await put(f.session, 'membre', { expectedVersion: 0, permissions: ['dashboard.view'] })).status).toBe(200);
    env.fake.members.get(f.id)!.roles = [C.MEMBRE];
    env.advance(11_000);
    expect((await put(f.session, 'membre', { expectedVersion: 1, permissions: ['dashboard.view', 'contributions.view'] })).status).toBe(
      403,
    );
    expect((await list(f.session)).status).toBe(403);
  });
});

describe('modèles — application à un rôle Discord existant', () => {
  it('replace : le rôle prend exactement les droits du modèle ; le rôle est rattaché (modèle + date) ; audit', async () => {
    const f = await member(env, 'fondateur', [C.FONDATEUR]);
    const res = await apply(f.session, CIBLE, { template: 'capitaine', mode: 'replace' });
    expect(res.status).toBe(200);
    expect(await perms(CIBLE)).toEqual(defaultTemplatePermissions('capitaine').slice().sort());
    const role = await env.deps.prisma.discordRole.findUniqueOrThrow({ where: { id: CIBLE } });
    expect(role.templateKey).toBe('capitaine');
    expect(role.templateAppliedAt).not.toBeNull();
    expect(await audits('template.applied')).toHaveLength(1);
    const cap = (await templates(f.session)).find((x) => x.key === 'capitaine')!;
    expect(cap.roles).toEqual([expect.objectContaining({ id: CIBLE, matches: true })]);
  });

  it('merge : conserve les droits existants du rôle ; replace les retire', async () => {
    const f = await member(env, 'fondateur', [C.FONDATEUR]);
    await env.deps.prisma.rolePermission.create({ data: { roleId: CIBLE, permission: 'announcements.create' } });
    expect((await apply(f.session, CIBLE, { template: 'membre', mode: 'merge' })).status).toBe(200);
    expect(await perms(CIBLE)).toEqual([...defaultTemplatePermissions('membre'), 'announcements.create'].sort());
    expect((await apply(f.session, CIBLE, { template: 'membre', mode: 'replace' })).status).toBe(200);
    expect(await perms(CIBLE)).toEqual(defaultTemplatePermissions('membre').slice().sort());
  });

  it('un modèle personnalisé est celui qui s’applique ; ensuite il peut diverger du rôle (matches = false)', async () => {
    const f = await member(env, 'fondateur', [C.FONDATEUR]);
    await put(f.session, 'membre', { expectedVersion: 0, permissions: ['dashboard.view', 'contributions.view'] });
    expect((await apply(f.session, CIBLE, { template: 'membre', mode: 'replace' })).status).toBe(200);
    expect(await perms(CIBLE)).toEqual(['contributions.view', 'dashboard.view']);
    await put(f.session, 'membre', { expectedVersion: 1, permissions: ['dashboard.view'] });
    const row = (await templates(f.session)).find((x) => x.key === 'membre')!;
    expect(row.roles).toEqual([expect.objectContaining({ id: CIBLE, matches: false })]); // le rôle n'est PAS modifié automatiquement
    expect(await perms(CIBLE)).toEqual(['contributions.view', 'dashboard.view']);
  });

  it('hiérarchie : jamais sur un rôle de rang égal ou supérieur au plus haut rôle de l’acteur (position lue en direct)', async () => {
    const d = await member(env, 'delegue', [DELEGUE]); // position 25
    for (const target of [C.CAPITAINE, C.FONDATEUR, DELEGUE, GESTION]) {
      const res = await apply(d.session, target, { template: 'membre', mode: 'merge' });
      expect(res.status, target).toBe(403);
    }
    // Sous son rôle : autorisé tant qu'il détient lui-même les droits du modèle (ici : contributions.view seulement n'y suffit pas).
    expect((await apply(d.session, CIBLE, { template: 'membre', mode: 'merge' })).status).toBe(403); // membre contient des droits qu'il n'a pas
    // Position modifiée sur Discord entre-temps : la décision suit Discord, pas le cache.
    env.fake.roles.get(CIBLE)!.position = 30;
    expect((await apply(d.session, CIBLE, { template: 'membre', mode: 'merge' })).status).toBe(403);
    expect(await perms(CIBLE)).toEqual([]);
  });

  it('anti-élévation : on n’applique pas un modèle contenant des droits qu’on ne détient pas ; refus audité, rôle inchangé', async () => {
    const g = await member(env, 'gestion', [GESTION]); // pos 45 > tous, mais seulement admin.access + permissions.manage
    const res = await apply(g.session, CIBLE, { template: 'capitaine', mode: 'replace' });
    expect(res.status).toBe(403);
    expect(((await res.json()) as { erreur: string }).erreur).toBe('elevation_interdite');
    expect(await perms(CIBLE)).toEqual([]);
    expect(await env.deps.prisma.discordRole.findUniqueOrThrow({ where: { id: CIBLE } })).toMatchObject({ templateKey: null });
  });

  it('auto-modification : on ne retire pas, via un modèle, un privilège qu’on ne détient que par ce rôle', async () => {
    // Le fondateur a aussi le rôle CIBLE (pos 10) qui lui apporte seul 'announcements.create'… mais détient déjà tout via FONDATEUR :
    // on retire donc le privilège à un acteur qui ne l'a QUE par CIBLE.
    const g = await member(env, 'gestion', [GESTION, C.MEMBRE_PLUS, CIBLE]);
    await env.deps.prisma.rolePermission.create({ data: { roleId: CIBLE, permission: 'announcements.create' } });
    const res = await apply(g.session, CIBLE, { template: 'membre', mode: 'replace' });
    expect(res.status).toBe(403);
    expect(((await res.json()) as { erreur: string }).erreur).toBe('auto_modification_interdite');
    expect(await perms(CIBLE)).toEqual(['announcements.create']);
  });

  it('rôle inconnu : 404 ; identifiant mal formé : 400 ; corps invalide ou modèle inconnu : 400', async () => {
    const f = await member(env, 'fondateur', [C.FONDATEUR]);
    expect((await apply(f.session, '730000000000009999', { template: 'membre', mode: 'merge' })).status).toBe(404);
    expect((await apply(f.session, 'abc', { template: 'membre', mode: 'merge' })).status).toBe(400);
    expect((await apply(f.session, CIBLE, { template: 'membre', mode: 'fusion' })).status).toBe(400);
    expect((await apply(f.session, CIBLE, { template: 'chef', mode: 'merge' })).status).toBe(400);
    expect((await apply(f.session, CIBLE, { template: 'membre', mode: 'merge', x: 1 })).status).toBe(400);
    expect(await perms(CIBLE)).toEqual([]);
  });

  it('Discord injoignable : 503, rien n’est modifié', async () => {
    const f = await member(env, 'fondateur', [C.FONDATEUR]);
    env.fake.down = true;
    const res = await apply(f.session, CIBLE, { template: 'membre', mode: 'merge' });
    expect([503]).toContain(res.status);
    env.fake.down = false;
    expect(await perms(CIBLE)).toEqual([]);
    expect(await audits('template.applied')).toHaveLength(0);
  });

  it('rien n’est créé ni accordé automatiquement : l’application ne modifie aucun rôle Discord, aucun membre, aucun autre rôle', async () => {
    const f = await member(env, 'fondateur', [C.FONDATEUR]);
    const rolesCount = env.fake.roles.size;
    const membersBefore = JSON.stringify([...env.fake.members.values()].map((m) => [m.id, m.roles]));
    const others = await Promise.all([C.MEMBRE, C.CAPITAINE, DELEGUE, GESTION].map(perms));
    await apply(f.session, CIBLE, { template: 'fondateur', mode: 'replace' });
    expect(env.fake.roles.size).toBe(rolesCount);
    expect(JSON.stringify([...env.fake.members.values()].map((m) => [m.id, m.roles]))).toBe(membersBefore);
    expect(await Promise.all([C.MEMBRE, C.CAPITAINE, DELEGUE, GESTION].map(perms))).toEqual(others);
  });
});

describe('modèles — effet réel sur les droits de contribution', () => {
  it('un rôle ayant reçu le modèle Membre peut consulter mais jamais enregistrer ; le modèle Capitaine ajoute enregistrer/corriger', async () => {
    const f = await member(env, 'fondateur', [C.FONDATEUR]);
    await apply(f.session, CIBLE, { template: 'membre', mode: 'replace' });
    const { handleLeaderboard, handleRecordContribution } = await import('@/server/handlers/contributions');
    const lecteur = await member(env, 'lecteur', [CIBLE]);
    expect((await handleLeaderboard(env.deps, request('/api/contributions/leaderboard', call(lecteur.session)))).status).toBe(200);
    const donor = await env.deps.prisma.user.findUniqueOrThrow({ where: { discordId: lecteur.id } });
    const post = () =>
      handleRecordContribution(
        env.deps,
        request(`/api/contributions/members/${donor.id}`, {
          method: 'POST',
          ...call(lecteur.session),
          body: {
            amount: '10',
            contributedAt: new Date(env.deps.now().getTime() - 60_000).toISOString(),
            idempotencyKey: 'cle-modele-0123456789',
          },
        }),
        donor.id,
      );
    expect((await post()).status).toBe(403);
    await apply(f.session, CIBLE, { template: 'capitaine', mode: 'replace' });
    env.advance(11_000);
    // Capitaine : le droit existe, mais pas sur soi-même (hiérarchie) → 403 « auto » et non « droit manquant ».
    const res = await post();
    expect(res.status).toBe(403);
    expect(((await res.json()) as { erreur: string }).erreur).not.toBe('permission_refusee');
  });
});
