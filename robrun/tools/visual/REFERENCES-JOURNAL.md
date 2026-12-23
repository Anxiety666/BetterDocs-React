# Journal des références visuelles

## 2026-12-17 — régénération complète (13.2.1)
- **Motif** : références antérieures prises sur un état de démonstration pollué (historique et mémoire de l'assistant visibles) et sur une section dépendant de la date ; jeu de données et horloge non enregistrés. Passage de contrôle avant régénération : 42/51 conformes, 9 écarts relus (diff) : tous dus aux données/état ou à la date, aucun défaut d'interface.
- **Pages modifiées** (9 sur 51, les 42 autres identiques à l'octet près) : pc/encyclopedie, pc/intelligence, iphone-se/{accueil, admin-automatisation, connexion, encyclopedie}, pixel-7/{accueil, admin-automatisation, encyclopedie}.
- **Changement de code associé** : `data-volatile` sur la section « À découvrir aujourd’hui » de l'encyclopédie (aucune autre modification de l'interface).
- **Données** : empreinte `e3dba226b3a16ab6` (copie de `robrun_ui127_test` + tables Assistant* vidées) ; membre de démonstration `cmxmxt6q500057d7qs6sk45ef`.
- **Vérification après régénération** (même base, état de l'assistant remis à zéro) : passage 3 = **51/51** ; passage 4 = 50/51 (pixel-7/live : « Connexion impossible », coupure transitoire du serveur de développement, pas une différence de rendu) ; un passage antérieur avait montré la Banque en cours de chargement (« Calcul du solde… ») sur machine ralentie. Gardes ajoutées dans `visual/pages.spec.mjs` (attente de la fin du calcul du solde ; rechargement, 2 fois au plus, si « Connexion impossible » s'affiche — jamais de masquage). Après ces gardes : live + banque 6/6. **Non démontré** : deux passages complets consécutifs à 51/51 après les gardes (un passage complet dure 7 à 12 minutes sur cette machine) ; à refaire avant de s'appuyer sur la suite en intégration continue.

## v2 — 2026-12-18
- Pages : accueil
- Motif : Revue relue : seul écart = entrée PROGRESSION du menu latéral (phase 13.3, voulue)
- Images modifiées : pc/accueil.png, pixel-7/accueil.png
- Empreinte des données : e3dba226b3a16ab6

## v3 — 2026-12-18
- Pages : encyclopedie-armes
- Motif : Revue relue : vue Inventaire par défaut (phase 13.2.4, voulue) + entrée PROGRESSION du menu
- Images modifiées : iphone-se/encyclopedie-armes.png, pc/encyclopedie-armes.png, pixel-7/encyclopedie-armes.png
- Empreinte des données : e3dba226b3a16ab6

## v4 — 2026-12-18
- Pages : live
- Motif : Revue relue : entrée PROGRESSION du menu + données Steam et dépêche du cache de démonstration, sans changement d'interface
- Images modifiées : iphone-se/live.png, pc/live.png, pixel-7/live.png
- Empreinte des données : e3dba226b3a16ab6

## v5 — 2026-12-18
- Pages : progression, progression-accomplissements, progression-defis, progression-titres, progression-objectifs
- Motif : Nouvelles pages PROGRESSION 13.3.1 : première référence sur le jeu de démonstration enrichi fictif
- Images modifiées : iphone-se/progression-accomplissements.png, iphone-se/progression-defis.png, iphone-se/progression-objectifs.png, iphone-se/progression-titres.png, iphone-se/progression.png, pc/progression-accomplissements.png, pc/progression-defis.png, pc/progression-objectifs.png, pc/progression-titres.png, pc/progression.png, pixel-7/progression-accomplissements.png, pixel-7/progression-defis.png, pixel-7/progression-objectifs.png, pixel-7/progression-titres.png, pixel-7/progression.png
- Empreinte des données : e3dba226b3a16ab6

## v6 — 2026-12-18
- Pages : progression-classements, progression-historique, progression-saisons, admin-progression
- Motif : Nouvelles pages PROGRESSION 13.3.1 : première référence sur le jeu de démonstration enrichi fictif
- Images modifiées : iphone-se/admin-progression.png, iphone-se/progression-classements.png, iphone-se/progression-historique.png, iphone-se/progression-saisons.png, pc/admin-progression.png, pc/progression-classements.png, pc/progression-historique.png, pc/progression-saisons.png, pixel-7/admin-progression.png, pixel-7/progression-classements.png, pixel-7/progression-historique.png, pixel-7/progression-saisons.png
- Empreinte des données : e3dba226b3a16ab6

## v7 — 2026-12-18
- Pages : accueil, operations, live
- Motif : Revue relue : entrée COMMAND CENTER du menu latéral (phase 13.4, voulue) ; horloge de test fixée (opération à venir) ; données du cache de démonstration pour LIVE, sans changement d'interface
- Images modifiées : iphone-se/accueil.png, iphone-se/live.png, iphone-se/operations.png, pc/accueil.png, pc/live.png, pc/operations.png, pixel-7/accueil.png, pixel-7/live.png, pixel-7/operations.png
- Empreinte des données : e3dba226b3a16ab6

## v8 — 2026-12-18
- Pages : progression, progression-accomplissements, progression-historique
- Motif : Revue relue : entrée COMMAND CENTER du menu latéral (phase 13.4, voulue) ; jeu enrichi re-semé (XP de rattrapage dépendant de l'horloge, empreinte réenregistrée), historique et chiffres du niveau mis à jour
- Images modifiées : iphone-se/progression-historique.png, pc/progression-accomplissements.png, pc/progression-historique.png, pc/progression.png, pixel-7/progression-historique.png
- Empreinte des données : e3dba226b3a16ab6

## v9 — 2026-12-18
- Pages : progression, progression-accomplissements, progression-historique
- Motif : Procédure conforme : base neuve + progression:demo une seule fois (empreinte de0ef344db9f8c57 réenregistrée) ; le re-semis sur la même base donnait un autre état (XP de rattrapage)
- Images modifiées : iphone-se/progression-historique.png, pc/progression-accomplissements.png, pc/progression-historique.png, pc/progression.png, pixel-7/progression-historique.png
- Empreinte des données : e3dba226b3a16ab6

## v10 — 2026-12-23
- Pages : academy, banque, classement, connexion, fiche-guide
- Motif : Revue relue (13.6.1) : entrée « En partie » du menu latéral (13.6), scènes d'en-tête et visuels de profil (13.4.2 à 13.6.1), mention de provenance des illustrations, badges ACADEMY ; interface voulue, données identiques
- Images modifiées : iphone-se/banque.png, pc/academy.png, pc/banque.png, pc/classement.png, pc/connexion.png, pc/fiche-guide.png, pixel-7/academy.png, pixel-7/banque.png, pixel-7/connexion.png
- Empreinte des données : e3dba226b3a16ab6

## v11 — 2026-12-23
- Pages : finances, live, membres, operations, profil-membre
- Motif : Revue relue (13.6.1) : entrée « En partie » du menu latéral (13.6), scènes d'en-tête et visuels de profil (13.4.2 à 13.6.1), mention de provenance des illustrations ; interface voulue, données identiques
- Images modifiées : iphone-se/finances.png, iphone-se/profil-membre.png, pc/finances.png, pc/live.png, pc/membres.png, pc/operations.png, pc/profil-membre.png, pixel-7/finances.png, pixel-7/profil-membre.png
- Empreinte des données : e3dba226b3a16ab6

## v12 — 2026-12-23
- Pages : strategy, encyclopedie
- Motif : Revue relue (13.6.1) : entrée « En partie » du menu latéral (13.6) et visuels d'en-tête ; interface voulue, données identiques
- Images modifiées : iphone-se/encyclopedie.png, pc/strategy.png
- Empreinte des données : e3dba226b3a16ab6
