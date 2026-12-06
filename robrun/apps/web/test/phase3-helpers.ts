import { PERMISSION_KEYS, defaultTemplatePermissions } from '@robrun/core';
import { setup, type Env } from './helpers';

export { call, json, member, request, seedKnownMember } from './phase2-helpers';
export type { Env, LoginResult } from './phase2-helpers';

/**
 * Rôles de la phase 3. Les droits sont ceux des MODÈLES par défaut (Membre / Capitaine / Fondateur) ou une seule permission,
 * pour tester chaque droit isolément. Aucun de ces rôles n'existe dans l'environnement de base.
 */
export const C = {
  MEMBRE: '720000000000000001', // modèle Membre — position 20
  CAPITAINE: '720000000000000002', // modèle Capitaine — position 30
  CAPITAINE_BIS: '720000000000000003', // modèle Capitaine, MÊME position (rang égal)
  FONDATEUR: '720000000000000004', // modèle Fondateur (tout le catalogue) — position 40
  VIEW: '720000000000000011', // contributions.view seul
  HISTORY: '720000000000000012', // contributions.history.view seul
  BOARD: '720000000000000013', // contributions.leaderboard.view seul
  CREATE: '720000000000000014', // contributions.create seul (position 50 : au-dessus de tous)
  CORRECT: '720000000000000015', // contributions.correct seul (position 50)
  CORRECT_HISTORY: '720000000000000016', // correct + history.view (position 50)
  MEMBRE_PLUS: '720000000000000017', // modèle Membre, position 5 (sous Membre)
} as const;

const SPEC: Record<string, { position: number; grants: readonly string[] }> = {
  [C.MEMBRE]: { position: 20, grants: defaultTemplatePermissions('membre') },
  [C.CAPITAINE]: { position: 30, grants: defaultTemplatePermissions('capitaine') },
  [C.CAPITAINE_BIS]: { position: 30, grants: defaultTemplatePermissions('capitaine') },
  [C.FONDATEUR]: { position: 40, grants: PERMISSION_KEYS },
  [C.VIEW]: { position: 50, grants: ['contributions.view'] },
  [C.HISTORY]: { position: 50, grants: ['contributions.history.view'] },
  [C.BOARD]: { position: 50, grants: ['contributions.leaderboard.view'] },
  [C.CREATE]: { position: 50, grants: ['contributions.create'] },
  [C.CORRECT]: { position: 50, grants: ['contributions.correct'] },
  [C.CORRECT_HISTORY]: { position: 50, grants: ['contributions.correct', 'contributions.history.view'] },
  [C.MEMBRE_PLUS]: { position: 5, grants: defaultTemplatePermissions('membre') },
};

export async function setupPhase3(): Promise<Env> {
  const env = await setup();
  const owner = env.deps.prisma;
  for (const [id, { position, grants }] of Object.entries(SPEC)) {
    env.fake.addRole(id, `Rôle ${id.slice(-2)}`, position);
    await owner.discordRole.create({ data: { id, name: `Rôle ${id.slice(-2)}`, position } });
    await owner.rolePermission.createMany({ data: grants.map((permission) => ({ roleId: id, permission })) });
  }
  return env;
}

let counter = 0;
/** Clé d'idempotence valable (16 à 64 caractères). */
export const newKey = () => `test-key-${String(++counter).padStart(8, '0')}-abcdef`;

export const iso = (d: Date) => d.toISOString();
