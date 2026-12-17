import { Prisma, type PrismaClient } from '@robrun/db';
import { PLAYER_GOALS, type AssistantContext, type PlayerGoal } from './types';

/**
 * Mémoire personnelle de l'assistant (phase 13.2.1) : préférences de jeu du MEMBRE — budget, taille d'équipe, niveau, objectifs
 * (liste fermée), équipement saisi. Jamais d'identité, de donnée de clan ni de texte de conversation. Chaque fonction reçoit
 * l'identifiant INTERNE du membre connecté : la mémoire d'un autre membre est inaccessible. Désactivable, effaçable ; la copie lisible
 * par le bot n'existe que si le membre active la continuité site ↔ Discord, et disparaît dès qu'il la coupe ou qu'il est effacé (RGPD).
 */
type Db = PrismaClient;

export interface PlayerMemory {
  budget?: number;
  players?: number;
  experience?: 'BEGINNER' | 'INTERMEDIATE' | 'EXPERT';
  goals?: PlayerGoal[];
  equipment?: string[];
}
export interface MemoryState {
  memoryOn: boolean;
  aiPrefs: boolean;
  discordSync: boolean;
  memory: PlayerMemory;
}

/** Valide une valeur stockée ou reçue : seules les clés connues, aux bornes valides, sont conservées. */
export function sanitizeMemory(raw: unknown): PlayerMemory {
  const out: PlayerMemory = {};
  if (!raw || typeof raw !== 'object') return out;
  const r = raw as Record<string, unknown>;
  if (typeof r.budget === 'number' && Number.isFinite(r.budget) && r.budget >= 1 && r.budget <= 1e12) out.budget = Math.round(r.budget);
  if (typeof r.players === 'number' && Number.isInteger(r.players) && r.players >= 1 && r.players <= 16) out.players = r.players;
  if (r.experience === 'BEGINNER' || r.experience === 'INTERMEDIATE' || r.experience === 'EXPERT') out.experience = r.experience;
  if (Array.isArray(r.goals)) out.goals = r.goals.filter((g): g is PlayerGoal => PLAYER_GOALS.includes(g as PlayerGoal)).slice(0, 4);
  if (Array.isArray(r.equipment))
    out.equipment = r.equipment
      .filter((e): e is string => typeof e === 'string')
      .map((e) =>
        e
          .replace(/[<>]/g, ' ')
          .replace(/\p{Cc}/gu, ' ')
          .trim()
          .slice(0, 40),
      )
      .filter((e) => e.length >= 2)
      .slice(0, 8);
  return out;
}

export const memoryOfContext = (ctx: AssistantContext): PlayerMemory =>
  sanitizeMemory({ budget: ctx.budget, players: ctx.players, experience: ctx.experience, goals: ctx.goals, equipment: ctx.equipment });

/** La conversation prime sur la mémoire : on ne complète que ce qui manque. */
export function applyMemory(ctx: AssistantContext, m: PlayerMemory): AssistantContext {
  const out: AssistantContext = { ...ctx };
  if (out.budget === undefined && m.budget !== undefined) out.budget = m.budget;
  if (out.players === undefined && m.players !== undefined) out.players = m.players;
  if (!out.experience && m.experience) out.experience = m.experience;
  if (!out.goals?.length && m.goals?.length) out.goals = m.goals;
  if (!out.equipment?.length && m.equipment?.length) out.equipment = m.equipment;
  return out;
}

export async function getMemoryState(db: Db, userId: string): Promise<MemoryState> {
  const p = await db.assistantPreference.findUnique({
    where: { userId },
    select: { memoryOn: true, memory: true, aiPrefs: true, discordSync: true },
  });
  if (!p) return { memoryOn: true, aiPrefs: false, discordSync: false, memory: {} };
  return { memoryOn: p.memoryOn, aiPrefs: p.aiPrefs, discordSync: p.discordSync, memory: p.memoryOn ? sanitizeMemory(p.memory) : {} };
}

const asJson = (m: PlayerMemory): Prisma.InputJsonObject => JSON.parse(JSON.stringify(m)) as Prisma.InputJsonObject;

/** Enregistre la mémoire apprise pendant la conversation (si le membre l'autorise) et sa copie Discord (s'il l'autorise aussi). */
export async function saveMemory(db: Db, userId: string, learned: PlayerMemory): Promise<boolean> {
  const state = await getMemoryState(db, userId);
  if (!state.memoryOn) return false;
  const merged = sanitizeMemory({ ...state.memory, ...learned });
  if (JSON.stringify(merged) === JSON.stringify(state.memory)) return false;
  await db.assistantPreference.upsert({
    where: { userId },
    create: { userId, memory: asJson(merged) },
    update: { memory: asJson(merged) },
  });
  if (state.discordSync) {
    await db.assistantDiscordMemory.upsert({
      where: { userId },
      create: { userId, memory: asJson(merged) },
      update: { memory: asJson(merged) },
    });
  }
  return true;
}

export interface MemorySettingsInput {
  memoryOn?: boolean;
  aiPrefs?: boolean;
  discordSync?: boolean;
}

/** Réglages du membre. Couper la mémoire efface son contenu et la copie Discord ; couper la continuité supprime la copie Discord. */
export async function setMemorySettings(db: Db, userId: string, s: MemorySettingsInput): Promise<MemoryState> {
  const cur = await getMemoryState(db, userId);
  const memoryOn = s.memoryOn ?? cur.memoryOn;
  const aiPrefs = memoryOn ? (s.aiPrefs ?? cur.aiPrefs) : false;
  const discordSync = memoryOn ? (s.discordSync ?? cur.discordSync) : false;
  const memory = memoryOn ? cur.memory : {};
  await db.$transaction(async (tx) => {
    await tx.assistantPreference.upsert({
      where: { userId },
      create: { userId, memoryOn, aiPrefs, discordSync, memory: asJson(memory) },
      update: { memoryOn, aiPrefs, discordSync, memory: asJson(memory) },
    });
    if (discordSync)
      await tx.assistantDiscordMemory.upsert({
        where: { userId },
        create: { userId, memory: asJson(memory) },
        update: { memory: asJson(memory) },
      });
    else await tx.assistantDiscordMemory.deleteMany({ where: { userId } });
  });
  return { memoryOn, aiPrefs, discordSync, memory };
}

/** « Oublier mes préférences » : vide la mémoire et sa copie Discord, sans toucher aux réglages ni aux messages. */
export async function clearMemory(db: Db, userId: string): Promise<void> {
  await db.$transaction([
    db.assistantPreference.updateMany({ where: { userId }, data: { memory: {} } }),
    db.assistantDiscordMemory.deleteMany({ where: { userId } }),
    // Le contexte des conversations contient budget, équipement… : sans purge, la question suivante les réapprendrait.
    db.assistantConversation.updateMany({ where: { userId }, data: { context: Prisma.DbNull } }),
  ]);
}

/** Lecture côté bot : la copie n'existe que si le membre a activé la continuité (le rôle du bot n'a aucun droit sur la table source). */
export async function loadSharedMemory(db: Db, userId: string): Promise<PlayerMemory> {
  const row = await db.assistantDiscordMemory.findUnique({ where: { userId }, select: { memory: true } });
  return row ? sanitizeMemory(row.memory) : {};
}
