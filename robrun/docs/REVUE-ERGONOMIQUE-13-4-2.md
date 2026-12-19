# Revue ergonomique — phase 13.4.2

Méthode : skills `ui-ux-pro-max` (priorités accessibilité → tactile → mise en page → navigation), `frontend-design` (un seul moment mémorable par écran, chrome calme) et `unslop` (un élément riche par écran, pas de décor de remplissage) appliqués aux captures réelles de la 13.4.1 (desktop, iPhone SE, Pixel 7). Relues dans cette passe : academy-armes (pc/se), fiche-arme (pc), strategy-comparateur (pc), admin-ressources (p7), commandement (se), encyclopedie (se), live (se), intelligence (p7). Les autres captures restent à relire à la passe visuelle finale, après génération.

## Constats

| # | Écran | Constat | Gravité | Suite |
| --- | --- | --- | --- | --- |
| 1 | Toutes (captures pleine page mobile) | La barre d’onglets du bas (fixe) apparaît au milieu de la page : artefact de capture pleine page, pas un défaut du site | Info | Capturer par défilement ou en fenêtre pour la passe finale |
| 2 | Encyclopédie mobile | Les onglets-puces (Accueil, Objets, Clés, Armes) débordent à droite sans indice de défilement | Moyenne | Ajouter un dégradé de bord ou un indicateur ; à traiter avec l’intégration |
| 3 | Encyclopédie mobile | Les tuiles de catégorie ont des silhouettes vectorielles discrètes : emplacement naturel des icônes d’univers | Opportunité | `GameIcon` en 48 px dans la tuile, sans ajouter de bloc |
| 4 | COMMAND CENTER mobile | La carte « Prochaine opération » occupe plus d’un écran avant les actions ; le décompte est lu en premier, bien | Faible | Garder ; réduire l’espace sous les pastilles |
| 5 | COMMAND CENTER mobile | « Mes missions », « Prochain Wipe », « Vos disponibilités » : trois cartes au même poids visuel | Moyenne | Icônes `cc-missions`, `cc-wipe` comme seul repère distinctif, pas de décor supplémentaire |
| 6 | LIVE mobile | Publications Steam en russe non traduites (voulu : pas de traduction automatique) ; le titre « Update » se répète | Faible | Documenté ; pas de changement |
| 7 | INTELLIGENCE mobile | Bouton « Envoyer » rouge sombre à faible contraste quand le champ est vide (état désactivé) | Faible | Contraste conforme à l’audit axe (0 violation) ; garder |
| 8 | Profils / Progression | Les trophées, médailles et niveaux n’ont que des emblèmes vectoriels : c’est là que le gain visuel est le plus élevé | Opportunité | Galerie de succès + vitrine du profil en premier |

## Plan d’intégration (aucune image ne s’affiche tant qu’elle n’est pas au manifeste)

- Un seul composant (`GameIcon`) ; l’image est porteuse de sens (alt = libellé) ou décorative (alt vide), jamais les deux.
- Priorité d’intégration : (1) galerie de succès et vitrine du profil (niveau, médaille, trophée), (2) cartes d’univers de l’accueil, (3) en-têtes de page, (4) COMMAND CENTER, (5) états vides, (6) vignettes d’embed Discord.
- Pas de nouvelle section ni d’illustration décorative ; pas d’icône à côté d’un montant.
- Mobile : icône 32–48 px ; rareté lisible sans couleur seule (libellé + matière).
