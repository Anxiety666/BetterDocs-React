# Rapport — phase 13.6.1 : direction artistique premium (lot A), bibliothèque graphique, Discord illustré

Aucune permission, migration, table ni règle métier ajoutée (catalogue = 45). Noms, logo et marque inchangés (identité provisoire). La phase 13.7 n'est pas commencée.

## 1. Production graphique (lot A)
- **Autorisé** : 0,16875 pollen (reprises comprises, sans recharge). **Dépensé : 0,14625** (A1 0,05625 ; A2 refusée par la modération, débit constaté 0 ; A2b 0,05625 ; A3 0,03375). Cumul 1,81375 / 1,90 ; solde payant 0,18625. Détail : `docs/RAPPORT-DEPENSES-13-6-1.md`.
- **8 icônes** générées, détourées localement, lisibles de 16 à 128 px (contrôles clair/sombre dans `assets/illustrations/premium-13-6-1/controle/`) et intégrées : `recompense-caisse`, `vide-recherche`, `erreur-verrou`, `erreur-introuvable`, `erreur-serveur`, `notif-cloche`, `vide-hors-ligne`, `trophee-saison`. Provenance et empreintes : `premium-13-6-1/provenance.json` ; originaux conservés (C2PA intact).
- **Défauts de détourage des anciennes icônes** : 7 retouchées localement (0 pollen), masters d'origine intacts, mesure avant/après dans `docs/ressources/qualite-detourage-13-6-1.json` (0 à retoucher). Les 4 icônes refusées en 13.4.2 sont remplacées (caisse, recherche vide, hors ligne, trophée de saison).
- **Réutilisation d'abord** : table `reutilisation` de `docs/ressources/direction-artistique-13-6-1.json` (niveaux, rangs, médailles, trophées, saisons, titres, cadres, cartes, bannières, missions, objectifs, défis, notifications, En partie, états vides/erreur, Discord) ; 28 icônes encore manquantes (lots B à E) ont une icône de substitution : aucune place vide.
- **Lots B à E** : prompts et file prêts, **jamais lancés** ; coûts exacts et prérequis (nouvelle autorisation + recharge) dans `docs/CATALOGUE-PROCHAINES-GENERATIONS-13-6-1.md` (7 planches = 0,39375 de base, ≈ 0,61875 avec reprises).

## 2. Bibliothèque graphique
`docs/bibliotheque-graphique-13-6-1/index.html` (`node tools/graphic-library.mjs`) : 54 ressources avec aperçus clair/sombre, échelle de tailles, placements, provenance, qualité de détourage, statut de validation, coût ; 28 manquantes montrées comme emplacements pointillés avec leur substitut, prompt, coût et statut « préparée, jamais lancée » ; filtre « à améliorer » ; tableau de réutilisation. Version autonome : option `--standalone`.

## 3. Discord
- Vignettes d'icônes d'univers ajoutées aux constructeurs RÉELS du cœur (automatisations par groupe, opérations, départ collectif, notifications financières, annonces, rappels) et aux embeds d'erreur du bot ; **seulement sur un site https** (sans identifiants ni requête) : sinon le message reste strictement identique à celui d'avant. Jamais en mode anonymisé ; aucune donnée de membre dans l'URL.
- **Galerie avant/après** (PC et téléphone, 139 messages construits, aucun envoi) : `docs/captures-zobbot-13-6-1/{avant,apres}/`. Limite : imitation du thème de Discord, pas son rendu officiel ; non validé avec le vrai Discord.

## 4. Site
Emplacements vérifiés sur le vrai site (démo, PC et iPhone SE) : 404, 403, états vides, recherche encyclopédie vide (jumelles), recherche rapide sans résultat, saisons, page hors ligne du service worker, cloche d'administration. Captures : `docs/captures-13-6-1/`. Le reste du chantier « finition du site » (En partie, recherche universelle, ergonomie mobile, PWA, confidentialité) avait été traité et validé en 13.6 ; **aucun nouveau développement fonctionnel n'a été ajouté** au-delà de l'intégration des icônes : les notifications mobiles restent une étude (`docs/ETUDE-NOTIFICATIONS-MOBILES-13-6.md`).

## 5. Objets ROB RUN
Catalogue de 495 objets maintenu ; **0 image authentique** (aucune autorisation écrite) ; aucune recherche refaite sans nouvelle piste, aucun téléchargement ni extraction ; les illustrations restent des originaux jamais présentés comme des images du jeu.

## 6. Validation
| Contrôle | Résultat |
|---|---|
| Suite complète (`vitest run`) | 182 fichiers passés, **2204 tests passés**, 28 ignorés |
| Rôle PostgreSQL restreint (web + bot) | 107 fichiers, **1291 tests passés** |
| `npm audit --omit=dev --audit-level=high` | 0 vulnérabilité |
| ESLint, tsc, Prettier | propres (une erreur de lint introduite en cours de phase a été corrigée après la CI ; aucune règle désactivée) |
| `npm run build` | réussi |
| axe (PC + iPhone SE : 404, 403, recherche vide, saisons, aide, progression, encyclopédie) | **0 violation** |
| Lighthouse « production locale » (pas Railway), 2 passages | connexion : perf 100/99 (PC/mobile), a11y 100 ; accueil et progression : perf 100, a11y 100 (les pages d'erreur et vides n'ont pas été mesurées par Lighthouse). Mesure indicative : le poids JS de 0 Ko sur certaines pages montre une mesure limitée du chargement hydraté |
| Revue de sécurité indépendante (agent en lecture seule) | **0 faille confirmée** ; 2 risques potentiels (cache du service worker sans contrôle de type sur `/icons` et `/scenes`, aujourd'hui seulement des fichiers statiques publics ; `siteUrl` non normalisé dans d'anciens liens, déjà validé comme URL par la configuration) ; recommandation « appel redondant » appliquée |
| CI GitHub | à confirmer sur le dernier commit (deux commits intermédiaires étaient rouges pour cause de lint, corrigé) |

## 7. Limites
Aucune validation avec un vrai Discord ni sur Railway ; droits sur les illustrations générées : mêmes réserves que 13.4.2 (pas de confirmation écrite du fournisseur) ; Lighthouse en local seulement ; lots B à E non produits faute d'autorisation.
