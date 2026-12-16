/**
 * Illustrations photographiques disponibles dans `public/scenes/` (généré par `node tools/illustrations.mjs`, ne pas éditer à la main).
 * `ScenePhoto` ne demande une image que si elle figure ici : aucun appel réseau en 404 tant qu'une illustration n'existe pas.
 * `tel` = variante téléphone dédiée ou dérivée disponible.
 */
export const SCENE_PHOTOS: Readonly<Record<string, { tel: boolean }>> = {
  "academy": { tel: true },
  "home": { tel: true },
  "intel": { tel: true },
  "live": { tel: true },
  "login": { tel: true },
  "strategy": { tel: true },
  "wiki": { tel: true },
};
