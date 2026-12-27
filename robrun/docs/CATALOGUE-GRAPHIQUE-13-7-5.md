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
