# Catalogue graphique chiffré — Phase 13.7.5 (SERVER MANAGER)

> Aucune génération n'a été lancée pour cette phase. Ce document liste les ressources, leur coût estimé et la façon de les financer,
> **pour décision de l'utilisateur** avant toute dépense. Les illustrations sont des créations ORIGINALES générées par IA : jamais
> présentées comme des images du jeu, site privé seulement (droits non confirmés par écrit, voir `docs/LICENCES-ILLUSTRATIONS-12-9-4.md`).

## 1. Soldes et tarifs relevés (`quest-plan`, lecture seule)

| Élément | Valeur |
| --- | --- |
| Solde Quest disponible | **0,5105** |
| Solde payant | **0,18625** (inchangé, jamais touché sans autorisation) |
| Quest dépensé / plafond cumulé de l'outil | 4,7375 / 5,1895 |
| Z-Image Turbo (Quest) | 0,004 par mégapixel ; 1024² ≈ 0,0042 ; 1536² ≈ 0,0094 |
| FLUX.2 Pro (payant uniquement) | 0,05625 par planche de 4 MP (4 objets 2×2) |

Moyenne mesurée aux phases précédentes : **≈ 0,004 par rendu** (124 rendus = 0,496 en 13.7.4), avec ≈ 2,5 rendus par ressource retenue.

## 2. Inventaire existant réutilisable (rien à régénérer)

`emb-discord`, `emb-discord-centre`, `emb-automation`, `emb-command`, `emb-quartier-general` ; `vide-droits`, `vide-historique`, `vide-annonces`,
`vide-salon`, `vide-recherche`, `vide-hors-ligne`, `vide-coffre` ; `mod-avertir|bannir|exclure-temporaire|expulser|signaler|supprimer-message` ;
`annonce`, `annonce-programmee`, `sondage` ; `erreur-verrou|introuvable|serveur` ; `etat-direct|repli|coupe|reconnexion` ; `notif-cloche` ;
scènes `fond-discord-centre`, `fond-admin-console` ; bannières Discord `accueil`, `aide`, `rapport`, `operation`…
Ces éléments servent d'habillage provisoire de `/admin/serveur` ; ils ne sont pas régénérés.

## 3. Ressources manquantes et coût (Z-Image Turbo, reprises comprises)

| Lot | Contenu | Nb | Rendus estimés | Coût Quest |
| --- | --- | --- | --- | --- |
| A | Emblèmes de fonctionnalité : SERVER MANAGER, tickets, recrutement, accueil, vocal, statistiques, sauvegardes | 7 | 21 | 0,088 |
| B | Rôles et salons : hiérarchie, comparaison, attribution, catégorie, texte, vocal, forum, surcharge | 8 | 20 | 0,084 |
| C | Tickets : 5 types (assistance, recrutement, signalement, administratif, finance) + 3 états (ouvert, en cours, clos) | 8 | 20 | 0,084 |
| D | Recrutement : nouvelle, mise en attente, acceptée, refusée | 4 | 10 | 0,042 |
| E | Vocal temporaire : verrou, limite, transfert | 3 | 8 | 0,034 |
| F | Médailles communautaires (arrivées, fidélité, entraide, parole, vocal, bâtisseur) | 6 | 15 | 0,063 |
| G | États : confirmation de restauration, simulation, diff, sauvegarde réussie, import refusé, écritures désactivées | 6 | 15 | 0,063 |
| H | Scènes (PC + téléphone) : SERVER MANAGER, tickets, recrutement, accueil, sauvegardes — 1536 px | 5 | 15 | 0,141 |
| I | Bannières d'embed Discord (1536×640) : tickets, recrutement, règlement, vocal | 4 | 12 | 0,048 |
| | **Total complet** | **51** | **136** | **≈ 0,647** |

Le total complet **dépasse** le solde Quest (0,5105) : il faut hiérarchiser.

## 4. Proposition par priorité

- **Priorité 1 (≈ 0,32 Quest, dans le solde)** : lot A (7 emblèmes), lot I (4 bannières), 3 scènes du lot H (SERVER MANAGER, tickets, accueil), 5 icônes de types du lot C, 4 états du lot G. C'est ce qui fait la différence visible à l'écran et dans Discord.
- **Priorité 2 (≈ 0,16 Quest sur le reliquat 0,19)** : lots B et D (rôles/salons, recrutement). Les lots E et F, les 2 scènes restantes et les 2 états restants (≈ 0,19) attendraient un reliquat de Quest.
- **Plafond d'étape proposé** : 0,52 Quest au total (aucune recharge), arrêt dès que le solde Quest descend sous 0,02.

## 5. Faut-il recharger 5 € ? Recommandation honnête

**Non, pas nécessaire.** Les 5 € alimenteraient le solde PAYANT, pas le solde Quest ; or tout ce qui précède se fait en Quest.
Le seul gain réel de qualité serait des **planches FLUX.2 Pro** (0,05625 par planche 2×2) pour les 3 scènes et emblèmes phares : trois planches = 0,169,
déjà **couvertes par le solde payant actuel (0,18625)** sans recharge, mais cela consommerait ce solde (aujourd'hui à 0,18625 « à ne pas toucher »).
Une recharge de 5 € ne se justifierait que pour une bibliothèque complète de planches FLUX.2 (> 80 planches) : sans bénéfice proportionné ici.

Décision demandée : (1) autoriser la **priorité 1 en Quest** (plafond 0,35) ; (2) autoriser ou non la **priorité 2** (plafond 0,17) ; (3) autoriser ou non l'usage de 0,169 du solde payant pour trois planches FLUX.2 Pro ; (4) aucune recharge.

## 6. Règles d'exécution (inchangées)

Avant toute génération : liste, coûts, plafond validés ; `quest-plan` relancé ; `quest-one` seulement, jamais `run` payant ; code 4 si le solde payant baisse ;
détourage local (`graphics-13-7-2-cut.py`), relecture de CHAQUE planche, provenance dans `assets/illustrations/premium-13-7-5/provenance.json`, test `phase1342-premium-art`,
ajout aux `DISCORD_BANNERS` seulement une fois les images présentes. Les illustrations déjà réussies ne sont pas régénérées.

## 7. Exécution du lot prioritaire 1 (autorisé le 27/12/2026, plafond 0,35 Quest)

- **Réalisé** : 16 icônes (lot A ×7, 5 types de ticket du lot C, 4 états du lot G), 3 scènes (`fond-serveur-manager`, `fond-tickets`, `fond-accueil-serveur`) et 4 bannières Discord (`disc-tickets|recrutement|reglement|vocal`). 33 rendus Z-Image Turbo, **0,132 Quest dépensé** (solde Quest 0,5105 → 0,3785), **solde payant inchangé 0,18625**.
- **Reprises** : 2 rendus supplémentaires pour `ticket-signalement` (graine 42) et 2 pour `ticket-administratif` (graines 43-44) ; `etat-simulation` (graine 46) et `etat-sauvegarde-ok` (graine 47) regénérés sur fond vert avec sujet précisé, car le détourage du premier jet laissait des fragments de sol (ombre portée verte).
- **Détourage** : `tools/imagegen/graphics-13-7-5-cutg.py` (fond vert, composante reliée au bord, trous fermés évalués un à un, dévert limité à la frange, îlots détachés écartés). Défaut résiduel connu et accepté : fine ombre verte au pied de certains emblèmes (invisible dès 48 px).
- **Conservé** : masters PNG (`assets/illustrations/premium-13-7-5/masters/`), originaux, planches de contrôle et WebP 32→512 (`apps/web/public/icons/`, scènes 1280 px dans `public/scenes/`, tous ≤ 125 Ko). Provenance : `assets/illustrations/premium-13-7-5/provenance.json`.
- **Intégré** : onglets du SERVER MANAGER (emblèmes), type de ticket (liste et catégories), sauvegardes (état « sauvegarde ok », simulation, restauration), puce « lecture seule » (`etat-ecritures-off`), fond de page `/admin/serveur`, bannières par défaut des panneaux tickets / recrutement / règlement et du panneau de salon vocal (aucune image sans site https : message inchangé).

## 8. Exécution des lots restants (autorisés le 27/12/2026, plafond 0,35 Quest)

Réalisés : 26 icônes (rôles ×3, salons ×5, recrutement ×4, tickets ×3, vocal ×3, médailles ×6, `etat-diff`, `etat-import-refuse`) et 2 scènes
(`fond-recrutement`, `fond-sauvegardes`). Coût 0,152 Quest, payant 0. Emplacements : arbre des salons et surcharges, détail d'un rôle (hiérarchie,
comparaison, attribution), pastilles de statut des tickets et candidatures, aide du panneau vocal, comparaison et refus d'import des sauvegardes,
bandeaux d'ambiance des zones Accueil / Tickets / Recrutement / Sauvegardes. Les six médailles de communauté sont au catalogue
(`COMMUNITY_MEDAL_ICON`) : leur emplacement (statistiques par membre) n'existe pas dans le SERVER MANAGER, qui ne suit aucun membre individuellement.

## 10. Clôture de la phase (retouches locales, médailles, bibliothèque)

- **`salons-categorie`** : un trou transparent fermé dans le master (composante de 69 × 58 px) a été comblé localement par `tools/imagegen/graphics-13-7-5-fillholes.py` (copie fondue du tiroir voisin, `--clone=0,-260`) ; master et 7 WebP régénérés, vérifiés sur fond clair et sombre ; originaux conservés dans `assets/illustrations/premium-13-7-5/avant/`. Aucune dépense.
- **Médailles communautaires** : 5 sur 6 placées sur des cartes de statistiques agrégées ; `batisseur` volontairement non placée (`docs/ETUDE-MEDAILLES-COMMUNAUTAIRES-13-7-5.md`).
- **Bibliothèque graphique** régénérée (`node tools/graphic-library-13-7.mjs --standalone`) : 928 ressources, 498 intégrées. `node tools/icons-audit.mjs` : 5 icônes non utilisées (`univers-*`, déjà signalées, réservées à des emplacements futurs).
- **Discord avant/après** : galerie des VRAIS constructeurs de panneaux (`buildPanel`, `applicationNotifyBody`) sans bannière (site http : message strictement inchangé) et avec bannière (site https) dans `docs/captures-zobbot-13-7-5/{avant,apres}`.
