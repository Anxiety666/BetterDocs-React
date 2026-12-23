# Phase 13.7 — étape 1 : réalisations concrètes

Départ : `1cc627c`. Aucune génération, aucune dépense, aucune recharge, aucun déploiement. Le cahier des charges 13.7 n'existait pas par écrit : la phase est cadrée par le message du 23/12/2026 (trois chantiers).

## Chantier 1 — ROB RUN ASSETS
- **Sources** : nouvelle recherche (kit de presse Kefir, wikis, dépôts de modèles 3D, Workshop) : **aucune source autorisée** d'images authentiques ni aucun modèle 3D public avec droit de réutilisation. Conclusion inchangée depuis `docs/RECHERCHE-SOURCES-13-4-1.md` : seule une réponse écrite de Kefir ou de MetaForge débloque l'import (`docs/DEMANDES-AUTORISATION-13-4-1.md`, jamais envoyées sans votre accord).
- **Catalogue** : relevé MetaForge du 23/12 = **495 objets**, identique à celui du 18/12 (46 armes, 17 familles Mk, 30 noms partagés).
- **Inventaire visuel** : nouveau **filtre de rareté** (commun, peu commun, rare, épique, légendaire, mythique) en plus des filtres catégorie, niveau et fiabilité ; liste fermée côté cœur, requête paramétrée (`KNOWLEDGE_RARITIES`), « commun » distinct de « peu commun », valeur inconnue ignorée. Test `phase137-rarity-filter`.
- Aucune représentation générique n'est présentée comme image du jeu (inchangé : silhouettes étiquetées).

## Chantier 2 — Graphisme premium
- **Catalogue chiffré** : 138 créations originales en 12 groupes (SMART AUTOMATION, catégories de l'encyclopédie, gestion du clan, trophées, 100 niveaux, grades, cadres, escouades, saisons, mobile, notifications, Discord) : `tools/imagegen/catalogue-13-7.json`, estimateur en lecture seule `graphics-plan-13-7.mjs`, `docs/CATALOGUE-CHIFFRE-13-7.md`. Constat : les 100 niveaux n'ont aujourd'hui que 5 écussons et 4 anneaux.
- **Audit des SVG décoratifs** : `docs/AUDIT-SVG-DECORATIFS-13-7.md` (à remplacer : catégories d'encyclopédie, médailles de trophées, code vectoriel redondant des scènes ; à garder : interface, graphiques, logo, repli honnête des objets).
- **Autorisation budgétaire groupée** : `docs/AUTORISATION-BUDGETAIRE-13-7.md`. Quest 4,8795 ; enveloppe proposée 3,70 Quest (comparaison de 4 modèles 1,45 + production 1,75 + reprises 0,50). **Les 5 € ne sont pas nécessaires.**

## Chantier 3 — Discord premium
- Vignettes ajoutées aux embeds financiers du bot : **bilan du clan** (`distinction-contribution`), **classement** (`trophee-or`), **banque** (`univers-banque`) ; https seulement, sinon message strictement inchangé ; banque non initialisée sans vignette. Test `phase137-discord-finance-thumbs`.

## En attente de votre décision
Autorisation de l'enveloppe Quest (le reste avance sans elle).
