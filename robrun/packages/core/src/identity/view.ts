/**
 * Vues d'apparence PURES (aucune dépendance à Prisma ni à Next : importables par le navigateur et par le bot).
 * Elles ne contiennent que ce qui se voit : jamais de condition de déblocage, d'identifiant de membre ni de donnée financière.
 */
import { DEFAULT_ACCENT, DEFAULT_BANNER, DEFAULT_FRAME, OWN_BY_ID, type Rarity } from './catalog';

export interface CosmeticView {
  id: string;
  label: string;
  rarity: Rarity;
  tint: string;
  icon: string | null;
  frameStyle: string | null;
  /** Cadres à anneau illustré : ouverture centrale (fraction de la largeur), sinon null. */
  hole: number | null;
  scene: string | null;
  position: string | null;
}
export interface Appearance {
  frame: CosmeticView;
  banner: CosmeticView;
  accent: { id: string; label: string; tint: string };
  bio: string;
}

export const view = (id: string): CosmeticView => {
  const d = OWN_BY_ID.get(id)!;
  return {
    id: d.id,
    label: d.label,
    rarity: d.rarity,
    tint: d.tint,
    icon: d.icon ?? null,
    frameStyle: d.frameStyle ?? null,
    hole: d.hole ?? null,
    scene: d.scene ?? null,
    position: d.position ?? null,
  };
};
export const accentView = (id: string): Appearance['accent'] => ({ id, label: OWN_BY_ID.get(id)!.label, tint: OWN_BY_ID.get(id)!.tint });

export const DEFAULT_APPEARANCE = (): Appearance => ({
  frame: view(DEFAULT_FRAME),
  banner: view(DEFAULT_BANNER),
  accent: accentView(DEFAULT_ACCENT),
  bio: '',
});

/**
 * Carte compacte pour les listes (classements, escouades, opérations, participants, podiums) : tout ce qu'une ligne affiche, rien de plus.
 * `level` et `title` sont ceux que le LECTEUR a le droit de voir (règle financière appliquée côté serveur avant d'arriver ici).
 */
export interface CardLite {
  frame: CosmeticView;
  accent: { id: string; tint: string };
  level: number;
  bandIndex: number;
  title: string | null;
  /** Adresse de l'avatar, seulement si le lecteur peut déjà voir les identifiants (droit de consulter les membres). */
  avatarUrl?: string | null;
}
export type CardMap = Record<string, CardLite>;

/** Carte neutre : affichée pour un membre dont l'identité n'est pas visible (privée, absent du serveur, fonction désactivée). */
export const DEFAULT_CARD = (): CardLite => ({
  frame: view(DEFAULT_FRAME),
  accent: { id: DEFAULT_ACCENT, tint: OWN_BY_ID.get(DEFAULT_ACCENT)!.tint },
  level: 0,
  bandIndex: 0,
  title: null,
});
