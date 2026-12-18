# Catalogue graphique de la progression — phase 13.3

**Aucune génération d'image, aucune dépense, aucune ressource aux droits incertains n'est déployée.** Le site utilise des visuels
**vectoriels originaux provisoires** (`apps/web/src/components/progression/trophy-art.tsx`) ; chaque emplacement final est prêt à recevoir
une image raster semi-réaliste dès qu'une autorisation de dépense et la confirmation des droits seront données.

## Mécanisme d'emplacements

- Manifeste `apps/web/src/lib/progression-art.manifest.json` : `{ "<clé du trophée>": "<fichier>" }`, fichiers sous `apps/web/public/progression/`.
  Vide aujourd'hui. Une entrée absente = médaille vectorielle (jamais une image cassée).
- Rareté (Commun → Légendaire) = forme + palette (`RARITY_STYLE`) : disque, rosace, hexagone, octogone, étoile. L'état verrouillé est
  désaturé ; un trophée secret verrouillé n'affiche ni emblème ni nom.
- Emblèmes vectoriels disponibles : `banner`, `bolt`, `book`, `cap`, `coin`, `cycle`, `flame`, `link`, `peak`, `quill`, `scroll`, `star`,
  `target`, `time`, `secret`.
- Aucune image du jeu : conforme à `docs/RAPPORT-13-2-3-ASSETS.md` (droits non établis).

## Revue des 47 icônes « A » et des 17 « B » au regard de la phase 13.3

Source : `docs/ICONES-REVUE-158-13-2-4.md` (décisions inchangées : aucune génération lancée).

| Besoin de la phase 13.3 | Icônes du catalogue concernées | Niveau | Solution provisoire en production |
| --- | --- | --- | --- |
| Emblèmes de niveau (5 tranches : Recrue, Combattant, Vétéran, Expert, Légende) | `emblème-niveau-1` à `-5` | A | Orbe de niveau en CSS (`.level-orb`) à progression conique, couleur d'univers |
| Médailles de rareté | `medaille-or`, `medaille-argent`, `medaille-bronze`, `ecusson-rare`, `ecusson-epique`, `ecusson-legendaire` | A | `TrophyArt` (5 formes de rareté) |
| Badges de trophées | `badge-bouclier`, `badge-etoile`, `badge-serie`, `medaille-assiduite` | A | Emblèmes `shield/star/cycle/time` du composant |
| Trophées de classement et de saison | `trophee-or`, `trophee-argent`, `trophee-bronze`, `trophee-saison` | A | Numéros de rang stylisés dans les classements ; pas de trophée de saison tant que non généré |
| Récompenses (caisse, coffre, clé, jeton, pack) | `caisse-recompense`, `coffre-tresor`, `cle-doree`, `jeton-bonus`, `pack-surprise` | A | Aucune : la plateforme n'attribue aucun objet ; seules des points et des trophées existent. Emplacements réservés, non utilisés en 13.3 |
| Académie | `diplome-scelle`, `parchemin-niveau` | A | Emblèmes `scroll` / `cap` |
| Objectifs collectifs | `drapeau`, `jalon` | B | Losanges d'étapes (`◆`) sur la barre d'objectif ; emblème `banner` pour les accomplissements du clan |
| Univers du site | `communaute`, `encyclopedie`, `academy`, `live`, `intelligence`, `strategy`, `clan-finances`, `administration`, `compte-aide`, `operations` | A | Scènes vectorielles et illustrations déjà en place (phases 12.9.x) ; l'univers « Progression » (`#ee6aa7`) a sa scène vectorielle |
| Grades, banque, finances, contributions, armes, véhicules… | (autres A/B du catalogue) | A/B | Hors périmètre 13.3 : inchangés |

### Décisions de révision

1. Les 5 emblèmes de niveau restent indispensables (A) : ils portent l'identité de la progression. Les conserver en 5 tranches, pas 100 :
   un visuel par niveau n'apporterait rien et multiplierait le coût.
2. Les « récompenses » (caisse, coffre, clé, jeton, pack) sont **rétrogradées de fait** pour la 13.3 : aucun objet ni monnaie n'est
   distribué par la progression. Elles ne doivent être financées que si une phase future introduit de vraies récompenses.
3. `trophee-saison` n'a de sens qu'avec les saisons activées ; à financer avec le lot suivant, pas avant.
4. Les 17 « B » (dont `drapeau`, `jalon`) ne sont pas nécessaires : le dessin vectoriel suffit.
5. Aucune des 64 icônes A+B n'est générée : estimation inchangée, niveau A ≈ 0,675 pollen, A+B ≈ 0,9 pollen (`docs/ICONES-REVUE-158-13-2-4.md`).
   **Aucune recharge ni dépense n'est effectuée ; elles restent soumises à l'accord explicite de l'utilisateur.**

## Catalogue des visuels par type

| Type | Quantité | Visuel actuel | Emplacement final |
| --- | ---: | --- | --- |
| Trophées (succès à paliers) | voir `docs/CATALOGUE-PROGRESSION-13-3.md` | Médaille vectorielle par rareté + emblème | `public/progression/<clé>.webp` via le manifeste |
| Titres | idem | Texte (honorifique) | Aucun visuel nécessaire |
| Niveaux | 100 niveaux, 5 tranches | Orbe CSS | 5 emblèmes raster (A) |
| Défis | 10 fournis | Pastille de période + barre | Aucun visuel nécessaire |
| Objectifs collectifs | suggestions du catalogue | Barre à étapes | `drapeau`, `jalon` (B, facultatifs) |
| Saisons | à la création | Carte textuelle | `trophee-saison` (A, après activation) |

## Droits

Le style semi-réaliste final sera produit par un vrai modèle d'image sur autorisation ; les droits d'utilisation des sorties de ce
fournisseur ne sont pas établis par écrit (`docs/LICENCES-ILLUSTRATIONS-12-9-4.md`) : **site privé uniquement**, aucun déploiement public.
