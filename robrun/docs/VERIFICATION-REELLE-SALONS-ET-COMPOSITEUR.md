# Vérification réelle : « Aucun salon » et compositeur du CONTROL CENTER

But : confirmer sur **votre vrai serveur** que le sélecteur de salons et le compositeur fonctionnent. **Rien n'est envoyé sur Discord** tant que vous ne cliquez pas vous-même sur « Envoyer » dans l'étape C (facultative, marquée ⚠).
Aucune dépense, aucun déploiement, aucune écriture automatique.

## A. Le problème « Aucun salon » (lecture seule)

1. Ouvrez `/admin/discord/diagnostic` (droit `discord.channels.view`). Lancez le diagnostic : il lit seulement (serveur, bot membre, intent, droits « Voir les salons », liste des salons) et classe chaque cas :
   - **Salons listés** : le sélecteur doit les montrer (n = nombre affiché).
   - **« Discord injoignable »** (panne, 429, jeton) : le sélecteur affiche cette cause **et un bouton « Réessayer »**, jamais « Aucun salon ». Si vous voyez « Aucun salon » alors que le diagnostic liste des salons : **c'est le bug, notez l'heure et la capture**.
   - **« Aucun salon visible par le bot »** : donnez au bot le droit *Voir le salon* (catégorie ou salon), puis « Réessayer ».
2. Ouvrez `/admin/automatisation` (carte d'une automatisation) puis `/admin/autopilot` : le sélecteur de salon de chaque écran doit afficher les mêmes salons que le diagnostic.
3. Comparez avec `docs/ANALYSE-SELECTEUR-SALONS-13-7-6.md` (causes possibles) et `docs/GUIDE-DIAGNOSTIC-DISCORD-13-7-6.md`.
4. Option terminal (lecture seule, depuis `robrun`) : `npm run recette:discord` (contrôles de lecture ; n'envoie rien sans `--envoyer`).

À me communiquer : la ligne de résultat du diagnostic (sans jeton ni identifiant de serveur), le nombre de salons affichés par le sélecteur, et la capture si « Aucun salon » apparaît.

## B. Compositeur du CONTROL CENTER (sans envoi)

Sur `/admin/discord`, choisissez un salon de TEST (pas un salon public) :
1. Le suivi du salon charge les derniers messages (lecture à la demande, rien n'est copié en base).
2. Zone de texte : écrivez, le **sélecteur d'émojis** s'ouvre/ferme au clavier, insère l'émoji au curseur.
3. Joignez un petit fichier (≤ 8 Mo) : l'aperçu s'affiche ; un fichier dangereux (.exe) est refusé avec explication.
4. L'aperçu type Discord montre le rendu ; les mentions collectives exigent la phrase `CONFIRMER MENTION COLLECTIVE`.
5. Coupez le réseau 5 s (mode avion du PC) puis recliquez : le message d'erreur est clair, le brouillon est conservé.

## C. ⚠ Envoi réel d'un seul message (uniquement si vous l'autorisez)

1. Salon privé de test, message « test EL ZOBIUM », sans mention.
2. Cliquez « Envoyer » une fois : lien de reçu ; vérifiez dans Discord. Re-cliquer ne doit **pas** créer de doublon (clé d'idempotence).
3. Le journal du centre doit montrer l'action sans contenu.

## D. Résultat attendu / à signaler

| Point | OK si | Sinon, me donner |
| --- | --- | --- |
| Liste des salons | égale au diagnostic | capture + heure |
| Panne Discord | cause + « Réessayer » | message affiché |
| Émojis / pièces jointes | fonctionnent, refus clairs | capture |
| Envoi (⚠) | un seul message, lien de reçu | lien du reçu |

Limite : ces vérifications n'ont **jamais été faites par moi sur un vrai Discord** ; le faux Discord ne les remplace pas.
