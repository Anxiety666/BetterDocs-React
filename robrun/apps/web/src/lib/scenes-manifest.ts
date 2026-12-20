/**
 * Illustrations photographiques disponibles dans `public/scenes/` (généré par `node tools/illustrations.mjs`, ne pas éditer à la main).
 * `ScenePhoto` ne demande une image que si elle figure ici : aucun appel réseau en 404 tant qu'une illustration n'existe pas.
 * `tel` = variante téléphone dédiée ou dérivée disponible.
 */
export const SCENE_PHOTOS: Readonly<Record<string, { tel: boolean }>> = {
  academy: { tel: true },
  bank: { tel: true },
  'card-archives': { tel: true },
  'card-convoi': { tel: true },
  'card-forge': { tel: true },
  'card-givre': { tel: true },
  'card-legende': { tel: true },
  'card-veille': { tel: true },
  clan: { tel: true },
  command: { tel: true },
  'discord-accueil': { tel: false },
  'discord-depart': { tel: false },
  'discord-niveau': { tel: false },
  'discord-operation': { tel: false },
  'discord-rapport': { tel: false },
  'discord-saison': { tel: false },
  help: { tel: true },
  home: { tel: true },
  identity: { tel: true },
  intel: { tel: true },
  live: { tel: true },
  login: { tel: true },
  pocket: { tel: true },
  'pocket-cabine': { tel: false },
  'pocket-couloir': { tel: false },
  'pocket-installer': { tel: false },
  'pocket-nuit': { tel: false },
  progress: { tel: true },
  seasons: { tel: true },
  strategy: { tel: true },
  wiki: { tel: true },
};
