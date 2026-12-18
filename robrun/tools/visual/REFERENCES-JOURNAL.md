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
