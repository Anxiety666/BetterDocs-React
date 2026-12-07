import { beforeEach, describe, expect, it } from 'vitest';
import { escapeMarkdown, neutralizeLinks, buildEventMessage, PERMISSION_KEYS, type PermissionKey } from '@robrun/core';
import { handleCreateEvent, handleEventOrganizers, handleGetEvent, handleUpdateEvent } from '@/server/handlers/events';
import { ROUTES, firstAccessibleRoute, visibleRoutes } from '@/lib/routes';
import { auditLabel } from '@/lib/audit-labels';
import { R as ROLES, call, json, member, request, setupPhase2, type Env, type LoginResult } from './phase2-helpers';

let env: Env;
const ROLE_ORG = '740000000000000001'; // view + create
const ROLE_UPD = '740000000000000002'; // view + update + members.view
const ROLE_UPD_NOMEMBERS = '740000000000000003'; // view + update, sans annuaire
const ROLE_VIEW = '740000000000000004'; // view + respond

beforeEach(async () => {
  env = await setupPhase2();
  const db = env.deps.prisma;
  const grants: [string, string[]][] = [
    [ROLE_ORG, ['events.view', 'events.respond', 'events.create']],
    [ROLE_UPD, ['events.view', 'events.respond', 'events.update', 'members.view']],
    [ROLE_UPD_NOMEMBERS, ['events.view', 'events.update']],
    [ROLE_VIEW, ['events.view', 'events.respond']],
  ];
  for (const [id, perms] of grants) {
    env.fake.addRole(id, `Rôle ${id.slice(-2)}`, 30);
    await db.discordRole.create({ data: { id, name: `Rôle ${id.slice(-2)}`, position: 30 } });
    await db.rolePermission.createMany({ data: perms.map((permission) => ({ roleId: id, permission })) });
  }
});

const get = (path: string, s: LoginResult | null) => request(path, s ? { cookie: s.cookie! } : {});
const future = () => `${new Date(Date.now() + 10 * 86_400_000).toISOString().slice(0, 10)}T14:00`;

describe('phase 7.1 : navigation et aide', () => {
  const perms = (...p: PermissionKey[]) => new Set<PermissionKey>(p);

  it('/aide est visible de tout membre connecté, même sans aucune permission', () => {
    expect(visibleRoutes(perms()).map((r) => r.href)).toContain('/aide');
    expect(firstAccessibleRoute(perms())).toBeNull(); // l'aide seule n'est pas une destination
  });

  it('chaque route a un groupe et les pages d’administration ne sont pas visibles sans droit', () => {
    for (const r of ROUTES) expect(r.group).toBeTruthy();
    const admin = ROUTES.filter((r) => r.group.startsWith('admin-'));
    expect(admin.length).toBeGreaterThan(0);
    const visible = visibleRoutes(perms('members.view')).map((r) => r.href);
    for (const r of admin) expect(visible).not.toContain(r.href);
  });

  it('la première page accessible est une vraie page', () => {
    expect(firstAccessibleRoute(perms('members.view'))).not.toBe('/aide');
    expect(firstAccessibleRoute(new Set(PERMISSION_KEYS))).toBeTruthy();
  });

  it('libellés d’audit : français pour les codes connus, code brut sinon', () => {
    expect(auditLabel('event.created')).toBe('Opération créée');
    expect(auditLabel('code.inconnu')).toBe('code.inconnu');
  });
});

describe('phase 7.1 : sélecteur d’organisateur', () => {
  it('401 sans session, 403 sans events.update ou sans members.view', async () => {
    const org = await member(env, 'org', [ROLE_ORG]);
    const view = await member(env, 'lecteur', [ROLE_VIEW]);
    const noDir = await member(env, 'sansannuaire', [ROLE_UPD_NOMEMBERS]);
    expect((await handleEventOrganizers(env.deps, get('/api/events/organizers', null))).status).toBe(401);
    expect((await handleEventOrganizers(env.deps, get('/api/events/organizers', org.session))).status).toBe(403);
    expect((await handleEventOrganizers(env.deps, get('/api/events/organizers', view.session))).status).toBe(403);
    expect((await handleEventOrganizers(env.deps, get('/api/events/organizers', noDir.session))).status).toBe(403);
  });

  it('200 avec les deux droits : liste réduite à id + nom, filtre et schéma strict', async () => {
    const upd = await member(env, 'chef', [ROLE_UPD]);
    await member(env, 'zorro', [ROLE_VIEW]);
    const all = await json<{ organizers: { id: string; name: string }[] }>(
      await handleEventOrganizers(env.deps, get('/api/events/organizers', upd.session)),
    );
    expect(all.organizers.length).toBeGreaterThanOrEqual(2);
    for (const o of all.organizers) expect(Object.keys(o).sort()).toEqual(['id', 'name']);
    const filtered = await json<{ organizers: { name: string }[] }>(
      await handleEventOrganizers(env.deps, get('/api/events/organizers?q=zorro', upd.session)),
    );
    expect(filtered.organizers.every((o) => o.name.toLowerCase().includes('zorro'))).toBe(true);
    expect((await handleEventOrganizers(env.deps, get('/api/events/organizers?inconnu=1', upd.session))).status).toBe(400);
  });
});

describe('phase 7.1 : pas de divulgation 403/404', () => {
  it('modifier une opération d’autrui sans droit de gestion = 404, jamais 403', async () => {
    const org = await member(env, 'org', [ROLE_ORG]);
    const other = await member(env, 'autre', [ROLE_ORG]);
    const res = await handleCreateEvent(
      env.deps,
      request('/api/events', {
        method: 'POST',
        ...call(org.session),
        body: { title: 'Raid', startsAtLocal: future(), objective: 'But', capacity: 3 },
      }),
    );
    expect(res.status).toBe(201);
    const id = (await json<{ event: { id: string } }>(res)).event.id;
    const upd = await handleUpdateEvent(
      env.deps,
      request(`/api/events/${id}`, { method: 'PATCH', ...call(other.session), body: { title: 'Piraté', expectedVersion: 1 } }),
      id,
    );
    expect(upd.status).toBe(404);
  });

  it('le détail d’un simple lecteur ne contient ni rôles ciblés ni publication Discord', async () => {
    const org = await member(env, 'org', [ROLE_ORG]);
    const view = await member(env, 'lecteur', [ROLE_VIEW]);
    const res = await handleCreateEvent(
      env.deps,
      request('/api/events', {
        method: 'POST',
        ...call(org.session),
        body: { title: 'Raid', startsAtLocal: future(), objective: 'But', capacity: 3 },
      }),
    );
    const id = (await json<{ event: { id: string } }>(res)).event.id;
    const d = await json<{ event: { roleIds: string[]; discord: unknown } }>(
      await handleGetEvent(env.deps, request(`/api/events/${id}`, { cookie: view.session.cookie! }), id),
    );
    expect(d.event.roleIds).toEqual([]);
    expect(d.event.discord).toBeNull();
  });
});

describe('phase 7.1 : rendu Markdown sécurisé', () => {
  it('neutralise le Markdown et les mentions dans un nom de participant', () => {
    const out = escapeMarkdown('**gras** _it_ [lien](http://x) `code` @everyone <@123> # titre > cite ||spoiler||');
    expect(out).not.toMatch(/(^|[^\\])[*_`|[\]()#<>]/);
    expect(out).not.toContain('@everyone');
  });
});

describe('phase 7.1 : texte libre des opérations', () => {
  it('neutralise les liens masqués dans description, objectif et titre de l’embed Discord', () => {
    const evil = 'Cliquez [ici](https://evil.example) @everyone';
    expect(neutralizeLinks(evil)).toBe('Cliquez \\[ici\\](https://evil.example) @\u200Beveryone');
    const msg = buildEventMessage({
      id: 'e'.repeat(16),
      title: '[Raid](https://evil.example)',
      description: evil,
      objective: evil,
      organizerName: 'Chef',
      startsAt: new Date('2030-01-01T12:00:00Z'),
      durationMinutes: null,
      capacity: null,
      counts: { present: 0, maybe: 0, absent: 0 },
      phase: 'upcoming',
      restricted: false,
      siteName: 'ROB RUN',
      siteUrl: null,
      primaryColor: '#c0392b',
    });
    const json = JSON.stringify(msg.embeds);
    expect(json).not.toMatch(/(^|[^\\\\])\]\(/);
    expect(msg.allowed_mentions).toEqual({ parse: [], roles: [] });
  });
});

void ROLES;
