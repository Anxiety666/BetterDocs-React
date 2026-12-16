# Procédure de test d'El Zobbot sur votre vrai serveur Discord

Durée : ≈ 30 min pour les niveaux 🟢 et 🟡. **Rien n'est envoyé ni modifié sans votre action.** Ce document ne déclenche rien lui-même.

Légende : 🟢 lecture seule, réponse privée (visible de vous seul) · 🟡 écrit une donnée ou publie, **après aperçu + confirmation** · 🔴 à ne **pas** faire en recette.

## Avant de commencer
1. Le bot est en ligne sur le serveur (site → Administration : voyant « Bot » vert) ; les commandes sont enregistrées (apparaissent en tapant `/`).
2. Utilisez **votre compte administrateur principal** (il possède toutes les permissions), puis, pour l'étape 5, un compte de membre ordinaire ou Recrue.
3. Pour tout test qui publie : créez un salon **privé de test** (ex. `#test-bot`), accessible à vous seul et au bot (droits : voir le salon, envoyer des messages, intégrer des liens). N'utilisez pas un salon d'annonces ou public.
4. Gardez le site ouvert à côté (`/admin/automatisation`, `/finances`, `/banque`) pour comparer.

## Étape 1 — 🟢 Aide et présentation (permission : aucune)
| Commande | Résultat attendu |
| --- | --- |
| `/aide` | Message privé : menu déroulant par univers, « Premiers pas », liens vers le site ; seules vos commandes autorisées sont listées |
| `/aide` → choisir une commande | Fiche de la commande (à quoi ça sert, exemple, droits requis) |
| `/site` | Lien vers le site privé du clan |

## Étape 2 — 🟢 Connaissances du jeu (permission : `wiki.view`)
| Commande | Résultat attendu |
| --- | --- |
| `/question texte: quel braquage rapporte le plus` | Réponse sourcée avec fiabilité (Officiel / Recoupé / À confirmer) et boutons réservés à l'auteur |
| `/question texte: bonus des postes de contrôle` | « Pas de réponse fiable » + piste, **jamais une réponse inventée** |
| `/arme` (taper le début d'un nom), `/comparer`, `/vehicule`, `/loot` | Suggestions en moins de 3 s, fiche lisible sur téléphone, « n.d. » si donnée absente |
| `/debutant`, `/police`, `/prison`, `/astuce` | Messages courts avec lien vers la page du site |
| `/equipement budget: 50k`, `/progression` | Calcul privé avec hypothèses affichées |

## Étape 3 — 🟢 Renseignements (permission : `intel.view`)
`/serveurs`, `/joueurs`, `/actualites`, `/wipe infos`, `/wipe estimation` : réponse privée avec source et date ; en cas de panne MetaForge/Steam, message « problème / que faire », pas d'erreur brute. L'estimation de Wipe est toujours étiquetée « estimation ».

## Étape 4 — 🟢 Finances en lecture (permissions : `contributions.view`, `contributions.leaderboard.view`, `contributions.history.view`, `treasury.view`)
`/profil`, `/finances`, `/classement`, `/historique`, `/banque` : réponse privée ; les chiffres doivent être **identiques à ceux du site**. La banque affiche « solde calculé », jamais le solde réel du jeu. Avec un compte sans ces droits : message qui explique le refus, sans détail technique.

## Étape 5 — 🟢 Droits d'un membre ordinaire
Avec un compte ordinaire/Recrue : `/aide` ne liste que les commandes permises ; `/banque` ou `/rapporte` → refus clair. Retirer un rôle puis réessayer immédiatement : refus dans la minute (les droits sont recalculés à chaque commande).

## Étape 6 — 🟡 Écritures (⚠ modifient les données ; **un joueur de test et de petits montants**)
Pas de montant réel de clan ; l'historique est **immuable** (une erreur se corrige par une écriture d'annulation, elle ne s'efface pas).
| Commande | Effet | Attendu |
| --- | --- | --- |
| `/rapporte joueur: <test> montant: 100 commentaire: test` | Écrit une contribution après confirmation | Aperçu → bouton Confirmer → **un seul** enregistrement ; second clic refusé ; visible sur le site |
| `/depense …` | Idem (dépense) | Idem |
| `/recette`, `/decaissement` | Écrit dans la **caisse du clan** (change le solde calculé) | À éviter ; sinon montant minimal, annulation motivée ensuite sur le site |
Pour annuler un test : site → correction avec motif.

## Étape 7 — 🟡 Départ collectif (⚠ crée une opération + messages)
`/wipe planifier` crée une opération et peut notifier un rôle. **Ne le testez que dans le salon de test, sans rôle mentionné.** `/wipe annoncer` : aperçu, puis publication dans le salon choisi (une seule fois). `/wipe annuler confirmer: True` prévient les inscrits. Aucun Wipe financier n'est jamais lancé par ces commandes.

## Étape 8 — 🟡 Automatisations (⚠ messages collectifs ; **rien n'est actif par défaut**)
Site → `/admin/automatisation` → une carte → **« Tester »** (valeurs fictives, sans mention, dans le salon de test) : message conforme à l'aperçu. « Exécuter maintenant » envoie les **vraies données** : à n'utiliser que dans un salon privé de test. N'activez aucune automatisation récurrente tant que vous n'avez pas validé l'aspect des messages. Une carte « sensible » dans un salon non réservé demande une autorisation explicite : refusez-la pendant la recette.

## Étape 9 — 🟡 Rappels privés (⚠ envoie de vrais messages privés)
Ne pas envoyer de rappel à d'autres membres. Si vous testez, ciblez uniquement votre propre compte ; vérifiez le bouton « Ne plus recevoir ». Envoi automatique : laissez **désactivé**.

## 🔴 À ne jamais faire en recette
Wipe financier (`/admin/wipe`) · activer toutes les automatisations · mentionner `@everyone` ou un grand rôle · exécuter dans un salon public ou d'annonces · saisir de vrais montants non destinés à l'être · effacement RGPD · modifier les rôles Discord pour « tester ».

## Quoi me renvoyer
Pour chaque ligne : ✔ / ✘ + capture d'écran du message. En cas d'erreur : l'heure, la commande, et la page `/admin/automatisation` → « Diagnostic » (lecture seule). Je ne vois ni vos messages ni votre serveur sans ces retours.
