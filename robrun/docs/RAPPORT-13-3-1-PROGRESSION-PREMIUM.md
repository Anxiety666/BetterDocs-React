# Rapport — phase 13.3.1 : PROGRESSION premium

Cette phase **améliore le système livré en 13.3** sans le recommencer. Aucune permission nouvelle (catalogue = 45), aucune table nouvelle, une seule migration additive (`20270210090000_phase1331_progression_privacy`). Aucune dépense, aucune génération d’image, aucun appel LLM, aucune action sur le vrai Discord, aucun changement de nom, aucun déploiement. La phase 13.4 n’est pas commencée.

## 1. Corrections et améliorations (par section de la demande)

| § | Sujet | Résultat |
|---|---|---|
| 1 | Rééquilibrage XP | Courbe `5,3·(n−1)^1,75` : niveau 100 = 16 470 points (avant : 37 285). Très actif niveau 100 en **15,3 mois**, régulier en **≈ 28 mois**, occasionnel niveau 40 à 1 an et 57 à 2 ans. **Quatre courbes comparées** avec le vrai moteur : `docs/COURBES-EXPERIENCE-13-3-1.md`. XP acquis jamais réécrit (le registre est conservé, `legacyXpForLevel` garde l’ancienne courbe). Anti-fractionnement : une seule contribution par membre et par jour du clan compte (aucun montant lu). Prestige : étudié, non implémenté. |
| 2 | Audit accomplissements/défis | 56 paliers et 10 défis audités (`npm run progression:audit` → `docs/AUDIT-ACCOMPLISSEMENTS-13-3-1.md`) ; chaque mesure est bornée au contenu réel (`ceilings.ts`) ; 2 paliers « à venir » (jamais suggérés) ; « Bientôt à portée » sans 0 % ni titre lointain ; « À découvrir » / « Pour démarrer » ; liens d’action directs vers la page utile ; accords du singulier. |
| 3 | Récompenses manquées | Les défis périodiques sont évalués sur toutes les périodes récentes (14 j / 26 sem. / 12 mois, bornées par le début du comptage) : une absence de 7, 30 ou 90 jours ne fait rien perdre ; idempotent ; `occurredAt` conservé pour les saisons. Tests dédiés. Aucun service payant ni permanent. |
| 4 | Refonte premium | Carte de niveau (anneau, titre, barre, semaine), parcours par paliers, prochaines récompenses, vitrine, défi, objectif collectif, galerie de trophées filtrable (rareté, état, famille ; trophées verrouillés distincts, secrets masqués), cartes de défis, saisons identifiables, animations légères désactivables. |
| 5 | Fiche de joueur | `/membres/[id]` : bannière, avatar, niveau, titre, grade réel distinct, ancienneté, trophées favoris, derniers trophées, statistiques, spécialités déduites d’activités vérifiables (≥ 3 actes), progression Académie, finances seulement pour les autorisés (fonctions financières inchangées). |
| 6 | Discord | `/profil` enrichi d’un embed de progression (seulement si la fiche n’est pas publiée, sous `contributions.view`) ; `/niveau` conservé (jamais « 0 % » comme presque débloqué) ; `/progression` STRATEGY intact ; pied `PROGRESSION · mise à jour par le site` sans mention financière ; aperçus visuels + Markdown. |
| 7 | Sécurité / fiabilité | Voir §6. |
| 8 | Ressources graphiques | Catalogue recalculé : **46 icônes raster** (9 emblèmes de niveau, 5 cadres de rareté, 15 emblèmes de trophées, 7 PROGRESSION/classement/saison/podium/clan, 10 univers), 12 planches 2×2, 0,675 pollen estimé, 0,84375 avec 25 % de marge (15 planches). **Aucune génération** : `docs/CATALOGUE-GRAPHIQUE-13-3-1.md`. |
| 9 | Validation visuelle | Voir §5. |
| 10 | Livraison | Ce rapport + archive `EL-ZOBIUM-PROGRESSION-13-3-1-PREMIUM.zip` (non commitée). |

## 2. Comparatif des courbes d’expérience

Tableau complet dans `docs/COURBES-EXPERIENCE-13-3-1.md`. Extrait (jours → niveau atteint, courbe retenue A) :

| Profil | 30 j | 90 j | 365 j | 730 j | Niveau 100 |
|---|---|---|---|---|---|
| Occasionnel | 9 | 15 | 40 | 57 | ≈ 93 mois |
| Régulier | 23 | 42 | 72 | 93 | ≈ 28 mois |
| Très actif | 39 | 58 | 90 | 100 | 15,3 mois |
| Polyvalent | 32 | 55 | 83 | 100 | 20,1 mois |
| Maximum théorique | 49 | 60 | 96 | 100 | 13,0 mois |

Courbes B (`16,7·(n−1)^1,5`) et C (`1,68·(n−1)^2`) atteignent le même niveau 100 mais donnent trop peu de récompenses précoces (C) ou un début trop lent (B) ; A garde un début généreux pour l’occasionnel. Limite : les profils sont des trajectoires simulées, pas des données de joueurs réels.

## 3. Avant / après, galerie, profils, Discord

Captures (dans l’archive, dossier `captures/`) :
- **Avant** (13.3) : `avant/*` (vue d’ensemble, profil membre, administration × ordinateur / iPhone SE / Pixel 7).
- **Après** : `apres/*` — vue d’ensemble, Accomplissements (galerie de trophées), Défis, Titres, Objectifs, Classements, Historique, Saisons, profil de membre, administration × 3 appareils (30 images).
- **Profils fictifs** (`npm run progression:demo`, base « test » seulement) : Nouvelle recrue (`recrue01`), Membre régulier (`faucon`), Vétéran (`milan`), Haut niveau (`corbeau`), Spécialiste Académie (`aquila`), Vitrine complète (`ombre`) + 2 objectifs collectifs, un défi (« Semaine de l’expédition »), une saison fictive.
- **Discord** : `docs/APERCU-DISCORD-13-3-1.md`, `docs/captures-zobbot/groupe-progression-ordinateur.png` et `-telephone.png` (réponses réelles des gestionnaires pour des membres fictifs ; test `phase1331-discord-preview`).

## 4. Performance de la synchronisation (machine de travail, indicatif — pas Railway)

`docs/PERFORMANCE-PROGRESSION-13-3-1.md` : 45 membres à froid 3,9 s ; 100 membres 6,8 s ; 250 membres en 2 passes (9,5 s + 8,3 s) ; passe tiède ≈ 24–27 ms/membre (3,6 s pour 150) ; classement 2–5 ms, vue d’ensemble 30–61 ms, vue clan 13–14 ms. La synchronisation globale est bornée (150 membres/passe, budget de temps, intervalle minimal de 5 min, verrou non bloquant).

Lighthouse (build de production local, 2 passes, `tools/lighthouse.mjs`) : **PROGRESSION, Accomplissements et Défis : performance 100 / accessibilité 100 / bonnes pratiques 100** (LCP 191–256 ms ordinateur, ≈ 710 ms mobile, CLS ≤ 0,001) ; connexion 100/100/100 (LCP 481 ms ordinateur, 1,9 s mobile). Limites : le cache du navigateur persiste entre les passes (poids JS sous-estimé) ; la page « accueil » n’est pas mesurable avec la session minée.

axe-core : **0 violation** sur PROGRESSION (vue d’ensemble + 7 onglets), profil de membre et administration × 3 appareils (30 exécutions ; 1 à 2 « à vérifier » par page, relus).

## 5. Validation visuelle

- Jeu de démonstration d’origine : **51/51 deux passages consécutifs** (10,9 min et 11,8 min), empreinte `e3dba226b3a16ab6`.
- Jeu enrichi PROGRESSION (nouvelles pages ajoutées aux références) : **27/27 deux passages consécutifs** (1,6 min chacun), empreinte `e39f16c9b3e9b06b`.
- `visual:verify` : **78 références conformes au manifeste (v6)**. Acceptation toujours manuelle, jamais automatique ; procédure « deux jeux de données » dans `tools/visual/PROCEDURE.md`.
- Défauts trouvés et corrigés pendant les captures : lignes « À découvrir » écrasées sur mobile, accord du pluriel (« 1 opérations »), colonne vide de la vue d’ensemble, boutons concaténés, saisons/classements désactivés dans la démonstration.

## 6. Revue de sécurité

Revue indépendante en lecture seule (sous-agent `security-reviewer`) puis corrections (commit `96df938`) :

| Constat | Gravité | Traitement |
|---|---|---|
| Annonce Discord d’un trophée dérivé de l’XP complète (niveau, semaines actives, défis, objectifs) | Moyenne | **Corrigé** : ces trophées ne sont plus annoncés dans un salon (`notify.ts`), test ajouté. |
| Podium des saisons calculé sur l’XP complète | Moyenne | **Corrigé** : sans `contributions.view`, points et rang sont recalculés sur l’expérience publique ; test ajouté. |
| Simulation de reprise : top 10 en XP complète | Basse | **Corrigé** : liste masquée sans `contributions.view` (l’empreinte reste calculée sur les données complètes). |
| Membres partis dans classements/podium | Potentiel | **Corrigé** (filtre `inGuild`) + test. |
| Identifiants Discord d’acteurs dans `historyLog` (vue admin) | Potentiel | **Corrigé** : `by` retiré de la réponse. |
| Concurrence de `applyHistory` | Potentiel | **Corrigé** : contrôles `pending` et `from` refaits sous le verrou. |
| `consider: contributions.view` absent (classements, saisons) | Recommandation | **Corrigé** (fraîcheur des droits). |
| Contournement indirect par configuration (défi/règle favorable) par un administrateur | Potentiel | **Non corrigé** : tracé en audit ; décision de politique à prendre (voir limites). |
| Attribution manuelle sans clé d’idempotence (double clic, ≤ 1 000 pts, audité) | Recommandation | Non corrigé. |
| Notification bloquée à `PENDING` après `MAX_ATTEMPTS` sans passage en `ERROR` | Recommandation | Non corrigé (aucun doublon ni fuite ; ligne simplement jamais envoyée). |
| Points `trophy.award` de trophées dérivés inclus dans l’XP publique | Recommandation | Non corrigé (fuite très faible, documentée). |

Points vérifiés sans anomalie : auto-attribution administrateur refusée (403 `self`), simulation obligatoire (422) et empreinte (409 `stale`/`pending`), pseudonymisation RGPD des acteurs (migration relue), salon vérifié en direct (422/503), notifications sans mention ni doublon, gardes `guardApi`/CSRF/`fresh` présents, 187 gestionnaires sous garde (`check-guards`).

## 7. Résultats des tests et vérifications

- Suite complète : **149 fichiers passés, 1966 tests passés, 14 ignorés** (relancée après les correctifs de sécurité ; 1963 avant, +3 tests de non-régression).
- Suite du rôle PostgreSQL restreint (`robrun_app`/`robrun_bot`) sur `apps/web` et `apps/bot` : **89 fichiers, 1152 tests passés**.
- `prettier --check .`, `eslint .`, `tsc --noEmit`, `check-guards` (187 gestionnaires), `npm run build` : verts.
- CI GitHub : voir l’état du dernier commit dans la note finale.

## 8. Limites connues

- Défis périodiques de l’Académie : irréalisables si le contenu publié est épuisé.
- `/profil` reste sous `contributions.view` ; les autres membres utilisent `/niveau`.
- Références visuelles PROGRESSION : certains paliers évoluent avec les jours (ex. « Fidèle au poste ») ; elles peuvent exiger une régénération un autre jour (procédure documentée). L’XP de rattrapage de la démonstration dépend de l’horloge réelle : ne pas re-semer entre deux passages.
- Mesures de performance : machine de travail, non Railway.
- Aucun test avec un vrai Discord ; le faux Discord ne remplace pas une recette réelle.
- Prestige non implémenté ; icônes raster non générées (catalogue + estimation seulement).
