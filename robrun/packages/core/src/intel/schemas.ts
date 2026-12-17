import { z } from 'zod';
import { MAX_PAGES, REGION_RE, SERVER_TYPE_RE } from './constants';

/**
 * Validation stricte des réponses externes : on ne garde QUE les champs documentés utiles (projection), bornés en taille.
 * Une réponse qui ne respecte pas le schéma est ignorée (code `invalid`) ; l'ancienne donnée en cache reste affichée comme périmée.
 */
// Contrôles et caractères de direction (bidi) retirés : un nom de serveur ne doit pas inverser l'affichage.
const invisible = (n: number) =>
  n < 32 ||
  (n >= 127 && n <= 159) ||
  (n >= 0x200b && n <= 0x200f) ||
  (n >= 0x202a && n <= 0x202e) ||
  (n >= 0x2066 && n <= 0x2069) ||
  n === 0xfeff;
const text = (max: number) =>
  z
    .string()
    .max(max * 4)
    .transform((s) =>
      s
        .split('')
        .map((c) => (invisible(c.charCodeAt(0)) ? ' ' : c))
        .join('')
        .trim()
        .slice(0, max),
    );
const int = z.number().int().min(0).max(1e12);
const ts = z.number().int().min(0).max(4e12);
const region = z.string().regex(REGION_RE);
const stype = z.string().regex(SERVER_TYPE_RE);

const serverRow = z.object({
  id: int,
  name: text(60),
  occupancy: z.number().int().min(0).max(10).catch(0),
  startTs: ts.nullable().catch(null),
  scheduled: z.boolean().catch(false),
  peak: int.catch(0),
  wipes: int.catch(0),
});
const closedRow = z.object({ id: int, name: text(60), startTs: ts, lastSeen: ts, peak: int.catch(0) });

export const serversPageSchema = z.object({
  updatedAt: ts,
  type: stype,
  types: z.array(z.object({ id: stype, name: text(40), count: int })).max(12),
  regions: z.array(z.object({ id: region, name: text(40), count: int, nextScheduledTs: ts.nullable().catch(null) })).max(12),
  region: z.object({
    id: region,
    name: text(40),
    fetchedAt: ts,
    unavailable: z.boolean().catch(false),
    nextScheduledTs: ts.nullable().catch(null),
    trackedSince: ts.nullable().catch(null),
    closed: z.array(closedRow).max(200).catch([]),
  }),
  servers: z.array(serverRow).max(100),
  total: int,
  page: z.number().int().min(1).max(MAX_PAGES),
  pages: z.number().int().min(0).max(MAX_PAGES),
  pageSize: z.number().int().min(1).max(100),
  maintenance: z.object({ active: z.boolean().catch(false) }).catch({ active: false }),
});
export type ServersPage = z.infer<typeof serversPageSchema>;

export const steamPlayersSchema = z.object({ response: z.object({ player_count: int, result: z.number().int() }) });

export const steamNewsSchema = z.object({
  appnews: z.object({
    newsitems: z
      .array(
        z.object({
          gid: z.string().max(40),
          title: text(160),
          url: z.string().max(500),
          is_external_url: z.boolean().catch(false),
          author: text(60).catch(''),
          contents: z.string().max(20000).catch(''),
          feedlabel: text(60).catch(''),
          date: ts,
        }),
      )
      .max(50),
  }),
});

const stat = z.tuple([text(40), text(60)]);
export const itemsSchema = z.object({
  categories: z.record(z.string().max(40), text(60)),
  items: z
    .array(
      z.object({
        slug: z.string().regex(/^[A-Za-z0-9][A-Za-z0-9._-]{0,100}$/),
        name: text(80),
        category: z.string().max(40),
        type: text(60).catch(''),
        tier: z.number().int().min(0).max(20).nullable().catch(null),
        icon: z
          .string()
          .regex(/^[a-z0-9][a-z0-9_.-]{0,80}$/)
          .nullable()
          .catch(null),
        rarity: z.number().int().min(0).max(20).nullable().catch(null),
        text: text(300).catch(''),
        size: text(20).nullable().catch(null),
        sell: int.nullable().catch(null),
        buy: int.nullable().catch(null),
        stats: z.array(stat).max(24).catch([]),
      }),
    )
    .max(2000),
});

const weapon = z.object({
  slug: z.string().regex(/^[A-Za-z0-9][A-Za-z0-9._-]{0,100}$/),
  name: text(80),
  type: text(60),
  tier: z.number().int().min(0).max(20).nullable().catch(null),
  rarity: z.number().int().min(0).max(20).nullable().catch(null),
  magazine: int.catch(0),
  automatic: z.boolean().catch(false),
  damage: z.number().min(0).max(100000).catch(0),
  fullRange: z.number().min(0).max(100000).catch(0),
  head: z.number().min(0).max(100).catch(1),
  cooldownMs: z.number().min(0).max(100000).catch(0),
  reloadMs: z.number().min(0).max(100000).catch(0),
  pellets: z.number().int().min(1).max(100).catch(1),
});
export const weaponsSchema = z.object({
  weapons: z.array(weapon).max(500),
  armor: z
    .array(
      z.object({
        id: z.string().max(60),
        name: text(80),
        capacity: z.number().min(0).max(1000).catch(0),
        resist: z.number().min(0).max(100).catch(0),
      }),
    )
    .max(200)
    .catch([]),
});

const named = z.object({ name: text(80) });
export const heistsSchema = z.object({
  heists: z
    .array(
      z.object({
        slug: z.string().regex(/^[A-Za-z0-9][A-Za-z0-9._-]{0,100}$/),
        name: text(80),
        type: text(40).catch(''),
        description: text(400).catch(''),
        security: z.object({ cameras: int.catch(0), alarms: int.catch(0) }).catch({ cameras: 0, alarms: 0 }),
        guaranteed: z
          .object({ cash: z.tuple([int, int]).catch([0, 0]), value: z.tuple([int, int]).catch([0, 0]) })
          .catch({ cash: [0, 0], value: [0, 0] }),
        possible: z.array(named).max(60).catch([]),
        bestFind: named.nullable().catch(null),
        potential: int.nullable().catch(null),
        openSeconds: int.nullable().catch(null),
        gear: z
          .array(z.object({ name: text(80), role: text(30).catch('') }))
          .max(20)
          .catch([]),
      }),
    )
    .max(200),
});

export const historySchema = z.object({
  id: int,
  points: z.array(z.object({ ts: ts, population: int })).max(2000),
});
