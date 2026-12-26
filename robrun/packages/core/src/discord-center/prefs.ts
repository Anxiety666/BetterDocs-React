import type { PrismaClient } from '@robrun/db';

/** Favoris et position de lecture de chaque administrateur : identifiants de salons et de messages seulement. */
const SNOWFLAKE = /^\d{17,20}$/;
export const MAX_FAVORITES = 50;
export const MAX_READ_MARKS = 300;

export interface CenterPrefs {
  favorites: string[];
  lastRead: Record<string, string>;
}

type PrefDb = Pick<PrismaClient, 'discordCenterPref'>;

function clean(favorites: unknown, lastRead: unknown): CenterPrefs {
  const fav = Array.isArray(favorites) ? favorites.filter((x): x is string => typeof x === 'string' && SNOWFLAKE.test(x)) : [];
  const read: Record<string, string> = {};
  if (lastRead && typeof lastRead === 'object' && !Array.isArray(lastRead))
    for (const [k, v] of Object.entries(lastRead as Record<string, unknown>))
      if (SNOWFLAKE.test(k) && typeof v === 'string' && SNOWFLAKE.test(v)) read[k] = v;
  return { favorites: [...new Set(fav)].slice(0, MAX_FAVORITES), lastRead: read };
}

export async function getCenterPrefs(prisma: PrefDb, userId: string): Promise<CenterPrefs> {
  const row = await prisma.discordCenterPref.findUnique({ where: { userId } });
  return row ? clean(row.favorites, row.lastRead) : { favorites: [], lastRead: {} };
}

async function write(prisma: PrefDb, userId: string, p: CenterPrefs): Promise<CenterPrefs> {
  // Ne conserve que les plus récentes marques de lecture (identifiants croissants avec le temps).
  const entries = Object.entries(p.lastRead)
    .sort((a, b) => (BigInt(a[1]) < BigInt(b[1]) ? 1 : -1))
    .slice(0, MAX_READ_MARKS);
  const lastRead = Object.fromEntries(entries);
  await prisma.discordCenterPref.upsert({
    where: { userId },
    create: { userId, favorites: p.favorites, lastRead },
    update: { favorites: p.favorites, lastRead },
  });
  return { favorites: p.favorites, lastRead };
}

export async function setCenterFavorite(prisma: PrefDb, userId: string, channelId: string, on: boolean): Promise<CenterPrefs | null> {
  if (!SNOWFLAKE.test(channelId)) return null;
  const cur = await getCenterPrefs(prisma, userId);
  const set = new Set(cur.favorites);
  if (on) set.add(channelId);
  else set.delete(channelId);
  if (set.size > MAX_FAVORITES) return null;
  return write(prisma, userId, { ...cur, favorites: [...set] });
}

/** Marque un salon comme lu jusqu'à `messageId` (ne recule jamais). */
export async function markRead(prisma: PrefDb, userId: string, channelId: string, messageId: string): Promise<CenterPrefs | null> {
  if (!SNOWFLAKE.test(channelId) || !SNOWFLAKE.test(messageId)) return null;
  const cur = await getCenterPrefs(prisma, userId);
  const prev = cur.lastRead[channelId];
  if (prev && BigInt(prev) >= BigInt(messageId)) return cur;
  return write(prisma, userId, { ...cur, lastRead: { ...cur.lastRead, [channelId]: messageId } });
}
