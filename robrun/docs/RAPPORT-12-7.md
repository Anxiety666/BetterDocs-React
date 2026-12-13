# Rapport phase 12.7 — Consolidation, ergonomie et expérience utilisateur (poursuite et finalisation)

Aucune règle financière, permission, règle RGPD ni migration n'a été modifiée. Aucune permission nouvelle (catalogue = 45). Aucun service payant, aucun envoi Discord réel.

## Lot 1 — Administration et simplicité

- Centre d'administration : bloc « Premiers réglages » (bot connecté, notifications financières, automatisation active, salon des départs, encyclopédie chargée) avec progression et boutons d'action ; chaque entrée n'apparaît que si le droit de la page cible est détenu. Sections regroupées par usage (« Au quotidien », « Bot, site et contenu »), cartes de chiffres renommées en langage clair.
- Permissions : recherche, filtre « seulement les droits accordés », résumé « N droits dont M sensibles », avertissement « modifications non enregistrées » avec annulation, identifiant technique retiré de l'affichage (texte réservé aux lecteurs d'écran), mention « vous ne détenez pas ce droit ».
- Configuration : navigation par ancres « Sur cette page ».
- Point de sécurité `toDto` (annonces) : vérifié par un test (`phase127-announcement-visibility`) — un lecteur ne reçoit que auteur (nom public), contenu, dates, importance ; jamais d'identifiant Discord ni de rôles ciblés ; une annonce ciblée sur un autre rôle reste invisible.
- Non traité : repliement des sections avancées des formulaires de configuration et pages rappels/opérations (voir limites).

## Lot 2 — Refonte d'El Zobbot

- `/aide` : fiche détaillée pour **chacune des 34 commandes** (pour qui, droit requis, usage, exemples à copier, options, bon à savoir), menu déroulant de fiches par catégorie, commandes du staff repérées (🛡️) et distinguées des commandes joueurs.
- Titres et hiérarchie harmonisés (`headline`) pour finances, classement, renseignements, départ collectif, confirmations et annulations ; messages d'erreur/confirmation conservés (tests).
- Autocomplétions armes/clés/objets/braquages vérifiées sur la base de démonstration (synonymes FR/EN) ; point faible connu : « pistolet » classe un PDW avant les pistolets.
- Tests : `phase127-help-sheets` (5), `phase4-commands-read`, `phase124/126-help`, `phase111-bot`.

## Lot 3 — Encyclopédie et Académie

- Trois niveaux **Débutant / Intermédiaire / Expert** regroupant les cinq parcours (Recrue → Débutant ; Combattant, Vétéran → Intermédiaire ; Expert, Commandement → Expert), filtre par niveau, barre de progression par parcours, bandeau « Reprendre/Commencer ».
- Fiabilité des fiches : pictogramme (✓ officiel/recoupé, ≈ testé par la communauté, ? à confirmer, ⚠ obsolète) en plus du texte et de la couleur.
- Test : `phase127-academy-levels`.
- Non traité : refonte du contenu des modules, nouveaux quiz, nouveaux comparateurs (le contenu existant est conservé).

## Lot 4 — ZOBIUM INTELLIGENCE

- Jeu indépendant `HELD_OUT_6` : **104 questions écrites avant toute correction du moteur**. Premier passage publié sans retouche : **73,1 % (76/104)** (`docs/BENCHMARK-VALIDATION-6.md`).
- Corrections structurelles (aucune exception par question) : garde « données en direct » (joueurs connectés, météo, prochaine mise à jour) et refus des effacements en masse ; lexique argot/anglais dans les groupes de synonymes ; un mot n'est plus « inconnu » si un synonyme est documenté ; nombres de joueurs écrits en lettres ; suivis à pronom ne basculent plus vers un comparatif chiffré ; rattachement d'un suivi à la fiche précédente ; un nombre de joueurs suffit à répondre.
- Après corrections : validation 6 = **81,7 % (85/104)** (n'est plus indépendant) ; benchmark global 88,2 % → **91,2 % (362/397)** ; échecs listés dans `docs/BENCHMARK-ASSISTANT.md`. Les cas de la phase 12.6 c02 et h20 restent en échec ; x35 aussi ; x44 et x22 sont corrigés.
- Échecs restants (publiés) : données absentes de l'encyclopédie (clés qui disparaissent, munitions limitées, redémarrage du serveur), comparaison « moins chère / plus chère », suivis dont le tour précédent n'a produit que des guides, « Quel équipement ? » sans contexte. L'assistant préfère « pas de réponse fiable » à une invention.
- Tests : `phase127-assistant-guard`, suites assistant existantes (69 + 33).

## Lot 5 — Performances et solidité (audit)

- Boucles du bot : toutes se replanifient après la fin de l'exécution précédente (pas de chevauchement) ; mémoire bornée (`AssistantSessions` : TTL + plafonds ; `evaluatedSlots` borné au nombre d'automatisations ; files par clé purgées). Reprise après redémarrage : écart de signal de vie enregistré, envois idempotents par repère/nonce.
- Index : toutes les tables interrogées par les boucles ont un index `(status, nextAttemptAt|dueAt|createdAt)`.
- N+1 : seules occurrences = importations d'encyclopédie et revue « Veille » (opérations d'administration rares, non critiques) ; non modifiées.
- Réponse de l'assistant : moyenne ≈ 270 ms, p95 ≈ 835 ms sur 660 fiches (mesure avant/après identique : pas de régression).
- Aucun changement de droits PostgreSQL ; tests sous rôles restreints relancés (voir validation).

## Lot 6 — Validation ergonomique

- Audit des 66 pages (ordinateur + téléphone) : **cibles tactiles trop petites 117 → 0**, autres mesures (petits textes, noms manquants, étiquettes, images sans alternative, débordement, un seul `h1`) = 0.
- Parcours capturés (ordinateur + téléphone) pour : sans rôle, Recrue, membre, Officier, Capitaine, administrateur non technique, administrateur principal (`docs/captures-phase-12-7/apres-final/`). Défauts relevés et corrigés : liens du sommaire légal, résumés pliables et deux liens du tableau de bord trop petits ; barre de progression collée au texte.
- Constats : une Recrue ou un membre sans `wiki.view` reçoit la page « Permission insuffisante » sur l'Académie (comportement voulu : les droits ne sont jamais accordés automatiquement).

## Recherche externe

Autorisation Reddit/YouTube redemandée une fois : refusée par le service d'environnements ; non contournée, sources accessibles uniquement.

## Limites restantes

Aucun test avec un vrai Discord. Sections avancées repliables, pages rappels/opérations/départ collectif, nouveau contenu pédagogique et embeds d'alertes/messages privés n'ont pas été refondus davantage. Détails des mesures : voir rapports de benchmark.
