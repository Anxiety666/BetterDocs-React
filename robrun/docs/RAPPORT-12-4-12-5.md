# Rapport — Phases 12.4 et 12.5 (ZOBIUM LIVE & ACADEMY)

## 1. Stabilisation (12.4)

- `/wipe` vérifié sous le vrai rôle PostgreSQL `robrun_bot` ; concurrence à la modification d'un départ, rôle notifié, 28 braquages (`/loot`, `/braquage`), autocomplétion, `/aide` interactive et commandes sous les rôles de production : corrigés et testés (commits précédents).
- Annonce du départ : cause racine trouvée (un départ planifié sans salon configuré ne créait jamais de ligne `ClanEventDiscord`, donc n'était jamais publié et ne pouvait plus l'être). `announceDeparture` publie un départ existant sans l'annuler ni perdre d'inscription ; `/wipe annoncer`, bouton « Publier sur Discord », aperçu, statuts, relance, aucun doublon. Aucune écriture financière.

## 2. ZOBIUM ACADEMY

5 parcours (Recrue, Combattant, Vétéran, Expert, Commandement), 18 modules intégrés, quiz avec corrections expliquées (réponses jamais envoyées avant soumission), progression facultative, favoris, recherche, propositions de membres relues par le staff. **Aucun rôle Discord n'est jamais attribué** (test dédié). Aucune permission nouvelle (catalogue = 45). Le bot n'a aucun droit sur les tables Academy*.

## 3. ZOBIUM LIVE

Actualisation MetaForge contrôlée (quotas, délai minimal), historique des changements, comparaison ancien/nouveau, corrections manuelles préservées, fiches « à revérifier ». Tout écart devient un brouillon à valider : **jamais de publication automatique**. Source indisponible = signalé, jamais de donnée inventée.

## 4. ZOBIUM INTELLIGENCE — benchmark indépendant

- Nouveau jeu `HELD_OUT_4` (48 questions inédites : FR/EN, fautes, pièges, enchaînements, sans réponse), écrit **avant** toute modification du moteur.
- **Premier passage, publié tel quel : 62,5 % (30/48)** (commit 0aeeb6d).
- Corrections ensuite : garde-fou (données du clan, suppression de fiche, heure, codes promo), synonymes FR/EN, questions de mécanique distinguées du comparateur chiffré. Résultat après correction : 79,2 % (38/48) ; global 94,1 % (253/269). **Ce second score n'est plus indépendant** ; aucune régression sur les jeux antérieurs (validation 3 inchangée à 89,3 %).
- Échecs restants (10) : surtout des manques réels de contenu (vol de voiture, réparation, sauvegarde de progression, séparation des serveurs, contenu du sac de départ), laissés en « pas de réponse fiable » plutôt qu'inventés.

## 5. Recherche et contenu

- Réellement lus : MetaForge et l'API Steam (via l'application), un guide de joueur Steam (`steam-guide-debutant`). Langues explorées par la recherche : EN, FR, RU, JA ; seules les pages accessibles ont été lues.
- Ajouts : 2 fiches « à confirmer » (`meca-limite-policiers-ville`, `guide-points-a-confirmer`), une seule source chacune.
- Contradictions/doutes : valeurs « actuelles » de guides de joueurs (ex. plafond de policiers) non confirmées par le centre d'aide officiel.
- Lacunes : voir ci-dessus ; les questions sans réponse remontent dans l'administration de l'assistant.
- Domaines bloqués (non lus) : www.keengamer.com, www.playnews.gg, powerupgaming.co.uk, onepiece.gg, gamerblurb.com, thegameswiki.com, neonsect.com, grindnstrat.com, boostroom.com, gamesfuze.com, www.iggm.com, overgear.com, www.u4gm.com, www.theclick.gg, vgtimes.ru, gamerch.com, www.gamingdeputy.com.

## 6. RGPD et sécurité

Export, inspection et anonymisation couvrent progression, favoris et propositions (migration additive `20270106100000`). Aucun appel à une IA payante, aucune donnée privée envoyée à l'extérieur.

## 7. Revue de sécurité indépendante (sous-agent `security-reviewer`, lecture seule)

Aucune faille critique. Corrigé après la revue :

- **LIVE (moyenne)** : une mise à jour d'une fiche déjà PUBLIÉE était appliquée dès la détection. Corrigé : la fiche proposée est conservée (`KnowledgeChange.proposed`, migration additive `20270106110000`) et n'est écrite qu'à la validation d'un responsable ; un refus laisse la fiche intacte. Limite : seuls les champs comparés (noms, résumé, données) déclenchent une proposition.
- **Décisions concurrentes** (`reviewChange`, `reviewContribution`) : réclamation atomique, une seule décision et un seul audit.
- **Quiz** : aucune correction renvoyée sans au moins une réponse choisie.

Constatations non corrigées (documentées, à décider) :

- Le bot peut insérer une ligne `WipeDeparture` pour une opération existante et passer ainsi le garde-fou différé : exige un bot compromis.
- Le garde-fou et « aucun droit du bot sur Academy* » ne tiennent que si le rôle `robrun_bot` existe (facultatif) ; sans lui, le bot utilise `robrun_app`.
- Plafonds (5 propositions, 100 favoris) posés « compter puis créer » sans verrou, bornés par le débit ; `ensureAcademyIfEmpty` peut produire une erreur 500 isolée à la toute première requête simultanée ; audit de `refreshKnowledge` hors transaction ; le texte d'une proposition acceptée reste après anonymisation de son auteur (documenté).
- Un changement `NEW` est validé sans afficher le contenu complet dans l'écran de veille.


## 8. Mise à jour du 10/12/2026 — accès réseau autorisé (17 domaines)

L'accès aux 17 domaines listés a été autorisé par l'utilisateur et appliqué à l'environnement. Essais par requêtes simples, sans contournement :

- **Lus** (200) : neonsect.com, boostroom.com, gamerblurb.com, gamingdeputy.com, gamesfuze.com, grindnstrat.com.
- **Refus d'accès automatisé** (403, protection anti-robot, non contournée) : keengamer.com, overgear.com, u4gm.com.
- **Limitation de débit** (429, non insistée) : thegameswiki.com.
- **Non essayés** (hors budget de cette passe) : playnews.gg, powerupgaming.co.uk, onepiece.gg, iggm.com, theclick.gg, vgtimes.ru, gamerch.com.

Contenu ajouté (toujours `TO_CONFIRM`, une source chacun, aucune valeur inventée) : fiches `meca-banque-foreuse-et-contradictions` et `guide-glass-cutter-oeuf-galerie`, et la liste des désaccords dans `guide-points-a-confirmer` (recette de la foreuse : caméra + 2 clés USB + 50 000 $ contre une seule clé USB ; gain du coffre ≈ 424 000 $ contre le butin potentiel maximal de la base ; argent déposé réinitialisé au Wipe). Quatre sources ajoutées au registre `sources.ts` avec les URL réellement lues.
