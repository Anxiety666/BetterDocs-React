import type { PrismaClient } from '@robrun/db';
import { levelBand, levelEmblemId } from '../progression/curve';
import { loadConfig } from '../progression/engine';
import { getPlayerCard, userState, type TrophyDto } from '../progression/service';
import { avatarUrl } from '../discord/snowflake';
import { appearanceFor } from './service';
import type { CosmeticView } from './view';

/**
 * Carte de joueur EXPORTABLE (phase 13.5.1). Une image partagée sort du site : elle est donc toujours calculée sur la vue PUBLIQUE
 * (jamais d'expérience, de titre ni de trophée dérivés des finances, même pour le membre qui exporte sa propre carte), uniquement pour
 * le membre lui-même, avec des options qu'il choisit (rien d'optionnel n'est inclus par défaut en dehors du nom, du niveau et du cadre).
 */
export interface ExportOptions {
  avatar: boolean;
  banner: boolean;
  title: boolean;
  specialties: boolean;
  trophies: boolean;
  /** La devise (texte libre) n'est jamais incluse par défaut. */
  bio: boolean;
}
export const DEFAULT_EXPORT_OPTIONS: ExportOptions = {
  avatar: true,
  banner: true,
  title: true,
  specialties: true,
  trophies: true,
  bio: false,
};

export interface ExportModel {
  name: string;
  level: number;
  band: string;
  emblemId: string;
  ratio: number;
  title: string | null;
  frame: CosmeticView;
  banner: CosmeticView | null;
  accent: { id: string; label: string; tint: string };
  specialties: { label: string; detail: string }[];
  trophies: { name: string; rarity: NonNullable<TrophyDto['bestRarity']> | 'COMMON' }[];
  bio: string | null;
  /** Avatar Discord au format PNG (jamais GIF), seulement si le membre l'a demandé. */
  avatarUrl: string | null;
  options: ExportOptions;
}

const ON = new Set(['1', 'true', 'on', 'oui']);
/** Lit les options d'une chaîne de requête ; une option absente prend la valeur par défaut. Rien d'inconnu n'est accepté. */
export function parseExportOptions(q: URLSearchParams): ExportOptions {
  const out = { ...DEFAULT_EXPORT_OPTIONS };
  for (const k of Object.keys(out) as (keyof ExportOptions)[]) {
    const v = q.get(k);
    if (v !== null) out[k] = ON.has(v.toLowerCase());
  }
  return out;
}

export async function buildExportModel(
  prisma: PrismaClient,
  userId: string,
  options: ExportOptions,
  now: Date = new Date(),
): Promise<ExportModel | null> {
  const cfg = await loadConfig(prisma);
  if (!cfg.enabled) return null;
  const user = await prisma.user.findUnique({
    where: { id: userId },
    select: { discordId: true, avatar: true, username: true, globalName: true },
  });
  if (!user) return null;
  // Vue publique, même pour soi : `publicOnly` écarte l'expérience, les titres et les trophées liés aux finances.
  const card = await getPlayerCard(prisma, { userId, canFinance: false }, userId, now, { publicOnly: true });
  const st = await userState(prisma, userId, now, cfg);
  if (!card || !st) return null;
  const look = await appearanceFor(prisma, st, userId, false);
  return {
    name: ((user.globalName ?? '').trim() || user.username).slice(0, 40),
    level: card.level,
    band: card.band,
    emblemId: levelEmblemId(levelBand(card.level).index),
    ratio: card.ratio,
    title: options.title ? card.title : null,
    frame: look.frame,
    banner: options.banner ? look.banner : null,
    accent: look.accent,
    specialties: options.specialties ? card.specialties.map((s) => ({ label: s.label, detail: s.detail })) : [],
    trophies: options.trophies
      ? card.showcase
          .filter((t) => !t.secret || !t.locked)
          .slice(0, 4)
          .map((t) => ({ name: t.name, rarity: t.bestRarity ?? 'COMMON' }))
      : [],
    bio: options.bio && look.bio ? look.bio : null,
    avatarUrl: options.avatar ? avatarUrl(user.discordId, user.avatar, 256).replace(/\.gif\?/, '.png?') : null,
    options,
  };
}
