import { beforeEach, describe, expect, it } from 'vitest';
import {
  handleArchiveAnnouncement,
  handleCreateAnnouncement,
  handleListAnnouncements,
  handleListManaged,
  handleUpdateAnnouncement,
} from '@/server/handlers/announcements';
import { R, call, json, member, request, setupPhase2, type Env, type LoginResult } from './phase2-helpers';

let env: Env;
beforeEach(async () => {
  env = await setupPhase2();
});

interface Ann {
  id: string;
  title: string;
  version: number;
  status: string;
  roles: { id: string; name: string; missing: boolean }[];
  targeted?: boolean;
}
const visible = async (s: LoginResult) =>
  (await json<{ announcements: Ann[] }>(await handleListAnnouncements(env.deps, request('/api/announcements', { cookie: s.cookie! }))))
    .announcements;
const managed = async (s: LoginResult, qs = '?status=all') =>
  json<{ announcements: Ann[]; total: number; can: Record<string, boolean> }>(
    await handleListManaged(env.deps, request(`/api/announcements/manage${qs}`, { cookie: s.cookie! })),
  );
const create = (s: LoginResult | null, body: unknown, extra: Parameters<typeof request>[1] = {}) =>
  handleCreateAnnouncement(env.deps, request('/api/announcements/manage', { method: 'POST', ...(s ? call(s) : {}), body, ...extra }));
const update = (s: LoginResult, id: string, body: unknown) =>
  handleUpdateAnnouncement(env.deps, request(`/api/announcements/manage/${id}`, { method: 'PATCH', ...call(s), body }), id);
const archive = (s: LoginResult, id: string, body: unknown) =>
  handleArchiveAnnouncement(env.deps, request(`/api/announcements/manage/${id}/archive`, { method: 'POST', ...call(s), body }), id);
const mk = async (s: LoginResult, over: Record<string, unknown> = {}) => {
  const res = await create(s, { title: 'Titre', content: 'Contenu', importance: 'INFO', ...over });
  expect(res.status, await res.clone().text()).toBe(201);
  return (await json<{ announcement: Ann }>(res)).announcement;
};
const iso = (ms: number) => new Date(Date.now() + ms).toISOString();

describe('annonces — permissions', () => {
  it('chaque action exige SA permission : voir, créer, modifier, archiver', async () => {
    const author = await member(env, 'auteur', [R.ANN_CREATE]);
    const viewer = await member(env, 'lecteur', [R.ANN_VIEW]);
    const manager = await member(env, 'gestionnaire', [R.ANN_MANAGE]);
    const none = await member(env, 'rien', [R.PROFILE]);
    const a = await mk(manager.session);

    expect((await create(null, {}, { origin: undefined })).status).toBe(401);
    expect((await create(viewer.session, { title: 'x', content: 'y', importance: 'INFO' })).status).toBe(403);
    expect((await create(author.session, { title: 'x', content: 'y', importance: 'INFO' })).status).toBe(201);

    // créer n'autorise ni modifier ni archiver
    expect((await update(author.session, a.id, { expectedVersion: 1, title: 'piraté' })).status).toBe(403);
    expect((await archive(author.session, a.id, { expectedVersion: 1, archived: true })).status).toBe(403);
    expect((await update(viewer.session, a.id, { expectedVersion: 1, title: 'piraté' })).status).toBe(403);

    // lecture : sans announcements.view, 403 (même si on peut créer)
    expect((await handleListAnnouncements(env.deps, request('/api/announcements', { cookie: author.session.cookie! }))).status).toBe(403);
    expect((await handleListAnnouncements(env.deps, request('/api/announcements', { cookie: none.session.cookie! }))).status).toBe(403);
    // vue de gestion : réservée aux détenteurs d'au moins un droit de gestion
    expect((await handleListManaged(env.deps, request('/api/announcements/manage', { cookie: viewer.session.cookie! }))).status).toBe(403);
    expect((await handleListManaged(env.deps, request('/api/announcements/manage', { cookie: none.session.cookie! }))).status).toBe(403);
    const asAuthor = await managed(author.session);
    expect(asAuthor.can).toEqual({ create: true, update: false, archive: false });
    expect((await env.deps.prisma.announcement.findUniqueOrThrow({ where: { id: a.id } })).title).toBe('Titre');
  });

  it('exige CSRF, origine, JSON, taille et schéma strict ; aucun champ de gestion injectable', async () => {
    const m = await member(env, 'gestionnaire', [R.ANN_MANAGE]);
    const ok = { title: 'T', content: 'C', importance: 'INFO' };
    expect((await create(m.session, ok, { csrf: 'faux' })).status).toBe(403);
    expect((await create(m.session, ok, { origin: 'https://evil.example' })).status).toBe(403);
    expect((await create(m.session, 'title=x', { contentType: 'text/plain' })).status).toBe(415);
    expect((await create(m.session, { ...ok, content: 'x'.repeat(40_000) })).status).toBe(413);
    for (const extra of [
      { createdBy: 'x' },
      { version: 99 },
      { id: 'abc' },
      { archivedAt: iso(0) },
      { sendToDiscord: true },
      { channelId: '1' },
    ]) {
      expect((await create(m.session, { ...ok, ...extra })).status, JSON.stringify(extra)).toBe(400);
    }
    expect((await create(m.session, { ...ok, importance: 'CRITIQUE' })).status).toBe(400);
    expect((await create(m.session, { ...ok, publishAt: 'demain' })).status).toBe(400);
    expect(await env.deps.prisma.announcement.count()).toBe(0);
  });

  it('identifiants malformés (traversée, injection) refusés sans toucher la base', async () => {
    const m = await member(env, 'gestionnaire', [R.ANN_MANAGE]);
    for (const id of ['../x', '\'; DROP TABLE "Announcement";--', 'a'.repeat(100), '']) {
      expect((await update(m.session, id, { expectedVersion: 1, title: 'x' })).status).toBe(400);
      expect((await archive(m.session, id, { expectedVersion: 1, archived: true })).status).toBe(400);
    }
    expect((await update(m.session, 'c'.repeat(25), { expectedVersion: 1, title: 'x' })).status).toBe(404);
  });
});

describe('annonces ciblées par rôle', () => {
  it('une annonce ciblée n’est visible QUE des détenteurs du rôle visé ; sans ciblage : tous les lecteurs', async () => {
    const manager = await member(env, 'gestionnaire', [R.ANN_MANAGE]);
    const targeted = await member(env, 'cible', [R.ANN_VIEW, R.TARGET]);
    const other = await member(env, 'autre', [R.ANN_VIEW]);
    const open = await mk(manager.session, { title: 'Pour tous' });
    const secret = await mk(manager.session, { title: 'Réservée', roleIds: [R.TARGET] });
    expect((await visible(targeted.session)).map((a) => a.title).sort()).toEqual(['Pour tous', 'Réservée']);
    expect((await visible(other.session)).map((a) => a.title)).toEqual(['Pour tous']);
    expect((await visible(manager.session)).map((a) => a.title)).toEqual(['Pour tous']); // le gestionnaire ne voit pas non plus ce qui ne le vise pas
    expect((await managed(manager.session)).announcements.map((a) => a.title).sort()).toEqual(['Pour tous', 'Réservée']);
    const text = JSON.stringify(await visible(targeted.session));
    expect(text).not.toContain(R.TARGET); // la liste des rôles visés n'est jamais exposée aux simples lecteurs
    const seen = await visible(targeted.session);
    expect(seen.find((a) => a.title === 'Réservée')?.targeted).toBe(true); // seul le FAIT d'être réservée est indiqué
    expect(seen.find((a) => a.title === 'Pour tous')?.targeted).toBe(false);
    expect(text).not.toContain(open.id.length ? '"version"' : '');
    expect(secret.roles).toEqual([{ id: R.TARGET, name: 'Rôle 09', missing: false }]);
  });

  it('retirer le rôle visé en cours de session masque l’annonce à la requête suivante ; l’ajouter la révèle', async () => {
    const manager = await member(env, 'gestionnaire', [R.ANN_MANAGE]);
    const reader = await member(env, 'lecteur', [R.ANN_VIEW, R.TARGET]);
    await mk(manager.session, { title: 'Réservée', roleIds: [R.TARGET] });
    expect(await visible(reader.session)).toHaveLength(1);
    env.fake.members.get(reader.id)!.roles = [R.ANN_VIEW];
    env.advance(61_000);
    expect(await visible(reader.session)).toHaveLength(0);
    env.fake.members.get(reader.id)!.roles = [R.ANN_VIEW, R.TARGET];
    env.advance(61_000);
    expect(await visible(reader.session)).toHaveLength(1);
  });

  it('un rôle visé inconnu du serveur est refusé (422) ; un rôle supprimé ensuite rend l’annonce invisible aux membres mais visible en gestion', async () => {
    const manager = await member(env, 'gestionnaire', [R.ANN_MANAGE]);
    const reader = await member(env, 'lecteur', [R.ANN_VIEW, R.TARGET]);
    expect((await create(manager.session, { title: 'x', content: 'y', importance: 'INFO', roleIds: ['999999999999999999'] })).status).toBe(
      422,
    );
    const a = await mk(manager.session, { roleIds: [R.TARGET] });
    await env.deps.prisma.discordRole.update({ where: { id: R.TARGET }, data: { deletedAt: new Date() } });
    env.fake.members.get(reader.id)!.roles = [R.ANN_VIEW];
    env.advance(61_000);
    expect(await visible(reader.session)).toHaveLength(0);
    const m = (await managed(manager.session)).announcements.find((x) => x.id === a.id)!;
    expect(m.roles[0]).toMatchObject({ missing: true, name: 'Rôle supprimé' });
  });
});

describe('annonces — calendrier, archivage, concurrence', () => {
  it('programmée, expirée et archivée ne sont pas visibles des membres ; les états sont calculés à la lecture', async () => {
    const manager = await member(env, 'gestionnaire', [R.ANN_MANAGE]);
    await mk(manager.session, { title: 'Active' });
    await mk(manager.session, { title: 'Programmée', publishAt: iso(3_600_000) });
    await mk(manager.session, { title: 'Bientôt expirée', expiresAt: iso(60_000) });
    const toArchive = await mk(manager.session, { title: 'Archivée' });
    expect((await archive(manager.session, toArchive.id, { expectedVersion: 1, archived: true })).status).toBe(200);
    expect((await visible(manager.session)).map((a) => a.title).sort()).toEqual(['Active', 'Bientôt expirée']);
    env.advance(120_000);
    expect((await visible(manager.session)).map((a) => a.title)).toEqual(['Active']);
    env.advance(3_600_000);
    expect((await visible(manager.session)).map((a) => a.title).sort()).toEqual(['Active', 'Programmée']);
    const st = Object.fromEntries((await managed(manager.session)).announcements.map((a) => [a.title, a.status]));
    expect(st).toEqual({ Active: 'active', Programmée: 'active', 'Bientôt expirée': 'expired', Archivée: 'archived' });
    expect((await managed(manager.session, '?status=archived')).total).toBe(1);
  });

  it('épinglées en premier, puis par date de publication décroissante', async () => {
    const m = await member(env, 'gestionnaire', [R.ANN_MANAGE]);
    await mk(m.session, { title: 'Ancienne', publishAt: iso(-7_200_000) });
    await mk(m.session, { title: 'Récente', publishAt: iso(-60_000) });
    await mk(m.session, { title: 'Épinglée ancienne', pinned: true, publishAt: iso(-86_400_000) });
    expect((await visible(m.session)).map((a) => a.title)).toEqual(['Épinglée ancienne', 'Récente', 'Ancienne']);
  });

  it('dates incohérentes refusées (expiration passée ou avant la publication)', async () => {
    const m = await member(env, 'gestionnaire', [R.ANN_MANAGE]);
    const base = { title: 'x', content: 'y', importance: 'INFO' };
    expect((await create(m.session, { ...base, expiresAt: iso(-1000) })).status).toBe(422);
    expect((await create(m.session, { ...base, publishAt: iso(7_200_000), expiresAt: iso(3_600_000) })).status).toBe(422);
    expect((await create(m.session, { ...base, publishAt: iso(10 * 365 * 86_400_000) })).status).toBe(422);
  });

  it('modification avec version : une version périmée est refusée (409) avec l’état courant, rien n’est écrasé', async () => {
    const m = await member(env, 'gestionnaire', [R.ANN_MANAGE]);
    const a = await mk(m.session, { title: 'V1' });
    const ok = await update(m.session, a.id, { expectedVersion: 1, title: 'V2' });
    expect(ok.status).toBe(200);
    expect((await json<{ announcement: Ann }>(ok)).announcement.version).toBe(2);
    const stale = await update(m.session, a.id, { expectedVersion: 1, title: 'Écrasement' });
    expect(stale.status).toBe(409);
    const body = await json<{ erreur: string; current: Ann }>(stale);
    expect(body.erreur).toBe('conflit_version');
    expect(body.current).toMatchObject({ title: 'V2', version: 2 });
    expect((await env.deps.prisma.announcement.findUniqueOrThrow({ where: { id: a.id } })).title).toBe('V2');
  });

  it('deux modifications SIMULTANÉES de la même version : une seule réussit, l’autre est un conflit', async () => {
    const m = await member(env, 'gestionnaire', [R.ANN_MANAGE]);
    const a = await mk(m.session, { title: 'Base' });
    const [r1, r2, r3] = await Promise.all(['A', 'B', 'C'].map((t) => update(m.session, a.id, { expectedVersion: 1, title: t })));
    expect([r1, r2, r3].map((r) => r!.status).sort()).toEqual([200, 409, 409]);
    const row = await env.deps.prisma.announcement.findUniqueOrThrow({ where: { id: a.id } });
    expect(row.version).toBe(2);
    expect(['A', 'B', 'C']).toContain(row.title);
  });

  it('archiver puis restaurer ; une annonce archivée ne se modifie pas ; archivage concurrent = un seul gagnant', async () => {
    const m = await member(env, 'gestionnaire', [R.ANN_MANAGE]);
    const a = await mk(m.session);
    const [x, y] = await Promise.all([1, 2].map(() => archive(m.session, a.id, { expectedVersion: 1, archived: true })));
    expect([x!.status, y!.status].sort()).toEqual([200, 409]);
    expect((await update(m.session, a.id, { expectedVersion: 2, title: 'non' })).status).toBe(409);
    const back = await archive(m.session, a.id, { expectedVersion: 2, archived: false });
    expect((await json<{ announcement: Ann }>(back)).announcement.status).toBe('active');
    expect(await visible(m.session)).toHaveLength(1);
    // jamais supprimée
    expect(await env.deps.prisma.announcement.count()).toBe(1);
  });

  it('modifier les rôles visés remplace le ciblage ; un tableau vide revient à « tous »', async () => {
    const m = await member(env, 'gestionnaire', [R.ANN_MANAGE]);
    const a = await mk(m.session, { roleIds: [R.TARGET] });
    const u = await json<{ announcement: Ann }>(await update(m.session, a.id, { expectedVersion: 1, roleIds: [] }));
    expect(u.announcement.roles).toEqual([]);
    expect(await visible(m.session)).toHaveLength(1);
  });
});

describe('annonces du site uniquement — aucune écriture vers Discord, journalisées', () => {
  it('créer, modifier et archiver (sans demande Discord) ne déclenchent AUCUNE écriture vers Discord', async () => {
    const m = await member(env, 'gestionnaire', [R.ANN_MANAGE]);
    const before = env.fake.calls.length;
    const a = await mk(m.session);
    await update(m.session, a.id, { expectedVersion: 1, title: 'Autre' });
    await archive(m.session, a.id, { expectedVersion: 2, archived: true });
    const writes = env.fake.calls.slice(before).filter((c) => c.method !== 'GET');
    expect(writes).toEqual([]);
    expect(env.fake.calls.slice(before).some((c) => /channels|webhooks|messages/.test(c.path))).toBe(false);
  });

  it('les actions sont inscrites au journal d’audit (sans le contenu de l’annonce)', async () => {
    const m = await member(env, 'gestionnaire', [R.ANN_MANAGE]);
    const a = await mk(m.session, { title: 'Titre confidentiel', content: 'Corps confidentiel' });
    await update(m.session, a.id, { expectedVersion: 1, pinned: true });
    await archive(m.session, a.id, { expectedVersion: 2, archived: true });
    const actions = (await env.deps.prisma.auditLog.findMany({ where: { targetType: 'announcement' }, orderBy: { createdAt: 'asc' } })).map(
      (e) => e.action,
    );
    expect(actions).toEqual(['announcement.created', 'announcement.updated', 'announcement.archived']);
    expect(JSON.stringify(await env.deps.prisma.auditLog.findMany())).not.toContain('confidentiel');
  });

  it('retrait du droit de création pendant la session : refus immédiat ; Discord injoignable : 503, rien d’écrit', async () => {
    const m = await member(env, 'gestionnaire', [R.ANN_MANAGE]);
    env.fake.down = true;
    env.advance(11_000);
    expect((await create(m.session, { title: 'x', content: 'y', importance: 'INFO' })).status).toBe(503);
    env.fake.down = false;
    env.fake.members.get(m.id)!.roles = [R.ANN_VIEW];
    env.advance(11_000);
    expect((await create(m.session, { title: 'x', content: 'y', importance: 'INFO' })).status).toBe(403);
    expect(await env.deps.prisma.announcement.count()).toBe(0);
  });

  it('le texte est conservé comme du texte (aucun HTML interprété) ; le titre refuse les caractères trompeurs, le contenu est nettoyé', async () => {
    const m = await member(env, 'gestionnaire', [R.ANN_MANAGE]);
    expect((await create(m.session, { title: 'Titre\u202Einversé', content: 'x', importance: 'INFO' })).status).toBe(422);
    const a = await mk(m.session, { title: '<img src=x onerror=alert(1)>', content: '<script>alert(1)</script>\u200B\u202E' });
    expect(a.title).toBe('<img src=x onerror=alert(1)>');
    const row = await env.deps.prisma.announcement.findUniqueOrThrow({ where: { id: a.id } });
    expect(row.content).toBe('<script>alert(1)</script>');
  });
});
