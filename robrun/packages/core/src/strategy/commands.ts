import type { Db } from '@robrun/db';
import { extractBudget } from '../assistant/parse';
import { STYLES, planLoadout, planProgression, type Loadout, type PlayStyle, type Progression } from './calculators';
import { loadStrategyData } from './data';
import type { StrategyData } from './types';

/**
 * Services des commandes Discord `/equipement` et `/progression` : le calcul est fait ici (calculateurs purs), jamais par le moteur
 * conversationnel. Lecture seule des fiches publiées ; aucune donnée de membre.
 */
export const STRATEGY_COMMAND_NAMES = ['equipement', 'progression'] as const;

const fold = (s: string): string =>
  s
    .normalize('NFD')
    .replace(/\p{M}/gu, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, ' ')
    .trim();

export type EquipmentResult = { ok: true; loadout: Loadout } | { ok: false; message: string };
export async function runEquipmentCommand(db: Db, o: { budget: string | null; style: string | null }): Promise<EquipmentResult> {
  const raw = (o.budget ?? '').trim();
  if (!raw) return { ok: false, message: 'Indiquez votre budget en dollars du jeu, par exemple `50000` ou `50k`.' };
  const parsed = extractBudget(`avec ${raw.slice(0, 20)} $`);
  if (!parsed) return { ok: false, message: 'Budget non compris : écrivez par exemple `50000`, `50 000` ou `50k` (dollars du jeu).' };
  const style: PlayStyle = STYLES.find((s) => s === o.style) ?? 'polyvalent';
  const data = await loadStrategyData(db);
  return { ok: true, loadout: planLoadout(data, { budget: parsed.value, style }) };
}

/** Objectifs saisis (séparés par virgule, point-virgule ou « + ») → slugs d'armes, véhicules ou braquages ; les inconnus sont renvoyés. */
export function resolveGoals(data: StrategyData, text: string): { slugs: string[]; unresolved: string[] } {
  const candidates = [
    ...data.weapons.map((w) => ({ slug: w.slug, name: fold(w.name) })),
    ...data.vehicles.map((v) => ({ slug: v.slug, name: fold(v.name) })),
    ...data.heists.map((h) => ({ slug: h.slug, name: fold(h.name) })),
  ];
  const slugs: string[] = [];
  const unresolved: string[] = [];
  for (const part of text.split(/[,;+]|\bet\b/iu).slice(0, 12)) {
    const q = fold(part);
    if (q.length < 2) continue;
    const hit =
      candidates.find((c) => c.name === q) ?? candidates.find((c) => c.name.includes(q)) ?? candidates.find((c) => q.includes(c.name));
    if (hit) slugs.push(hit.slug);
    else unresolved.push(part.trim().slice(0, 40));
  }
  return { slugs: [...new Set(slugs)], unresolved };
}

export type ProgressionResult =
  { ok: true; progression: Progression; names: Record<string, string>; unresolved: string[] } | { ok: false; message: string };
export async function runProgressionCommand(db: Db, o: { objectifs: string | null }): Promise<ProgressionResult> {
  const text = (o.objectifs ?? '').trim();
  if (text.length < 2)
    return { ok: false, message: 'Indiquez au moins un objectif (arme, véhicule ou braquage), séparés par des virgules.' };
  const data = await loadStrategyData(db);
  const { slugs, unresolved } = resolveGoals(data, text.slice(0, 300));
  if (!slugs.length)
    return { ok: false, message: 'Aucun objectif reconnu dans l’encyclopédie. Vérifiez l’orthographe (armes, véhicules, braquages).' };
  const names: Record<string, string> = {};
  for (const x of [...data.weapons, ...data.vehicles, ...data.heists]) names[x.slug] = x.name;
  return { ok: true, progression: planProgression(data, slugs), names, unresolved };
}
