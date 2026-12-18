#!/usr/bin/env node
// Catalogue DÉFINITIF des 50 icônes originales (phase 13.4.2 PREMIUM GRAPHICS) — PRÉPARATION SEULEMENT : aucune génération, aucun réseau, aucune dépense.
// Entrée : docs/ressources/icones-158-revue.json (47 « A » + 3 « B » retenues). Sorties : docs/ressources/icones-13-4-2-catalogue.json et docs/ICONES-13-4-2-CATALOGUE.md.
import fs from 'node:fs';

const SHEET = 0.05625; // planche 2×2 ou 3×3 de 4 MP (vérifié : 3 planches d'essai = 0,16875)
const SINGLE = 0.03375; // 1 image 1024×1024 mesurée à l'atelier
const rev = JSON.parse(fs.readFileSync('docs/ressources/icones-158-revue.json', 'utf8'));
const A = rev.rows.filter((r) => r.decision === 'A');
const B_PICK = ['operations/carte-tactique', 'braquages/sac-butin', 'renseignements/radar'];
const B = B_PICK.map((k) => rev.rows.find((r) => `${r.category}/${r.icon}` === k)).filter(Boolean);
const rows = [...A, ...B];
if (rows.length !== 50) throw new Error(`50 attendues, ${rows.length} obtenues`);

// Par catégorie : utilité, emplacements, style (déclinaison du style commun), tailles d'usage, priorité, réutilisation.
const CAT = {
  universes: {
    use: 'Identifier un univers du site (menu, en-têtes, accueil) ; remplace le pictogramme en lignes par un objet rendu.',
    where: [
      'Barre latérale et menu mobile (32–48 px)',
      'En-tête de page d’univers (96–128 px)',
      'Accueil : parcours des univers (128–256 px)',
    ],
    style:
      'Objet 3D unique, matières métal brossé et cuir, lumière d’appoint chaude ; teinte d’accent = couleur de l’univers (variable --u).',
    sizes: { master: 1024, usage: [32, 48, 96, 128, 256] },
    priority: 'P1',
    reuse: ['COMMAND CENTER', 'Discord (miniature d’embed 128 px)', 'Quick-nav (Ctrl+K)', 'Pages 404 et états vides'],
  },
  classements: {
    use: 'Récompenses visuelles du classement et du podium.',
    where: ['Page classement (podium, 128–256 px)', 'PROGRESSION : classements (64–128 px)', 'Profil de joueur'],
    style: 'Métaux précieux gravés (or, argent, bronze), reflets maîtrisés, aucune lettre ni chiffre.',
    sizes: { master: 1024, usage: [48, 64, 128, 256] },
    priority: 'P1',
    reuse: ['Embeds /niveau et /defis', 'ZIP de récompenses de saison'],
  },
  grades: {
    use: 'Marquer un niveau de grade ou de progression (chevrons, étoiles, insigne).',
    where: ['PROGRESSION (en-tête, 64–128 px)', 'Profil et annuaire (32–48 px)', 'Classements (32 px)'],
    style: 'Insignes métalliques sur tissu, détail de couture ; lisible dès 32 px (version « petite taille » si besoin).',
    sizes: { master: 1024, usage: [32, 48, 64, 128] },
    priority: 'P1',
    reuse: ['Embeds Discord de progression', 'Cartes de profil'],
  },
  academy: {
    use: 'Récompenses et jalons de ZOBIUM ACADEMY.',
    where: ['ACADEMY : fin de parcours (128–256 px)', 'Cartes de module terminé (64 px)'],
    style: 'Papier épais, cire et ruban ; chaleur de bibliothèque tactique.',
    sizes: { master: 1024, usage: [64, 128, 256] },
    priority: 'P2',
    reuse: ['Notifications de progression', 'Profil (parcours validés)'],
  },
  accomplissements: {
    use: 'Médailles et écussons de rareté des succès.',
    where: ['PROGRESSION : accomplissements (96–128 px)', 'Notifications (48 px)', 'Profil (vitrine, 64 px)'],
    style: 'Médailles émaillées ; la rareté se lit à la matière et à l’éclat (jamais à un texte).',
    sizes: { master: 1024, usage: [48, 64, 96, 128, 256] },
    priority: 'P1',
    reuse: ['Embeds Discord de succès', 'Titres (illustration)'],
  },
  recompenses: {
    use: 'Récompenses de défis, de saisons et d’objectifs collectifs.',
    where: ['PROGRESSION : défis et objectifs (64–128 px)', 'Toasts de récompense (48 px)'],
    style: 'Caisses, coffres et clés ouvragés ; or patiné, bois et acier.',
    sizes: { master: 1024, usage: [48, 64, 128, 256] },
    priority: 'P2',
    reuse: ['Annonces de saison', 'Notifications Discord'],
  },
  'emblemes-progression': {
    use: 'Emblèmes de niveau (1 à 5), saison, série et assiduité.',
    where: ['PROGRESSION : niveau et saisons (96–256 px)', 'Profil (64 px)'],
    style: 'Emblèmes gravés à cinq paliers de richesse croissante ; même silhouette, matière de plus en plus précieuse.',
    sizes: { master: 1024, usage: [48, 64, 128, 256] },
    priority: 'P2',
    reuse: ['Célébration de niveau', 'Embeds Discord'],
  },
  operations: {
    use: 'Illustrer la préparation d’opération.',
    where: ['COMMAND CENTER : création guidée et briefing (96–128 px)', 'Discord : briefing (128 px)'],
    style: 'Accessoires tactiques sur table de planification ; matières mates, lumière rasante.',
    sizes: { master: 1024, usage: [64, 96, 128, 256] },
    priority: 'P3',
    reuse: ['Opérations', 'ACADEMY (modules de préparation)'],
  },
  braquages: {
    use: 'Illustrer le butin et les braquages (sans reproduire d’objet du jeu).',
    where: ['STRATEGY : planificateur de braquage (96–128 px)', 'Encyclopédie : braquages (64 px)'],
    style: 'Objet générique (sac, coffre) en toile et acier ; aucun objet du jeu reproduit à l’identique.',
    sizes: { master: 1024, usage: [64, 96, 128, 256] },
    priority: 'P3',
    reuse: ['Embeds /braquage', 'Accueil (découvertes)'],
  },
  renseignements: {
    use: 'Illustrer RENSEIGNEMENTS et LIVE (veille, serveurs).',
    where: ['INTELLIGENCE et LIVE : en-tête et états vides (96–128 px)', 'Discord : /serveurs (128 px)'],
    style: 'Instruments de veille (radar, antenne) en métal sombre, voyants discrets.',
    sizes: { master: 1024, usage: [64, 96, 128, 256] },
    priority: 'P3',
    reuse: ['LIVE', 'Alertes de statut'],
  },
};

const NAME = (s) =>
  s
    .replace(/^emblème-/, 'emblème ')
    .replace(/-/g, ' ')
    .replace(/^./, (c) => c.toUpperCase());
const icons = rows.map((r, i) => {
  const c = CAT[r.category];
  if (!c) throw new Error(`catégorie sans fiche : ${r.category}`);
  return {
    n: i + 1,
    id: `${r.category}/${r.icon}`,
    name: NAME(r.icon),
    category: r.category,
    utility: c.use,
    placements: c.where,
    style: c.style,
    size: c.sizes,
    priority: r.decision === 'B' ? 'P3' : c.priority,
    reuse: c.reuse,
    level: r.decision,
    estimatedCostPollen: { sheet2x2: +(SHEET / 4).toFixed(6), sheet3x3: +(SHEET / 9).toFixed(6), single1024: SINGLE },
    generated: false,
  };
});

const byPrio = (p) => icons.filter((i) => i.priority === p).length;
const sheets = (n, per) => Math.ceil(n / per);
const p1 = icons.filter((i) => i.priority === 'P1').length;
const rest = icons.length - p1;
const strategies = [
  {
    id: 'S0',
    label: 'Planche d’essai préalable (obligatoire)',
    sheets: 1,
    pollen: SHEET,
    note: 'Une planche 2×2 de 4 icônes P1 pour valider style, détourage et lisibilité avant tout lot ; aucun lot sans relecture.',
  },
  {
    id: 'S1',
    label: 'Économique recommandée : planches 2×2 (≈ 1 000 px par icône)',
    sheets: sheets(50, 4),
    pollen: +(sheets(50, 4) * SHEET).toFixed(5),
    note: '13 planches ; qualité suffisante pour tous les usages jusqu’à 256 px (master 1024).',
  },
  {
    id: 'S2',
    label: 'Très économique : planches 3×3 (≈ 660 px par icône)',
    sheets: sheets(50, 9),
    pollen: +(sheets(50, 9) * SHEET).toFixed(5),
    note: '6 planches ; master ≈ 660 px : acceptable jusqu’à 128 px, juste pour 256 px. À réserver aux P2/P3.',
  },
  {
    id: 'S3',
    label: 'Mixte : P1 en 2×2, P2/P3 en 3×3',
    sheets: sheets(p1, 4) + sheets(rest, 9),
    pollen: +((sheets(p1, 4) + sheets(rest, 9)) * SHEET).toFixed(5),
    note: `P1 (${p1} icônes) en 2×2, le reste (${rest}) en 3×3 : meilleur compromis qualité/coût.`,
  },
  {
    id: 'S4',
    label: 'Premium maximal : 1 icône par image 1024×1024',
    sheets: 50,
    pollen: +(50 * SINGLE).toFixed(5),
    note: 'Aucune découpe ; coût mesuré 0,03375 par image. Seulement si S1 ne donne pas la qualité voulue.',
  },
];
const pipeline = [
  'Prompt de planche (style commun + sujet par case, fond magenta #FF00FF, sans texte ni logo) généré depuis `tools/imagegen/icons-catalogue.json`.',
  'Génération UNIQUEMENT sur autorisation écrite et recharge explicite ; lot avec budget propre (`batch-create` puis `run --batch=<id>`), refus de modération jamais relancé seul.',
  'Découpe automatique de la planche en cases (grille connue), détourage par clé chromatique (`icons-cutout.py`), nettoyage des franges magenta, alpha propre.',
  'Contrôles automatiques : dimension, absence de magenta résiduel, bords nets, contraste à 32 px ; relecture humaine de chaque icône (jamais d’acceptation automatique).',
  'Optimisation : WebP 32/48/64/96/128/256/512 (+ Discord 128/256), SHA-256, dédoublonnage ; ajout au manifeste `game-icons.manifest.json` et à `PROVENANCE.json`.',
  'Intégration sans code : `GameIcon` ne rend rien tant que l’identifiant n’est pas au manifeste ; le jour de l’ajout, tous les emplacements prévus l’affichent.',
];
const out = {
  releve: new Date().toISOString().slice(0, 10),
  note: 'PRÉPARATION : aucune icône générée. Identité provisoire : jamais de texte, de nom, de logo ni d’objet du jeu reproduit.',
  count: icons.length,
  priorities: { P1: byPrio('P1'), P2: byPrio('P2'), P3: byPrio('P3') },
  strategies,
  pipeline,
  icons,
};
fs.writeFileSync('docs/ressources/icones-13-4-2-catalogue.json', JSON.stringify(out, null, 1) + '\n');

const L = [];
L.push('# Phase 13.4.2 — PREMIUM GRAPHICS : catalogue définitif des 50 icônes originales', '');
L.push(
  `Préparation seulement (généré par \`node tools/imagegen/icons-13-4-2.mjs\`). **Aucune génération, aucune dépense, aucune recharge.** Les 50 icônes sont les 47 « essentielles » de la revue des 158 (\`docs/ICONES-REVUE-158-13-2-4.md\`) plus 3 « utiles » (carte tactique, sac de butin, radar). Ce sont des **icônes raster premium rendues en 3D** (matières, lumière), pas des pictogrammes SVG ; elles ne reproduisent **jamais** un objet du jeu (les vraies icônes du jeu relèvent de l'autorisation de Kefir).`,
  '',
);
L.push(`Priorités : P1 = ${out.priorities.P1} · P2 = ${out.priorities.P2} · P3 = ${out.priorities.P3}.`, '');
L.push(
  '## Stratégies de génération économiques (par planches)',
  '',
  '| Stratégie | Planches/images | Coût estimé (pollen) | Remarque |',
  '| --- | --- | --- | --- |',
);
for (const s of strategies) L.push(`| ${s.id} — ${s.label} | ${s.sheets} | ${s.pollen} | ${s.note} |`);
L.push(
  '',
  'Base de calcul : planche de 4 MP = 0,05625 pollen (vérifié par 3 planches d’essai) ; image unique 1024×1024 = 0,03375 (mesuré). **Recommandation : S0 puis S3** (≈ ' +
    (strategies[3].pollen + SHEET).toFixed(3) +
    ' pollen au total), S1 si le résultat 3×3 est jugé trop petit.',
  '',
);
L.push('## Chaîne automatique de détourage et d’optimisation', '');
pipeline.forEach((p, i) => L.push(`${i + 1}. ${p}`));
L.push(
  '',
  '## Les 50 icônes',
  '',
  '| # | Icône | Utilité | Emplacements | Style | Taille (master / usages) | Priorité | Réutilisation | Coût estimé (2×2 · 3×3 · seule) |',
  '| --- | --- | --- | --- | --- | --- | --- | --- | --- |',
);
for (const i of icons)
  L.push(
    `| ${i.n} | \`${i.id}\` — ${i.name} | ${i.utility} | ${i.placements.join(' ; ')} | ${i.style} | ${i.size.master} px / ${i.size.usage.join(', ')} px | ${i.priority} | ${i.reuse.join(' ; ')} | ${i.estimatedCostPollen.sheet2x2} · ${i.estimatedCostPollen.sheet3x3} · ${i.estimatedCostPollen.single1024} |`,
  );
fs.writeFileSync('docs/ICONES-13-4-2-CATALOGUE.md', L.join('\n') + '\n');
console.log(`50 icônes catalogue · P1 ${out.priorities.P1} P2 ${out.priorities.P2} P3 ${out.priorities.P3} · S3 ${strategies[3].pollen}`);
