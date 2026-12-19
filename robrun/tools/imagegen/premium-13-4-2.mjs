#!/usr/bin/env node
// Phase 13.4.2 — catalogue graphique premium définitif, prompts de planches, chiffrage.
// 100 % LOCAL ET GRATUIT : ne contacte aucun fournisseur, ne dépense rien, ne lance aucun lot.
// Sorties : docs/ressources/premium-13-4-2-catalogue.json, docs/PREMIUM-GRAPHICS-13-4-2-CATALOGUE.md,
//           tools/imagegen/premium-prompts-13-4-2.json
import { writeFileSync, mkdirSync, readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..', '..');

// Coûts MESURÉS (pollen) lors des phases 12.9.4 / 13.2.2 (flux.2-pro).
const COST = { sheet4mp: 0.05625, single: 0.03375 };
const SPENT = 0.7675; // cumul mesuré (cli.mjs spend)
const CAP_NOW = 1.0; // plafond actuel de l'outil
const SAFETY = 0.15; // marge de sécurité de l'outil
const BALANCE = { free: 0.248, paid: 1.2325 }; // relevé en lecture seule le 2026-12-19
const MARGIN = 0.4; // marge de correction raisonnable (reprises, planches à refaire)

// Familles : identité visuelle propre à chaque famille de récompenses.
const FAMILIES = {
  univers: {
    nom: 'Univers',
    identite: 'Emblème-objet en acier noirci, un seul accent (couleur d’univers) en lumière de contour.',
    ou: 'Cartes d’univers de l’accueil, en-têtes de page, menu, recherche rapide',
  },
  commandement: {
    nom: 'COMMAND CENTER',
    identite: 'Objets tactiques de table d’état-major : métal brut, cuivre, ambre.',
    ou: 'Hub /commandement, préparation d’opération, escouades, missions, état vide',
  },
  niveaux: {
    nom: 'Niveaux',
    identite: 'Écusson-bouclier gravé d’un chevron ; la matière monte acier → bronze → argent → or → platine.',
    ou: 'Profil, classement, célébration de niveau, embed /niveau',
  },
  medailles: {
    nom: 'Médailles',
    identite: 'Disque suspendu à un ruban rouge ; le liseré et l’éclat montent avec la rareté.',
    ou: 'Galerie de succès, profil, embed /succes',
  },
  trophees: {
    nom: 'Trophées',
    identite: 'Coupes et couronne sur socle d’acier ; bronze, argent, or, puis saison et couronne.',
    ou: 'Vitrine du profil, saisons, classements',
  },
  titres: {
    nom: 'Titres',
    identite: 'Plaques rectangulaires rivetées, sans texte : seule la matière et le cadre changent.',
    ou: 'Profil (titre porté), liste des titres',
  },
  defis: {
    nom: 'Défis',
    identite: 'Jetons-cibles ronds à graduation : le nombre de crans marque la période.',
    ou: 'Page Défis, embed /defis, accueil',
  },
  recompenses: {
    nom: 'Récompenses',
    identite: 'Contenants de butin : caisse, coffre, clé, jeton — cuivre et acier, serrures lumineuses.',
    ou: 'Galerie des récompenses, notifications de gain',
  },
  profils: {
    nom: 'Profils',
    identite: 'Cadres de vitrine : métal ouvragé autour d’un vide central transparent.',
    ou: 'Fiche de joueur, bannière de profil',
  },
  academie: {
    nom: 'ACADEMY',
    identite: 'Objets de formation : diplôme scellé, cible, tableau de classement.',
    ou: 'Parcours, quiz, fin de module',
  },
  vides: {
    nom: 'États vides',
    identite: 'Objet seul, posé, éclairé de biais : sobre, jamais décoratif.',
    ou: 'États vides (recherche, coffre, hors ligne)',
  },
  clan: {
    nom: 'Clan et bot',
    identite: 'Objets du clan : sac, objectif, série, emblème du bot.',
    ou: 'Objectifs collectifs, série d’assiduité, embeds Discord',
  },
};

// [id, famille, libellé, sujet de la case (prompt), priorité, héros, utilité/UX]
const I = [
  // Univers (9) — P1
  [
    'univers-qg',
    'univers',
    'Quartier général',
    'a fortified command bunker door with a heavy steel wheel lock, amber lamp above',
    1,
    0,
    'Carte d’univers Accueil/QG, en-tête',
  ],
  [
    'univers-encyclopedie',
    'univers',
    'Encyclopédie',
    'a thick riveted steel field codex, closed, with a brass clasp and a red ribbon marker',
    1,
    0,
    'Carte d’univers, en-tête Encyclopédie',
  ],
  [
    'univers-strategy',
    'univers',
    'STRATEGY',
    'a brass tactical compass and ruler on a steel plate, red north needle',
    1,
    0,
    'Carte d’univers, en-tête STRATEGY',
  ],
  [
    'univers-academy',
    'univers',
    'ACADEMY',
    'a flat square steel mortarboard graduation hat with a bronze tassel hanging from its centre button, clearly a hat and not a book',
    1,
    0,
    'Carte d’univers, en-tête ACADEMY',
  ],
  [
    'univers-intelligence',
    'univers',
    'INTELLIGENCE',
    'a salvaged military radio receiver with a glowing amber dial and antenna',
    1,
    0,
    'Carte d’univers, en-tête INTELLIGENCE',
  ],
  ['univers-live', 'univers', 'LIVE', 'a heavy steel signal beacon lamp emitting a red glow', 1, 0, 'Carte d’univers, en-tête LIVE'],
  [
    'univers-command-center',
    'univers',
    'COMMAND CENTER',
    'a steel strategy table with a map and small bronze markers seen at a three-quarter angle',
    1,
    0,
    'Carte d’univers, hub /commandement',
  ],
  [
    'univers-banque',
    'univers',
    'Banque',
    'a riveted steel vault safe with bronze hinges, door slightly open, warm amber light inside',
    1,
    0,
    'Carte d’univers, en-tête Banque (sans montant)',
  ],
  [
    'univers-progression',
    'univers',
    'Progression',
    'a stack of three ascending metal chevrons with a glowing red edge',
    1,
    0,
    'Carte d’univers, en-tête Progression',
  ],
  // COMMAND CENTER (4) — P1
  [
    'cc-operations',
    'commandement',
    'Opérations',
    'a rolled tactical map and a bronze pin on a steel clipboard',
    1,
    0,
    'Liste et préparation des opérations',
  ],
  [
    'cc-escouades',
    'commandement',
    'Escouades',
    'three interlocked dark steel shield badges in a triangle',
    1,
    0,
    'Composition des escouades',
  ],
  [
    'cc-missions',
    'commandement',
    'Missions',
    'a sealed steel mission dossier case with a red band and a bronze latch',
    1,
    0,
    'Objectifs et missions d’une opération',
  ],
  [
    'cc-wipe',
    'commandement',
    'Départ collectif',
    'a heavy old-fashioned steel stopwatch with a red countdown sector',
    1,
    0,
    'Planification du départ collectif',
  ],
  // Niveaux (5) — P1, niveau 5 = héros
  ['niveau-1', 'niveaux', 'Niveau — acier', 'a shield-shaped emblem of raw dark steel engraved with one chevron', 1, 0, 'Palier 1-19'],
  [
    'niveau-2',
    'niveaux',
    'Niveau — bronze',
    'a shield-shaped emblem of dark steel with bronze trim engraved with two chevrons',
    1,
    0,
    'Palier 20-39',
  ],
  [
    'niveau-3',
    'niveaux',
    'Niveau — argent',
    'a shield-shaped emblem with polished silver trim engraved with three chevrons',
    1,
    0,
    'Palier 40-59',
  ],
  [
    'niveau-4',
    'niveaux',
    'Niveau — or',
    'a shield-shaped emblem with ornate gold trim and a small star, engraved with chevrons',
    1,
    0,
    'Palier 60-79',
  ],
  [
    'niveau-5',
    'niveaux',
    'Niveau — légendaire',
    'a masterwork shield-shaped emblem of platinum and gold with red enamel inlay, crowned with a small star cluster, intense rim light',
    1,
    1,
    'Palier 80-100 (rendu héros)',
  ],
  // Médailles (5) — P1, légendaire = héros
  ['medaille-commune', 'medailles', 'Médaille commune', 'a plain round steel medal on a short red ribbon', 1, 0, 'Succès communs'],
  [
    'medaille-peu-commune',
    'medailles',
    'Médaille peu commune',
    'a round steel medal with a bronze rim on a red ribbon',
    1,
    0,
    'Succès peu communs',
  ],
  [
    'medaille-rare',
    'medailles',
    'Médaille rare',
    'a round medal with a silver rim and a central engraved star on a red ribbon',
    1,
    0,
    'Succès rares',
  ],
  [
    'medaille-epique',
    'medailles',
    'Médaille épique',
    'a round medal with a gold rim, engraved laurel and an amber gem on a red ribbon',
    1,
    0,
    'Succès épiques',
  ],
  [
    'medaille-legendaire',
    'medailles',
    'Médaille légendaire',
    'a masterwork gold and platinum medal with a faceted red gem, laurel wreath, wings, on a red ribbon, intense rim light',
    1,
    1,
    'Succès légendaires (rendu héros)',
  ],
  // Trophées (5) — P1, couronne = héros
  ['trophee-bronze', 'trophees', 'Coupe de bronze', 'a bronze trophy cup with two handles on a dark steel base', 1, 0, 'Trophées communs'],
  [
    'trophee-argent',
    'trophees',
    'Coupe d’argent',
    'a polished silver trophy cup with two handles on a dark steel base',
    1,
    0,
    'Trophées rares',
  ],
  [
    'trophee-or',
    'trophees',
    'Coupe d’or',
    'a gold trophy cup with two handles and an engraved band on a dark steel base',
    1,
    0,
    'Trophées épiques',
  ],
  [
    'trophee-saison',
    'trophees',
    'Trophée de saison',
    'a tall gold and steel trophy with a globe-like top and amber lights on the base',
    1,
    0,
    'Fin de saison',
  ],
  [
    'trophee-couronne',
    'trophees',
    'Couronne',
    'a spiked war crown of gold and dark steel with red gems, floating slightly, intense rim light',
    1,
    1,
    'Classement n° 1 (rendu héros)',
  ],
  // Titres (3) — P2
  [
    'titre-commun',
    'titres',
    'Plaque commune',
    'a small rectangular raw steel nameplate with four rivets, blank face',
    2,
    0,
    'Titres communs',
  ],
  [
    'titre-rare',
    'titres',
    'Plaque rare',
    'a rectangular steel nameplate with silver border and four rivets, blank face',
    2,
    0,
    'Titres rares',
  ],
  [
    'titre-legendaire',
    'titres',
    'Plaque légendaire',
    'a masterwork rectangular nameplate of gold and dark steel with red inlay border and winged ends, blank face, intense rim light',
    2,
    1,
    'Titres légendaires (rendu héros)',
  ],
  // Défis (3) — P2
  ['defi-quotidien', 'defis', 'Défi quotidien', 'a round steel target token with one graduation notch, bronze rim', 2, 0, 'Défis du jour'],
  [
    'defi-hebdo',
    'defis',
    'Défi hebdomadaire',
    'a round steel target token with seven graduation notches, silver rim',
    2,
    0,
    'Défis de la semaine',
  ],
  [
    'defi-saison',
    'defis',
    'Défi de saison',
    'a round steel target token with twelve graduation notches, gold rim and a red centre',
    2,
    0,
    'Défis de saison',
  ],
  // Récompenses (4) — P2
  [
    'recompense-caisse',
    'recompenses',
    'Caisse',
    'a closed military supply crate of dark steel and wood with bronze corners',
    2,
    0,
    'Récompense standard',
  ],
  [
    'recompense-coffre',
    'recompenses',
    'Coffre',
    'a heavy iron treasure chest with gold bands, slightly open with amber light inside',
    2,
    0,
    'Récompense rare',
  ],
  ['recompense-cle', 'recompenses', 'Clé dorée', 'an ornate golden key with a steel bow and red gem', 2, 0, 'Déblocage'],
  ['recompense-jeton', 'recompenses', 'Jeton', 'a thick coin-like bronze token with an engraved star, edge on view', 2, 0, 'Gain simple'],
  // Profils (2) — P2
  [
    'profil-cadre-vitrine',
    'profils',
    'Cadre de vitrine',
    'an empty ornate frame of dark steel and bronze with a hollow centre',
    2,
    0,
    'Vitrine du profil',
  ],
  [
    'profil-cadre-legendaire',
    'profils',
    'Cadre légendaire',
    'an empty masterwork frame of gold and dark steel with red inlay and winged corners and a hollow centre, intense rim light',
    2,
    1,
    'Profil d’exception (rendu héros)',
  ],
  // ACADEMY (3) — P2
  ['academie-diplome', 'academie', 'Diplôme', 'a rolled diploma with a red wax seal and bronze tube end', 2, 0, 'Fin de parcours'],
  ['academie-podium', 'academie', 'Podium', 'a three-step steel podium with bronze top plates', 2, 0, 'Classements'],
  ['academie-cible', 'academie', 'Quiz', 'a steel target board with a bronze arrow in the centre ring', 2, 0, 'Quiz'],
  // États vides (3) — P2
  [
    'vide-recherche',
    'vides',
    'Aucun résultat',
    'a steel magnifying glass lying on its side, lens empty, soft amber light',
    2,
    0,
    'État vide recherche',
  ],
  ['vide-coffre', 'vides', 'Rien à afficher', 'an open empty steel crate seen from above', 2, 0, 'État vide galerie'],
  ['vide-hors-ligne', 'vides', 'Hors ligne', 'a radio with a cut cable and dark dial', 2, 0, 'État vide hors ligne'],
  // Clan et bot (4) — P3
  ['clan-sac-butin', 'clan', 'Sac de butin', 'a worn canvas and steel loot duffel bag with bronze buckles', 3, 0, 'Équipement / butin'],
  [
    'clan-objectif',
    'clan',
    'Objectif collectif',
    'a steel flag pole with a red banner planted on a small rocky base',
    3,
    0,
    'Objectifs collectifs',
  ],
  [
    'clan-serie',
    'clan',
    'Série d’assiduité',
    'a steel chain of five linked rings with the last ring glowing amber',
    3,
    0,
    'Série d’assiduité',
  ],
  [
    'bot-embleme',
    'clan',
    'Emblème du bot',
    'a small round robot sentry head of dark steel with one glowing red eye',
    3,
    0,
    'Embed Discord (vignette)',
  ],
].map(([id, famille, libelle, sujet, priorite, hero, utilite]) => ({
  id: id.replace('é', 'e'),
  famille,
  libelle,
  sujet,
  priorite,
  hero: !!hero,
  utilite,
}));

if (I.length !== 50) throw new Error(`50 icônes attendues, ${I.length} trouvées`);
if (new Set(I.map((x) => x.id)).size !== 50) throw new Error('identifiants en double');

const BASE =
  'Photorealistic 3D rendered game icon, single object centred, dark blackened steel and worked metal with bronze, silver or gold accents, red and amber rim lighting, controlled studio lighting, deep relief and depth, tactical post-apocalyptic military style, no text, no letters, no logo, no watermark, uniform flat solid vivid magenta background (RGB 255, 0, 255), no gradient, no floor, no cast shadow on the background, object fully inside its cell with margin, readable at 32 px';

// Répartition : héros en cases seules ; non-héros P1 en planches 2×2 ; le reste en 3×3.
const heroes = I.filter((x) => x.hero);
const sheetable = I.filter((x) => !x.hero);
const p1 = sheetable.filter((x) => x.priorite === 1);
const rest = sheetable.filter((x) => x.priorite !== 1);
const spare = (4 - (p1.length % 4)) % 4;
const p1cells = [...p1, ...rest.slice(0, spare)];
// Reprise : le mortier (univers-academy) rendu comme un livre sur la planche d'essai P1 est refait dans la case libre de la dernière planche 3×3.
const REPRISES = ['univers-academy'];
const rest3 = [...rest.slice(spare), ...REPRISES.map((id) => I.find((x) => x.id === id))];

const chunk = (a, n) => Array.from({ length: Math.ceil(a.length / n) }, (_, i) => a.slice(i * n, i * n + n));
const sheets = [];
chunk(p1cells, 4).forEach((cells, i) => sheets.push({ id: `P${i + 1}`, grille: 2, cells, mp: 4 }));
chunk(rest3, 9).forEach((cells, i) => sheets.push({ id: `Q${i + 1}`, grille: 3, cells, mp: 4 }));

const POS2 = ['top-left', 'top-right', 'bottom-left', 'bottom-right'];
const POS3 = [
  'top-left',
  'top-centre',
  'top-right',
  'middle-left',
  'centre',
  'middle-right',
  'bottom-left',
  'bottom-centre',
  'bottom-right',
];
const sheetPrompt = (s) => {
  const pos = s.grille === 2 ? POS2 : POS3;
  const lines = s.cells.map((c, i) => `${pos[i]}: ${c.sujet}`).join('; ');
  const n = s.grille;
  return `${BASE}. A ${n}x${n} grid of ${n * n} separate icons on one image, each icon alone in its own equal cell, no overlap, no frame, no grid lines, same lighting and same scale in every cell. ${lines}${s.cells.length < n * n ? `. The remaining ${n * n - s.cells.length} cell(s) stay empty magenta.` : ''}`;
};
const singlePrompt = (c) =>
  `${BASE}. One icon only, large, filling about 70% of the image: ${c.sujet}. Prestige hero render: richer materials, more intricate detail, stronger rim light.`;

const batches = [
  {
    id: 'lot-0-essai',
    objet:
      'Planche P1 seule : porte de contrôle qualité (revue humaine, détourage local, lecture à 32 px). Les autres lots ne partent qu’après validation de ce premier rendu.',
    planches: ['P1'],
    singles: [],
  },
  {
    id: 'lot-1-priorite-1',
    objet: 'Planches P2 à P7 (reste du lot prioritaire).',
    planches: sheets.filter((s) => s.id.startsWith('P') && s.id !== 'P1').map((s) => s.id),
    singles: [],
  },
  {
    id: 'lot-2-heros',
    objet: 'Cinq rendus héros (rareté la plus haute de chaque famille), en cases seules.',
    planches: [],
    singles: heroes.map((h) => h.id),
  },
  {
    id: 'lot-3-secondaire',
    objet: 'Planches 3×3 (priorités 2 et 3).',
    planches: sheets.filter((s) => s.id.startsWith('Q')).map((s) => s.id),
    singles: [],
  },
];

const nSheets = sheets.length;
const base = +(nSheets * COST.sheet4mp + heroes.length * COST.single).toFixed(5);
const withMargin = +(base * (1 + MARGIN)).toFixed(5);
const neededCap = +(SPENT + withMargin + SAFETY).toFixed(3);
const strat = (nom, desc, sheetsN, singles, reco = false) => {
  const b = +(sheetsN * COST.sheet4mp + singles * COST.single).toFixed(5);
  return {
    nom,
    description: desc,
    planches: sheetsN,
    cellulesSeules: singles,
    coutBase: b,
    coutAvecMarge: +(b * (1 + MARGIN)).toFixed(5),
    recommandee: reco,
  };
};
const strategies = [
  strat(
    'A — mixte (recommandée)',
    '2×2 pour le lot prioritaire (≈ 1 024 px par icône), 3×3 pour le secondaire (≈ 682 px), héros en cases seules.',
    nSheets,
    heroes.length,
    true,
  ),
  strat(
    'B — économique',
    'Tout en 3×3 (45 icônes = 5 planches) + 5 héros seuls : plus petit, mais 682 px par icône même pour les emblèmes affichés en grand.',
    5,
    5,
  ),
  strat('C — cases seules', '50 images de 1 024² : qualité maximale, mais 2,5 fois plus cher et sans gain visible à 32–128 px.', 0, 50),
  strat('D — tout en 2×2 + héros', '12 planches 2×2 (48 cases) + 5 héros : mêmes résolutions que A, sans lot secondaire en 3×3.', 12, 5),
];

// Les prompts DÉJÀ ENVOYÉS sont figés (provenance exacte) : relus depuis la file de génération.
const sent = (() => {
  try {
    const q = JSON.parse(readFileSync(join(ROOT, 'assets/illustrations/imagegen/queue.json'), 'utf8'));
    return Object.fromEntries(
      q.jobs.filter((j) => j.scene?.startsWith('premium-') && j.kind === 'icon-sheet').map((j) => [j.scene.slice(8), j.prompt]),
    );
  } catch {
    return {};
  }
})();
// Planches de reprise (R*) et lot « lot-4-reprises » : ajoutés par premium-redo-13-4-2.mjs, conservés à la régénération du catalogue.
const previous = (() => {
  try {
    return JSON.parse(readFileSync(join(dirname(fileURLToPath(import.meta.url)), 'premium-prompts-13-4-2.json'), 'utf8'));
  } catch {
    return { planches: [], lots: [] };
  }
})();
const sheetsOut = sheets.map((s) => ({
  id: s.id,
  grille: s.grille,
  megapixels: s.mp,
  coutMesure: COST.sheet4mp,
  icones: s.cells.map((c) => c.id),
  prompt: sent[s.id] ?? sheetPrompt(s),
}));
const singlesOut = heroes.map((h) => ({ id: h.id, coutMesure: COST.single, taille: '1408x1408', prompt: singlePrompt(h) }));

const replaced = [
  [
    'classement-trophees / classement-medailles / classement-ecussons / classement-chevrons / classement-etoiles / emblème-niveau',
    'Cinq familles quasi identiques (même objet décliné) : fusionnées en trois familles distinctes — Niveaux (écusson), Médailles (disque + ruban), Trophées (coupes) — avec une échelle de rareté unique.',
  ],
  ['radar (doublon de l’univers INTELLIGENCE)', 'Supprimé : l’univers INTELLIGENCE porte déjà l’émetteur radio.'],
  [
    'univers admin / compte-aide / communauté',
    'Retirés du lot raster : surfaces sobres, restent vectorielles (peu de valeur visuelle, risque de surcharge).',
  ],
  ['grades (8 écussons)', 'Remplacés par les 5 niveaux (acier → légendaire), qui correspondent aux paliers réels de la courbe 1-100.'],
  [
    'accomplissements (8) + récompenses (5)',
    'Réorganisés par rareté (médailles) et par usage (récompenses : caisse, coffre, clé, jeton) ; les icônes sans emplacement d’interface réel sont écartées.',
  ],
];

const usage = {
  constat:
    'Au 2026-12-19, GameIcon n’est utilisé que par assistant-client.tsx (catégories armes/véhicules/guides/objets) et le manifeste public est vide : aucune icône premium n’est encore affichée. Les écrans listés ci-dessous passent par des composants vectoriels (Emblem, scènes) ou n’ont pas de visuel.',
  interfaceCible: [
    ['Accueil / QG', 'cartes d’univers (UniverseWalk) → univers-*'],
    [
      'Encyclopédie / STRATEGY / ACADEMY / INTELLIGENCE / LIVE / COMMAND CENTER',
      'en-tête de page (variante d’en-tête, PageHero) → univers-*',
    ],
    ['Banque', 'carte d’univers uniquement, jamais à côté d’un montant → univers-banque'],
    ['Opérations / Escouades / Missions / Wipe', 'onglets et blocs de la préparation → cc-*'],
    [
      'Progression / Profils / Trophées / Titres / Défis / Récompenses',
      'galerie de succès, vitrine du profil, célébration de niveau → niveau-*, medaille-*, trophee-*, titre-*, defi-*, recompense-*, profil-*',
    ],
    ['Discord', 'vignette d’embed (thumbnail) → bot-embleme, niveau-*, medaille-* ; jamais sur une URL non https du site'],
    ['États vides', 'vide-* dans les listes et recherches sans résultat'],
  ],
  regles: [
    'Image décorative = alt vide ; image porteuse de sens = libellé.',
    'Aucun écran ne dépend de l’image : GameIcon ne rend rien tant que l’identifiant n’est pas au manifeste.',
    'Pas d’icône à côté d’une donnée financière.',
  ],
};

const licences = {
  etat: 'Conditions de réutilisation NON établies par écrit pour le clan (docs/LICENCES-ILLUSTRATIONS-12-9-4.md, vérifié le 2026-12-16).',
  detail: [
    'BFL (FLUX.2 Pro) : le « Développeur » API est Pollinations, pas le clan ; la propriété des sorties n’est pas transmise explicitement.',
    'Pollinations : « les licences de modèles varient, à vérifier avant usage commercial » ; aucune clause sur la propriété des sorties.',
    'Usage retenu : site privé du clan, sans exploitation commerciale. Aucun modèle Seedream (droits BytePlus non établis).',
    'C2PA : ne jamais retirer les métadonnées des originaux conservés.',
  ],
  brouillon:
    'Une demande de confirmation écrite à Pollinations est à RÉDIGER seulement ; rien n’est envoyé sans l’accord de l’utilisateur.',
};

const controles = [
  'Un seul modèle (flux.2-pro), une graine consignée par planche',
  'Détourage local (premium-process.py) : clé magenta, dé-contamination des bords, îlots supprimés, marge de 7 %',
  'Contrôles automatiques : résidu magenta > 0,4 %, objet touchant le bord, remplissage < 30 %, maître < 512 px, contraste à 32 px, semi-transparence > 12 %',
  'Limite connue : un objet réellement magenta serait effacé (les sujets évitent le magenta)',
  'Relecture humaine obligatoire (revue.json en « a-relire ») : rien n’entre au manifeste sans validation explicite',
  'Originaux conservés intacts (originaux/, SHA-256), provenance dans rapport.json (modèle, graine, prompt, empreinte)',
  'Exports WebP 32/48/64/96/128/256/512 + PNG maître + contrôle à 32/64 px sur fond sombre et clair',
];

const catalogue = {
  phase: '13.4.2',
  releve: '2026-12-19',
  note: 'Catalogue définitif de 50 icônes premium raster. AUCUNE génération lancée, aucune dépense.',
  count: I.length,
  parPriorite: {
    P1: I.filter((x) => x.priorite === 1).length,
    P2: I.filter((x) => x.priorite === 2).length,
    P3: I.filter((x) => x.priorite === 3).length,
  },
  familles: FAMILIES,
  echelleRarete: [
    'commune (acier)',
    'peu commune (bronze)',
    'rare (argent)',
    'épique (or)',
    'légendaire (or + platine + émail rouge, rendu héros)',
  ],
  doublonsElimines: replaced,
  usageReel: usage,
  icones: I,
  planches: sheetsOut.map(({ prompt, ...r }) => r),
  heros: singlesOut.map(({ prompt, ...r }) => r),
  lots: batches,
  cout: {
    tarifsMesures: COST,
    planches: nSheets,
    heros: heroes.length,
    coutBase: base,
    margeCorrection: MARGIN,
    coutAvecMarge: withMargin,
    soldeLecture: {
      ...BALANCE,
      total: +(BALANCE.free + BALANCE.paid).toFixed(4),
      date: '2026-12-19',
      paiement: 'aucune dépense effectuée',
    },
    cumulDepenseMesure: SPENT,
    plafondOutilActuel: CAP_NOW,
    margeSecuriteOutil: SAFETY,
    resteSousPlafondActuel: +(CAP_NOW - SAFETY - SPENT).toFixed(4),
    plafondNecessaire: neededCap,
    autorisationRequise: `Relever budget.maxSpendPollen de ${CAP_NOW} à ${Math.ceil(neededCap * 20) / 20} ; le solde payant (${BALANCE.paid}) couvre ${withMargin} sans recharge.`,
    strategies,
  },
  licences,
  controles,
};

const prompts = {
  phase: '13.4.2',
  modele: 'flux.2-pro',
  styleBase: BASE,
  planches: [...sheetsOut, ...previous.planches.filter((x) => x.id.startsWith('R'))],
  heros: singlesOut,
  lots: [...batches, ...previous.lots.filter((l) => l.id.startsWith('lot-4-') || l.id.startsWith('lot-5-'))],
  avertissement: 'Rien n’a été lancé. Lancer un lot exige l’autorisation écrite de l’utilisateur et le relèvement du plafond de l’outil.',
};

const w = (p, c) => {
  mkdirSync(dirname(p), { recursive: true });
  writeFileSync(p, c);
};
w(join(ROOT, 'docs/ressources/premium-13-4-2-catalogue.json'), JSON.stringify(catalogue, null, 2) + '\n');
w(join(ROOT, 'tools/imagegen/premium-prompts-13-4-2.json'), JSON.stringify(prompts, null, 2) + '\n');

const md = [];
md.push(
  '# Catalogue graphique premium — phase 13.4.2',
  '',
  '> Généré par `node tools/imagegen/premium-13-4-2.mjs`. **Aucune génération lancée, aucune dépense.** Relevé du 2026-12-19.',
  '',
);
md.push('## 1. État réel de l’usage', '', usage.constat, '');
md.push('| Écran | Emplacement prévu |', '| --- | --- |', ...usage.interfaceCible.map(([a, b]) => `| ${a} | ${b} |`), '');
md.push(...usage.regles.map((r) => `- ${r}`), '');
md.push('## 2. Doublons éliminés', '', ...replaced.map(([a, b]) => `- **${a}** — ${b}`), '');
md.push(
  '## 3. Familles et identité',
  '',
  '| Famille | Identité visuelle | Où elle apparaît |',
  '| --- | --- | --- |',
  ...Object.values(FAMILIES).map((f) => `| ${f.nom} | ${f.identite} | ${f.ou} |`),
  '',
);
md.push('Échelle de rareté commune à toutes les familles : ' + catalogue.echelleRarete.join(' → ') + '.', '');
md.push(
  '## 4. Les 50 icônes',
  '',
  `P1 : ${catalogue.parPriorite.P1} · P2 : ${catalogue.parPriorite.P2} · P3 : ${catalogue.parPriorite.P3}. Rendu héros (case seule) : ${heroes.length}.`,
  '',
  '| Id | Famille | Libellé | P | Héros | Utilité |',
  '| --- | --- | --- | --- | --- | --- |',
  ...I.map((x) => `| \`${x.id}\` | ${FAMILIES[x.famille].nom} | ${x.libelle} | P${x.priorite} | ${x.hero ? 'oui' : ''} | ${x.utilite} |`),
  '',
);
md.push(
  '## 5. Planches et lots',
  '',
  '| Planche | Grille | Icônes |',
  '| --- | --- | --- |',
  ...sheetsOut.map((s) => `| ${s.id} | ${s.grille}×${s.grille} | ${s.icones.join(', ')} |`),
  '',
  '| Lot | Contenu |',
  '| --- | --- |',
  ...batches.map(
    (b) => `| ${b.id} | ${b.objet} (${b.planches.join(', ') || '—'}${b.singles.length ? ' ; héros : ' + b.singles.join(', ') : ''}) |`,
  ),
  '',
  'Prompts complets : `tools/imagegen/premium-prompts-13-4-2.json`.',
  '',
);
md.push(
  '## 6. Coût recalculé',
  '',
  `Tarifs mesurés : planche 4 MP = ${COST.sheet4mp} ; case seule 1 024² = ${COST.single}.`,
  '',
  `- ${nSheets} planches × ${COST.sheet4mp} + ${heroes.length} héros × ${COST.single} = **${base} pollen**.`,
  `- Avec ${MARGIN * 100} % de marge de correction (reprises) : **${withMargin} pollen**.`,
  `- Solde relevé en lecture seule : gratuit ${BALANCE.free} + payant ${BALANCE.paid} = ${(BALANCE.free + BALANCE.paid).toFixed(4)} ; le payant suffit, aucune recharge.`,
  `- Cumul déjà dépensé : ${SPENT} / ${CAP_NOW} (marge de sécurité de l’outil ${SAFETY}) → reste ${(CAP_NOW - SAFETY - SPENT).toFixed(4)} : **le plafond de l’outil doit être relevé** (≥ ${neededCap}) avec l’autorisation de l’utilisateur.`,
  '',
  '| Stratégie | Planches | Cases seules | Base | Avec marge |',
  '| --- | --- | --- | --- | --- |',
  ...strategies.map(
    (s) => `| ${s.nom}${s.recommandee ? ' ✔' : ''} | ${s.planches} | ${s.cellulesSeules} | ${s.coutBase} | ${s.coutAvecMarge} |`,
  ),
  '',
  ...strategies.map((s) => `- **${s.nom}** : ${s.description}`),
  '',
);
md.push('## 7. Contrôles qualité et provenance', '', ...controles.map((c) => `- ${c}`), '');
md.push('## 8. Licences', '', licences.etat, '', ...licences.detail.map((d) => `- ${d}`), '', licences.brouillon, '');
w(join(ROOT, 'docs/PREMIUM-GRAPHICS-13-4-2-CATALOGUE.md'), md.join('\n'));
console.log(
  `${I.length} icônes · ${nSheets} planches · ${heroes.length} héros · base ${base} · avec marge ${withMargin} · plafond requis ${neededCap}`,
);
