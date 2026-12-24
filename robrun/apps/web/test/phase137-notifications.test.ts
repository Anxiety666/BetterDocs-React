import { beforeEach, describe, expect, it } from 'vitest';
import { notifications as nt, resetLocalRateLimits } from '@robrun/core';
import {
  handleNotificationPrefsGet,
  handleNotificationPrefsSave,
  handleNotificationsCount,
  handleNotificationsDelete,
  handleNotificationsList,
  handleNotificationsRead,
} from '@/server/handlers/notifications';
import { testPrisma } from '../../../test-support/db';
import { call, json, member, R, request, setupPhase2, type Env, type LoginResult } from './phase2-helpers';

/** 13.7 — centre de notifications : isolement par membre, doublons, regroupement, préférences, horaires silencieux, aucun envoi externe. */
let env: Env;
const db = () => env.deps.prisma;

beforeEach(async () => {
  resetLocalRateLimits();
  env = await setupPhase2();
  // Remise à zéro : TRUNCATE n'est pas accordé au rôle restreint de l'application (CI), on passe par le propriétaire de test.
  await testPrisma().$executeRawUnsafe('TRUNCATE "UserNotification","NotificationPrefs","RateLimitBucket" CASCADE');
});

const Rq = (path: string, s: LoginResult | null, method = 'GET', body?: unknown, extra: Parameters<typeof request>[1] = {}) =>
  request(path, {
    method,
    ...(s ? (method === 'GET' ? { cookie: s.cookie! } : call(s)) : {}),
    ...(body !== undefined ? { body } : {}),
    ...extra,
  });

/** `member()` renvoie l'identifiant Discord ; les notifications sont liées à `User.id`. */
const uid = async (m: { id: string }) => (await db().user.findUniqueOrThrow({ where: { discordId: m.id }, select: { id: true } })).id;

interface Item {
  id: string;
  read: boolean;
  count: number;
  title: string;
  category: string;
}
interface List {
  items: Item[];
  unread: number;
  byCategory: Record<string, number>;
}
const base = { category: 'EVENTS' as const, title: 'Une opération s’ouvre', href: '/commandement', dedupeKey: 'k1' };

describe('accès', () => {
  it('401 sans session, 403 sans dashboard.view', async () => {
    const nobody = await member(env, 'nobody', [R.VIEW]);
    expect((await handleNotificationsList(env.deps, Rq('/api/notifications', null))).status).toBe(401);
    expect((await handleNotificationsList(env.deps, Rq('/api/notifications', nobody.session))).status).toBe(403);
    expect((await handleNotificationsCount(env.deps, Rq('/api/notifications/count', nobody.session))).status).toBe(403);
  });
  it('les écritures exigent le jeton CSRF et la bonne origine', async () => {
    const m = await member(env, 'a1', [R.PROFILE]);
    const post = (extra: Parameters<typeof request>[1]) =>
      handleNotificationsRead(env.deps, Rq('/api/notifications/read', m.session, 'POST', { all: true }, extra));
    expect((await post({ csrf: 'faux' })).status).toBe(403);
    expect((await post({ origin: 'https://evil.example' })).status).toBe(403);
    expect((await post({})).status).toBe(200);
  });
});

describe('création, doublons, regroupement', () => {
  it('même clé = un seul enregistrement ; texte nettoyé ; lien externe refusé', async () => {
    const m = await member(env, 'b1', [R.PROFILE]);
    expect((await nt.notify(db(), { userId: await uid(m), ...base })).status).toBe('created');
    expect((await nt.notify(db(), { userId: await uid(m), ...base })).status).toBe('duplicate');
    expect(await db().userNotification.count({ where: { userId: await uid(m) } })).toBe(1);
    await expect(nt.notify(db(), { userId: await uid(m), ...base, dedupeKey: 'k2', href: 'https://evil.example' })).rejects.toThrow();
    await expect(nt.notify(db(), { userId: await uid(m), ...base, dedupeKey: 'k3', href: '//evil.example' })).rejects.toThrow();
    await nt.notify(db(), { userId: await uid(m), ...base, dedupeKey: 'k4', title: 'Bon\u202Ejour\u0000 !' });
    expect((await db().userNotification.findFirst({ where: { dedupeKey: 'k4' } }))!.title).toBe('Bon jour !');
  });
  it('les notifications similaires non lues sont regroupées avec un compteur', async () => {
    const m = await member(env, 'b2', [R.PROFILE]);
    for (let i = 0; i < 3; i++) await nt.notify(db(), { userId: await uid(m), ...base, dedupeKey: `g${i}`, groupKey: 'ops' });
    const list = await json<List>(await handleNotificationsList(env.deps, Rq('/api/notifications', m.session)));
    expect(list.items).toHaveLength(1);
    expect(list.items[0]!.count).toBe(3);
    expect(list.unread).toBe(1);
    // une fois lue, la suivante repart d'une nouvelle ligne
    await nt.markRead(db(), await uid(m), list.items[0]!.id);
    await nt.notify(db(), { userId: await uid(m), ...base, dedupeKey: 'g9', groupKey: 'ops' });
    expect(await db().userNotification.count({ where: { userId: await uid(m) } })).toBe(2);
  });
  it('doublons simultanés : une seule ligne', async () => {
    const m = await member(env, 'b3', [R.PROFILE]);
    const userId = await uid(m);
    const r = await Promise.all(Array.from({ length: 8 }, () => nt.notify(db(), { userId, ...base, dedupeKey: 'race' })));
    expect(r.filter((x) => x.status === 'created')).toHaveLength(1);
    expect(await db().userNotification.count({ where: { userId } })).toBe(1);
  });
});

describe('lecture, filtres, isolement', () => {
  it('filtre par catégorie / non lues, marquage individuel et global, suppression', async () => {
    const m = await member(env, 'c1', [R.PROFILE]);
    await nt.notify(db(), { userId: await uid(m), ...base, dedupeKey: 'a' });
    await nt.notify(db(), {
      userId: await uid(m),
      ...base,
      dedupeKey: 'b',
      category: 'PROGRESSION',
      title: 'Niveau suivant',
      priority: 'HIGH',
    });
    const get = async (qs: string) => json<List>(await handleNotificationsList(env.deps, Rq(`/api/notifications${qs}`, m.session)));
    expect((await get('?categorie=PROGRESSION')).items).toHaveLength(1);
    expect((await get('')).byCategory).toMatchObject({ EVENTS: 1, PROGRESSION: 1 });
    expect((await handleNotificationsList(env.deps, Rq('/api/notifications?categorie=XX', m.session))).status).toBe(422);
    const first = (await get('?categorie=EVENTS')).items[0]!;
    const mark = (body: unknown) => handleNotificationsRead(env.deps, Rq('/api/notifications/read', m.session, 'POST', body));
    expect((await mark({ id: first.id })).status).toBe(200);
    expect((await get('?nonlues=1')).items).toHaveLength(1);
    expect((await mark({})).status).toBe(400);
    expect((await mark({ all: true })).status).toBe(200);
    expect((await get('')).unread).toBe(0);
    const del = (id: string) => handleNotificationsDelete(env.deps, Rq('/api/notifications/delete', m.session, 'POST', { id }));
    expect((await del(first.id)).status).toBe(200);
    expect((await del(first.id)).status).toBe(404);
  });
  it('un membre ne voit, ne lit ni ne supprime les notifications d’un autre', async () => {
    const a = await member(env, 'd1', [R.PROFILE]);
    const b = await member(env, 'd2', [R.PROFILE]);
    await nt.notify(db(), { userId: await uid(a), ...base });
    const id = (await db().userNotification.findFirst({ where: { userId: await uid(a) } }))!.id;
    const lb = await json<List>(await handleNotificationsList(env.deps, Rq('/api/notifications', b.session)));
    expect(lb.items).toHaveLength(0);
    expect((await handleNotificationsRead(env.deps, Rq('/api/notifications/read', b.session, 'POST', { id }))).status).toBe(404);
    expect((await handleNotificationsDelete(env.deps, Rq('/api/notifications/delete', b.session, 'POST', { id }))).status).toBe(404);
    expect(await db().userNotification.count({ where: { id } })).toBe(1);
    const c = await json<{ unread: number }>(await handleNotificationsCount(env.deps, Rq('/api/notifications/count', b.session)));
    expect(c.unread).toBe(0);
  });
});

describe('préférences et horaires silencieux', () => {
  it('une catégorie coupée ne crée rien ; validation stricte', async () => {
    const m = await member(env, 'e1', [R.PROFILE]);
    const put = (body: unknown) => handleNotificationPrefsSave(env.deps, Rq('/api/notifications/prefs', m.session, 'PUT', body));
    expect((await put({ mutedCategories: ['EVENTS'], quietStart: '22:00', quietEnd: '07:00' })).status).toBe(200);
    expect((await put({ mutedCategories: ['FAUX'], quietStart: null, quietEnd: null })).status).toBe(400);
    expect((await put({ mutedCategories: [], quietStart: '25:00', quietEnd: '07:00' })).status).toBe(422);
    expect((await put({ mutedCategories: [], quietStart: '22:00', quietEnd: null })).status).toBe(422);
    const got = await json<nt.NotificationPrefsDto>(await handleNotificationPrefsGet(env.deps, Rq('/api/notifications/prefs', m.session)));
    expect(got).toEqual({ mutedCategories: ['EVENTS'], quietStart: '22:00', quietEnd: '07:00' });
    expect((await nt.notify(db(), { userId: await uid(m), ...base })).status).toBe('muted');
    expect(await db().userNotification.count({ where: { userId: await uid(m) } })).toBe(0);
  });
  it('plage silencieuse (passe minuit) et porte externe fermée par défaut', () => {
    const prefs = { mutedCategories: [], quietStart: '22:00', quietEnd: '07:00' } as nt.NotificationPrefsDto;
    expect(nt.isQuietNow(prefs, new Date('2027-01-15T23:30:00+01:00'))).toBe(true);
    expect(nt.isQuietNow(prefs, new Date('2027-01-15T03:00:00+01:00'))).toBe(true);
    expect(nt.isQuietNow(prefs, new Date('2027-01-15T12:00:00+01:00'))).toBe(false);
    const noon = new Date('2027-01-15T12:00:00+01:00');
    const night = new Date('2027-01-15T23:30:00+01:00');
    expect(nt.shouldDeliverOutward(prefs, 'EVENTS', 'NORMAL', noon)).toBe(false); // canal non autorisé
    expect(nt.shouldDeliverOutward(prefs, 'EVENTS', 'NORMAL', noon, true)).toBe(true);
    expect(nt.shouldDeliverOutward(prefs, 'EVENTS', 'NORMAL', night, true)).toBe(false);
    expect(nt.shouldDeliverOutward(prefs, 'EVENTS', 'HIGH', night, true)).toBe(true);
    expect(nt.shouldDeliverOutward({ ...prefs, mutedCategories: ['EVENTS'] }, 'EVENTS', 'HIGH', noon, true)).toBe(false);
  });
});
