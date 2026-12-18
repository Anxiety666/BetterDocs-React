// Pages de référence des outils de contrôle (accessibilité, performance, régression visuelle).
// Uniquement des routes qui existent (voir apps/web/src/lib/routes.ts) ; rôles = comptes du faux Discord de démonstration.
export const BASE = process.env.BASE || 'http://localhost:3000';

/** [rôle, chemin, nom court stable] — le nom sert de clé aux rapports et aux références visuelles. */
export const PAGES = [
  ['membre', '/tableau-de-bord', 'accueil'],
  ['membre', '/annonces', 'annonces'],
  ['membre', '/operations', 'operations'],
  ['membre', '/membres', 'membres'],
  ['membre', '/membres/@premier', 'profil-membre'],
  ['membre', '/profil', 'mon-profil'],
  ['membre', '/encyclopedie', 'encyclopedie'],
  ['membre', '/encyclopedie/recherche?type=WEAPON', 'encyclopedie-armes'],
  ['membre', '/encyclopedie/recherche?q=pistolet&type=WEAPON&tri=nom&vue=liste', 'encyclopedie-liste'],
  ['membre', '/encyclopedie/guide-premiers-pas-evasion-lenny', 'fiche-guide'],
  ['membre', '/academie', 'academy'],
  ['membre', '/live', 'live'],
  ['membre', '/renseignements', 'renseignements'],
  ['membre', '/zobium-intelligence', 'intelligence'],
  ['membre', '/strategie', 'strategy'],
  ['membre', '/strategie?onglet=armes', 'strategy-armes'],
  ['membre', '/encyclopedie/recherche?type=ITEM', 'encyclopedie-objets'],
  ['membre', '/strategie?onglet=equipement&budget=60000&style=polyvalent', 'strategy-equipement'],
  ['membre', '/classement', 'classement'],
  ['membre', '/progression', 'progression'],
  ['membre', '/progression?vue=accomplissements', 'progression-accomplissements'],
  ['membre', '/progression?vue=defis', 'progression-defis'],
  ['membre', '/progression?vue=titres', 'progression-titres'],
  ['membre', '/progression?vue=objectifs', 'progression-objectifs'],
  ['membre', '/progression?vue=classements', 'progression-classements'],
  ['membre', '/progression?vue=historique', 'progression-historique'],
  ['membre', '/progression?vue=saisons', 'progression-saisons'],
  ['membre', '/aide', 'aide'],
  ['capitaine', '/finances', 'finances'],
  ['proprio', '/banque', 'banque'],
  ['proprio', '/admin', 'admin'],
  ['proprio', '/admin/automatisation', 'admin-automatisation'],
  ['proprio', '/admin/rappels', 'admin-rappels'],
  ['proprio', '/admin/configuration', 'admin-configuration'],
  ['proprio', '/admin/sante', 'admin-sante'],
  ['proprio', '/admin/operations', 'admin-operations'],
  ['proprio', '/admin/annonces', 'admin-annonces'],
  ['proprio', '/admin/encyclopedie', 'admin-encyclopedie'],
  ['proprio', '/admin/academie', 'admin-academie'],
  ['proprio', '/admin/veille', 'admin-veille'],
  ['proprio', '/admin/ressources', 'admin-ressources'],
  ['proprio', '/admin/permissions', 'admin-permissions'],
  ['proprio', '/admin/bot', 'admin-bot'],
  ['proprio', '/admin/progression', 'admin-progression'],
];
/** Page publique (sans session). */
export const PUBLIC_PAGES = [['', '/connexion', 'connexion']];
export const DEVICES = ['pc', 'se', 'p7'];
