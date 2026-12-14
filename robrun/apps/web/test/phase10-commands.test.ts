import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { COMMAND_NAMES, DENIAL_MESSAGES, getCommandSpec, recordServersPage, serversKey, serversPageSchema } from '@robrun/core';
import { person, setupCommands, slash, RECRUE, type Ctx } from './phase4-helpers';

/**
 * PHASE 10 — commandes /serveurs /wipe /joueurs /actualites. Faux Discord + vrai PostgreSQL ; `fetch` global neutralisé : AUCUN appel réseau réel.
 */
const R_INTEL = '740000000000000001';
const HOUR = 3_600_000;
const DAY = 86_400_000;
let c: Ctx;
let reader: { id: string };
const nowMs = () => c.env.deps.now().getTime();
const db = () => c.env.deps.prisma;

async function seedCache(key: string, provider: string, payload: unknown, ageMs = 0) {
  const at = new Date(nowMs() - ageMs);
  await db()
    .$executeRaw`INSERT INTO "IntelCache" ("key","provider","payload","fetchedAt","attemptAt") VALUES (${key}, ${provider}, ${JSON.stringify(payload)}::jsonb, ${at}, ${at})
    ON CONFLICT ("key") DO UPDATE SET "payload" = EXCLUDED."payload", "fetchedAt" = EXCLUDED."fetchedAt"`;
}
const page = (o: { region?: string; servers?: unknown[]; closed?: unknown[] } = {}) => ({
  updatedAt: nowMs(),
  type: 'first-timers',
  types: [{ id: 'first-timers', name: 'First-timers', count: 2 }],
  regions: [
    { id: 'eu', name: 'Europe', count: 381, nextScheduledTs: nowMs() + 6 * HOUR },
    { id: 'na', name: 'North America', count: 133, nextScheduledTs: null },
  ],
  region: {
    id: o.region ?? 'eu',
    name: 'Europe',
    fetchedAt: nowMs(),
    unavailable: false,
    nextScheduledTs: null,
    trackedSince: nowMs() - 30 * DAY,
    closed: o.closed ?? [],
  },
  servers: o.servers ?? [],
  total: 2,
  page: 1,
  pages: 1,
  pageSize: 25,
  maintenance: { active: false },
});
const server = (id: number, name: string, startedHoursAgo: number) => ({
  id,
  name,
  occupancy: 1,
  startTs: nowMs() - startedHoursAgo * HOUR,
  scheduled: false,
  peak: 0,
  wipes: 0,
});
const closed = (id: number, alive: number, endedAgo: number) => ({
  id,
  name: `F${id}`,
  startTs: nowMs() - (alive + endedAgo) * DAY,
  lastSeen: nowMs() - endedAgo * DAY,
  peak: 1,
});

beforeEach(async () => {
  vi.stubGlobal(
    'fetch',
    vi.fn(() => Promise.resolve(new Response('', { status: 503 }))),
  );
  c = await setupCommands();
  c.env.fake.addRole(R_INTEL, 'Joueur', 15);
  await db().discordRole.create({ data: { id: R_INTEL, name: 'Joueur', position: 15 } });
  await db().rolePermission.create({ data: { roleId: R_INTEL, permission: 'intel.view' } });
  reader = await person(c, 'lecteur', [R_INTEL]);
});
afterEach(() => vi.unstubAllGlobals());

const run = (name: string, opts: Record<string, string | number | boolean> = {}, who = reader.id) => slash(c, name, who, opts);

describe('10 — commandes slash de renseignements', () => {
  it('les commandes existantes ne changent pas : mêmes noms, même ordre ; quatre de la phase 10 à la suite', () => {
    expect(COMMAND_NAMES.slice(0, 11)).toEqual([
      'profil',
      'rapporte',
      'depense',
      'classement',
      'finances',
      'historique',
      'site',
      'aide',
      'banque',
      'recette',
      'decaissement',
    ]);
    expect(COMMAND_NAMES.slice(11, 15)).toEqual(['serveurs', 'wipe', 'joueurs', 'actualites']);
    for (const n of COMMAND_NAMES.slice(11, 15)) {
      const s = getCommandSpec(n)!;
      expect(s.required).toEqual(['intel.view']);
      expect(s.writes).toBe(false);
    }
  });

  it('refus sans intel.view (ex. Recrue) ; réponses toujours privées', async () => {
    const recrue = await person(c, 'recrue', [RECRUE]);
    for (const n of ['serveurs', 'wipe', 'joueurs', 'actualites']) {
      const d = await run(n, {}, recrue.id);
      expect(d.text, n).toContain(DENIAL_MESSAGES.forbidden);
    }
    for (const n of ['serveurs', 'wipe', 'joueurs', 'actualites']) {
      const ok = await run(n);
      expect(ok.deferred).toBe(1);
      expect(ok.follows).toHaveLength(0);
      expect(ok.text).not.toContain(DENIAL_MESSAGES.forbidden);
    }
  });

  it('/joueurs : valeur, tendance, source et date ; donnée périmée dite clairement', async () => {
    await seedCache('steam:players', 'steam', { count: 234705 });
    const fresh = await run('joueurs');
    expect(fresh.text).toContain('234');
    expect(fresh.text).toMatch(/Steam/);
    expect(fresh.text).toMatch(/actualisé le/);
    await seedCache('steam:players', 'steam', { count: 234705 }, 6 * HOUR);
    await db()
      .$executeRaw`UPDATE "IntelCache" SET "retryAfter" = now() + interval '1 hour', "lastError" = 'unavailable' WHERE "key" = 'steam:players'`;
    const stale = await run('joueurs');
    expect(stale.text).toMatch(/périmée/);
  });

  it('/joueurs sans aucune donnée : « indisponible », rien d’inventé', async () => {
    const d = await run('joueurs');
    expect(d.text).toMatch(/indisponibles?/);
    expect(d.text).not.toContain('Connectés sur Steam');
  });

  it('/serveurs : nombre par région, derniers serveurs ouverts, filtre de région, noms neutralisés', async () => {
    await seedCache(serversKey('eu', 'first-timers', 1), 'metaforge', page({ servers: [server(1, '@everyone Rocas', 2)] }));
    await recordServersPage(
      db(),
      serversPageSchema.parse(page({ servers: [server(1, '@everyone Rocas', 2), server(2, 'Pine Valley', 3)] })),
      c.env.deps.now(),
    );
    await recordServersPage(
      db(),
      serversPageSchema.parse(page({ region: 'na', servers: [server(3, 'Frosty Laguna', 1)] })),
      c.env.deps.now(),
    );
    const all = await run('serveurs');
    expect(all.text).toContain('Pine Valley');
    expect(all.text).toContain('Frosty Laguna');
    expect(all.text).toContain('381');
    expect(all.text).not.toContain('@everyone Rocas'); // arobase neutralisé
    const na = await run('serveurs', { region: 'na' });
    expect(na.text).toContain('Frosty Laguna');
    expect(na.text).not.toContain('Pine Valley');
    const bad = await run('serveurs', { region: 'zz' });
    expect(bad.text).toContain('Pine Valley'); // valeur hors liste = ignorée (jamais transmise telle quelle)
  });

  it('/wipe : sans serveur du clan ; avec estimation (dite estimation) ; fermé = aucune remise à zéro', async () => {
    expect((await run('wipe')).text).toMatch(/Aucun serveur n’est choisi comme serveur du clan/);
    await recordServersPage(
      db(),
      serversPageSchema.parse(
        page({ servers: [server(100, 'Lone Springs', 6.5 * 24)], closed: [10, 11, 12, 13, 14, 15].map((i) => closed(i, 7, i)) }),
      ),
      c.env.deps.now(),
    );
    await db().clanServer.create({
      data: {
        region: 'eu',
        serverId: 100,
        serverName: 'Lone Springs',
        type: 'first-timers',
        startedAt: new Date(nowMs() - 6.5 * DAY),
        sessionId: (await db().gameSession.findFirstOrThrow({ where: { status: 'ACTIVE' } })).id,
        selectedAt: c.env.deps.now(),
      },
    });
    const est = await run('wipe');
    expect(est.text).toMatch(/ESTIMÉ/);
    expect(est.text).toMatch(/Estimation/);
    expect(est.text).toMatch(/pas une date annoncée/);
    await db().clanServer.update({ where: { id: 'clan' }, data: { closedDetectedAt: c.env.deps.now() } });
    const closedOne = await run('wipe');
    expect(closedOne.text).toMatch(/fermé/);
    expect(closedOne.text).toMatch(/Aucune remise à zéro financière/);
    expect(await db().wipeRequest.count()).toBe(0);
  });

  it('/actualites : titre, résumé en texte brut, lien vers la publication originale, nombre borné', async () => {
    const items = Array.from({ length: 5 }, (_, i) => ({
      id: `n${i}`,
      title: `Annonce ${i}`,
      url: `https://steam.example/n${i}`,
      external: false,
      author: 'dev',
      feed: '',
      at: nowMs() - i * HOUR,
      summary: 'Correctifs',
      isUpdate: i === 0,
    }));
    await seedCache('steam:news', 'steam', items);
    const three = await run('actualites');
    expect((three.text.match(/Publication originale/g) ?? []).length).toBe(3);
    expect(three.text).toContain('https://steam.example/n0');
    const one = await run('actualites', { nombre: 1 });
    expect((one.text.match(/Publication originale/g) ?? []).length).toBe(1);
    const tooMany = await run('actualites', { nombre: 99 });
    expect((tooMany.text.match(/Publication originale/g) ?? []).length).toBe(3);
  });
});
