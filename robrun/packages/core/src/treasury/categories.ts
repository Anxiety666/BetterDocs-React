import { Prisma, type PrismaClient } from '@robrun/db';
import { writeAudit } from '../audit';
import { cleanText, hasForbiddenChars } from '../text';
import { CATEGORY_NAME_MAX, CATEGORY_NAME_MIN, DEFAULT_TREASURY_CATEGORIES, categoryKey, type TreasuryDirectionName } from './constants';

export interface TreasuryActor {
  discordId: string;
  username: string;
  ip?: string | null;
  /** Canal de l'action quand ce n'est pas le site (tracé dans le journal d'audit). */
  via?: 'discord';
}

export interface CategoryDto {
  id: string;
  name: string;
  direction: TreasuryDirectionName;
  active: boolean;
  isDefault: boolean;
  sortOrder: number;
}

const toDto = (c: {
  id: string;
  name: string;
  direction: TreasuryDirectionName;
  active: boolean;
  isDefault: boolean;
  sortOrder: number;
}): CategoryDto => ({
  id: c.id,
  name: c.name,
  direction: c.direction,
  active: c.active,
  isDefault: c.isDefault,
  sortOrder: c.sortOrder,
});

export function validateCategoryName(raw: unknown): { ok: true; name: string } | { ok: false; message: string } {
  if (typeof raw !== 'string') return { ok: false, message: 'Le nom de la catégorie est obligatoire.' };
  if (hasForbiddenChars(raw)) return { ok: false, message: 'Le nom contient des caractères interdits (invisibles ou de contrôle).' };
  const name = cleanText(raw, { multiline: false });
  if (name.length < CATEGORY_NAME_MIN || name.length > CATEGORY_NAME_MAX)
    return { ok: false, message: `Le nom doit comporter de ${CATEGORY_NAME_MIN} à ${CATEGORY_NAME_MAX} caractères.` };
  return { ok: true, name };
}

/** Catégories (par défaut : seulement les actives), dans l'ordre d'affichage. */
export async function listCategories(
  prisma: PrismaClient,
  opts: { includeInactive?: boolean; direction?: TreasuryDirectionName } = {},
): Promise<CategoryDto[]> {
  const rows = await prisma.treasuryCategory.findMany({
    where: { ...(opts.includeInactive ? {} : { active: true }), ...(opts.direction ? { direction: opts.direction } : {}) },
    orderBy: [{ direction: 'asc' }, { sortOrder: 'asc' }, { name: 'asc' }],
  });
  return rows.map(toDto);
}

export type CategoryResult =
  { ok: true; category: CategoryDto } | { ok: false; code: 'invalid'; message: string } | { ok: false; code: 'duplicate' | 'not_found' };

const isUnique = (e: unknown) => e instanceof Prisma.PrismaClientKnownRequestError && e.code === 'P2002';

/** Crée une catégorie (autorité de la caisse). Un nom est unique par sens, sans tenir compte des accents ni de la casse. */
export async function createCategory(
  prisma: PrismaClient,
  p: { actor: TreasuryActor; name: unknown; direction: TreasuryDirectionName; now: Date },
): Promise<CategoryResult> {
  const name = validateCategoryName(p.name);
  if (!name.ok) return { ok: false, code: 'invalid', message: name.message };
  try {
    return await prisma.$transaction(async (tx) => {
      const last = await tx.treasuryCategory.aggregate({ where: { direction: p.direction }, _max: { sortOrder: true } });
      const row = await tx.treasuryCategory.create({
        data: {
          name: name.name,
          nameKey: categoryKey(name.name),
          direction: p.direction,
          sortOrder: Math.min((last._max.sortOrder ?? 0) + 10, 80),
          createdBy: p.actor.discordId,
          updatedBy: p.actor.discordId,
          createdAt: p.now,
          updatedAt: p.now,
        },
      });
      await writeAudit(tx, {
        category: 'SYSTEM',
        action: 'treasury.category_created',
        actorDiscordId: p.actor.discordId,
        actorName: p.actor.username,
        targetType: 'treasury_category',
        targetId: row.id,
        details: { direction: p.direction },
        ip: p.actor.ip ?? null,
      });
      return { ok: true, category: toDto(row) } as const;
    });
  } catch (e) {
    if (isUnique(e)) return { ok: false, code: 'duplicate' };
    throw e;
  }
}

/** Renomme et/ou active/désactive une catégorie. Les opérations déjà enregistrées gardent leur catégorie (rien n'est supprimé). */
export async function updateCategory(
  prisma: PrismaClient,
  p: { actor: TreasuryActor; id: string; name?: unknown; active?: boolean | undefined; now: Date },
): Promise<CategoryResult> {
  let nextName: string | undefined;
  if (p.name !== undefined) {
    const n = validateCategoryName(p.name);
    if (!n.ok) return { ok: false, code: 'invalid', message: n.message };
    nextName = n.name;
  }
  try {
    return await prisma.$transaction(async (tx) => {
      const row = await tx.treasuryCategory.findUnique({ where: { id: p.id } });
      if (!row) return { ok: false, code: 'not_found' } as const;
      const fields: string[] = [];
      if (nextName !== undefined && nextName !== row.name) fields.push('name');
      if (p.active !== undefined && p.active !== row.active) fields.push('active');
      if (fields.length === 0) return { ok: true, category: toDto(row) } as const;
      const updated = await tx.treasuryCategory.update({
        where: { id: row.id },
        data: {
          ...(fields.includes('name') && nextName !== undefined ? { name: nextName, nameKey: categoryKey(nextName) } : {}),
          ...(fields.includes('active') ? { active: p.active === true } : {}),
          updatedAt: p.now,
          updatedBy: p.actor.discordId,
        },
      });
      await writeAudit(tx, {
        category: 'SYSTEM',
        action: 'treasury.category_updated',
        actorDiscordId: p.actor.discordId,
        actorName: p.actor.username,
        targetType: 'treasury_category',
        targetId: row.id,
        details: { fields },
        ip: p.actor.ip ?? null,
      });
      return { ok: true, category: toDto(updated) } as const;
    });
  } catch (e) {
    if (isUnique(e)) return { ok: false, code: 'duplicate' };
    throw e;
  }
}

/** Réinstalle les catégories par défaut manquantes (idempotent, ne modifie jamais une catégorie existante). Utile en test et après un import. */
export async function ensureDefaultCategories(prisma: PrismaClient): Promise<void> {
  for (const c of DEFAULT_TREASURY_CATEGORIES) {
    await prisma.treasuryCategory.upsert({
      where: { direction_nameKey: { direction: c.direction, nameKey: categoryKey(c.name) } },
      create: { id: c.id, name: c.name, nameKey: categoryKey(c.name), direction: c.direction, sortOrder: c.sortOrder, isDefault: true },
      update: {},
    });
  }
}
