# Recette manuelle sur votre Discord réel

Ce que le faux Discord ne prouve pas, c'est à vous de le vérifier. Légende : 🟢 **sans écriture** (lecture seule, sans risque) · 🟡 **environnement isolé** (serveur Discord de test et base de test, jamais le clan réel).
**Règles** : aucun vrai Wipe ; aucun changement financier réel ; n'activez aucune automatisation sur un salon réel avant d'avoir vérifié l'aperçu.

| # | Test | Type | Résultat attendu |
| --- | --- | --- | --- |
| 1 | Connexion au site avec Discord | 🟢 | retour sur le tableau de bord, votre pseudo affiché |
| 2 | Synchronisation des rôles : changer un rôle d'un compte de test, rouvrir le site | 🟡 | permissions mises à jour en moins d'une minute |
| 3 | `/aide`, menu déroulant, fiche d'une commande | 🟢 | embed lisible sur téléphone, liens vers le site |
| 4 | Commandes de lecture : `/profil`, `/finances`, `/classement`, `/banque`, `/serveurs`, `/wipe infos` | 🟢 | réponse privée, sans erreur |
| 5 | Saisie semi-automatique : `/arme`, `/vehicule`, `/loot`, `/comparer` | 🟢 | suggestions pertinentes en moins de 3 s |
| 6 | Boutons ZOBIUM INTELLIGENCE (page suivante, approfondir) ; cliquer avec un autre compte | 🟢 | seul l'auteur peut cliquer ; refus clair sinon |
| 7 | Commande désactivée / sans permission | 🟢 | message qui dit pourquoi, sans détail technique |
| 8 | `/rapporte` avec confirmation, double clic sur « Confirmer » | 🟡 | une seule écriture, second clic refusé |
| 9 | Interaction expirée (attendre 15 min puis cliquer) | 🟡 | message « expirée, relancez la commande » |
| 10 | Redémarrer le bot puis cliquer un ancien bouton | 🟡 | message clair, aucune action fantôme |
| 11 | Automatisations : « Tester » (valeurs fictives) dans un salon de test | 🟡 | message conforme à l'aperçu, sans mention |
| 12 | « Exécuter maintenant » sur une automatisation en lecture seule, salon de test | 🟡 | message avec vraies données, programmation inchangée |
| 13 | Rappels privés : un seul compte de test, MP ouverts puis fermés | 🟡 | MP reçu ; MP fermé = « MP fermé », pas de relance |
| 14 | Départ collectif : planifier puis annoncer dans un salon de test, s'inscrire, annuler | 🟡 | message publié une fois, rôle notifié une fois |
| 15 | Encyclopédie : `/encyclopedie`, une fiche « à confirmer » | 🟢 | fiabilité et source visibles |
| 16 | Notifications financières : activer sur un salon de test, saisir une contribution de test | 🟡 | message vert/rouge, sans motif si désactivé |
| 17 | Coupure Discord (couper le réseau du bot 1 min) puis reprise | 🟡 | aucun doublon à la reprise |
| 18 | Railway : services `web`, `bot`, `migrate` verts, `/api/health` = ok, journaux sans secret | 🟢 | tout vert |

Notez pour chaque ligne : ✔ / ✘ + capture. Un ✘ à signaler avec l'heure et la commande.
