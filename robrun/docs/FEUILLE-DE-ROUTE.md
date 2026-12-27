# Feuille de route

## Phase 13.2 — ZOBIUM INTELLIGENCE 2.0 (en cours)
Voir `docs/ETUDE-ZOBIUM-INTELLIGENCE-2-0.md` (architecture : embeddings dans PostgreSQL sans pgvector, recherche hybride lexicale + vectorielle par fusion RRF, sources Académie/LIVE, état de dialogue persistant). Aucune dépense, aucun LLM payant sans accord.

**Jalon 1 (livré, coût nul)** : table `KnowledgeEmbedding` (migration additive, aucun droit pour le bot), `knowledge/embeddings.ts` (cosinus, fusion RRF, `syncEmbeddings` incrémental par empreinte, `semanticRank`, `hybridSearch` avec repli lexical sûr, fiches PUBLIÉES seulement), commande locale `npm run wiki:embed` (modèle e5-small, hors production, paquet non ajouté aux dépendances). **Non branché au moteur de l'assistant** : le chargement du modèle (≈ 0,5 Go) en production est une décision du propriétaire (coût d'hébergement possible). **Reste** : jeu indépendant n° 10, sources Académie/LIVE, état de dialogue persistant, branchement une fois la décision prise.

## Phase future — Bibliothèque d'icônes premium personnalisées (préparation seulement)
**Statut : catalogue, direction artistique, prompts et estimation prêts ; AUCUNE génération lancée. Toute génération payante exige une autorisation explicite.**

### Objectif
Une vraie bibliothèque d'icônes **raster originales** (pas de SVG, Canvas, CSS ni dessin programmatique déguisés en génération) pour l'identité artistique : 3D réaliste ou semi-réaliste, style inventaire de jeu vidéo premium, matériaux détaillés, éclairage cinématographique maîtrisé, ambiance industrielle et tactique, perspectives et proportions cohérentes, silhouettes reconnaissables, **aucun texte**, aucun nom ni logo (identité provisoire : les icônes doivent survivre au changement de marque). Les pictogrammes fonctionnels (fermer, rechercher, retour…) gardent leurs icônes actuelles.

### Catalogue
`tools/imagegen/icons-catalogue.json` : **158 icônes en 22 catégories** (univers, armes, équipements, catégories d'objets, finances, banque, contributions, classements, membres, grades, opérations, braquages, véhicules, renseignements, Académie, accomplissements, objectifs, récompenses, automatisations, assistant, notifications, emblèmes/médailles/trophées de progression). Les armes et objets sont des **silhouettes génériques** : aucun objet du jeu n'est reproduit.

### Direction artistique et prompts
Bloc de style commun + négatifs dans le même fichier (`style`) ; un sujet par entrée, ajouté par catégorie. Fond gris neutre uni demandé à la génération (les modèles d'image ne produisent pas de canal alpha) puis **détourage local gratuit** (seuil de couleur + masque affiné, à valider sur une planche d'essai ; repli : modèle de détourage local si ses hôtes sont autorisés). Chaque icône est relue à 32/48 px ; seules les illisibles reçoivent une variante « petite taille » regénérée.

### Pipeline technique (prévu)
1. Génération en **planches** (3×3 ou 4×4 icônes cohérentes sur une image) via l'atelier `tools/imagegen` (lots avec budget propre, `run --batch=<id>`).
2. Découpage individuel, détourage, contrôle qualité (netteté, marges, absence de texte).
3. Originaux PNG haute résolution (1024 px) conservés **sans modification** dans `assets/illustrations/icones/originaux/` avec provenance (modèle, prompt, date, empreinte SHA-256, coût) — même principe que `PROVENANCE.json` des scènes.
4. Dérivés WebP avec transparence : 32, 48, 64, 96, 128, 256, 512 px ; Discord : PNG 128/256 px.
5. **Catalogue centralisé** (`icons.json` + composant `<Icon name>` avec `srcset`, chargement différé, dimensions fixes sans décalage) partagé par le site et le bot (embeds : miniatures hébergées sur le site, liens https ; repli sur emoji si indisponible).
6. Tests : toute icône du catalogue existe en toutes tailles, poids plafonné, aucun nom de marque dans les métadonnées.

> **Correction (13.2.1)** : l'hypothèse « coût indépendant du nombre d'icônes par image » ci-dessous est **infirmée** pour flux.2-pro (facturé au mégapixel, plafonné à ≈ 4 MP) — voir `docs/ICONES-COUTS-VERIFIES-13-2-1.md` pour les chiffres vérifiés.

### Estimation des coûts (`node tools/imagegen/icons-plan.mjs`, mesures réelles de l'atelier)
Coûts mesurés par image : flux.2-pro 0,03375 · gpt-image-2 0,05 · seedream-5.0-pro 0,09 pollen. Hypothèse (à vérifier par une seule planche d'essai) : coût indépendant du nombre d'icônes par image.

| Mode | Images | flux.2-pro | +30 % de reprises | gpt-image-2 | seedream-5.0-pro |
| --- | ---: | ---: | ---: | ---: | ---: |
| 1 icône par image | 158 | 5,33 | 6,93 | 7,90 | 14,22 |
| Planches 3×3 | 26 | 0,88 | 1,14 | 1,30 | 2,34 |
| Planches 4×4 | 22 | 0,74 | 0,97 | 1,10 | 1,98 |

**Recommandation** : planches 3×3 en flux.2-pro (≈ 0,9–1,1 pollen, ≈ 6× moins cher qu'une icône par image), précédées d'**une planche d'essai** (≈ 0,034) pour valider cohérence, détourage et lisibilité à petite taille. Budget restant sous l'autorisation actuelle : ≈ 0,40 pollen — **insuffisant pour la bibliothèque complète** : nouvelle autorisation nécessaire. Risque : les planches 4×4 réduisent la résolution par icône (≈ 512 px sur 2048) ; 3×3 donne ≈ 680 px.

### Garde-fous
Aucune génération sans autorisation ; aucun texte/nom/logo ; originaux jamais écrasés ; licences à confirmer comme pour les illustrations (`docs/LICENCES-ILLUSTRATIONS-12-9-4.md`).


## Phase 13.7 — clôture (25/12/2026)

SMART AUTOMATION et atelier Discord livrés ; piste graphique : 102 illustrations d'objets distinctes, bibliothèque graphique complète, audit des animations. Reste hors périmètre : images authentiques de ROB RUN (autorisation écrite requise, `docs/DEMANDES-AUTORISATION-13-7-A-TRANSMETTRE.md`, jamais envoyée), correction des limites SMART listées dans `CLAUDE.md`. La phase 13.8 n'est pas commencée.

## Recette générale (25/12/2026)

Phase 13.8 **non commencée**. Préparée pour que vous testiez vous-même : `recette.cmd` (démonstration fictive ou serveur Discord de TEST), guide interactif (104 tests), bibliothèque graphique (425 ressources), matrice de permissions mesurée en direct (9 identités × 43 pages, 0 écart), outil d'envoi réel avec confirmations, Lighthouse de production locale (`docs/PERFORMANCE-RECETTE.md`), atomicité de l'import/duplication SMART corrigée, checklist avant déploiement. Voir `docs/GUIDE-RECETTE.md`. Prochaine étape : vos retours de recette, puis décision sur le nom/logo, les images du jeu et le déploiement.

## Phase 13.7.1 — graphisme et armurerie (25/12/2026)

46 armes illustrées (Mk1/Mk2/Mk3), 200 illustrations distinctes pour 495 objets, audit graphique des icônes, galeries avant/après. Suite chiffrée (non engagée) : `docs/RAPPORT-DEPENSES-13-7-1.md`. Phase 13.8 non commencée.

## Phase 13.7.5 — DISCORD SERVER MANAGER (27/12/2026, clôturée)

Livré : rôles, salons, accueil/règlement, TICKET CENTER, recrutement, salons vocaux temporaires, statistiques agrégées, sauvegardes avec simulation et restauration sélective, interactions du bot, SMART AUTOMATION étendue (30), navigation croisée avec DISCORD CONTROL CENTER. Audit fonctionnel en navigateur (démo + faux Discord), 9 onglets, PC / iPhone SE / Pixel 7, 3 thèmes de couleur ; 42 icônes premium vérifiées en place, encoche de `salons-categorie` corrigée localement ; 5 des 6 médailles communautaires placées sur des statistiques agrégées (`batisseur` volontairement non placée, `docs/ETUDE-MEDAILLES-COMMUNAUTAIRES-13-7-5.md`). Revue de sécurité indépendante n° 2 (`docs/RAPPORT-SECURITE-13-7-5.md` §4) : 1 faille moyenne corrigée. Jamais testé sur un vrai Discord. **Phase 13.8 non commencée.**
