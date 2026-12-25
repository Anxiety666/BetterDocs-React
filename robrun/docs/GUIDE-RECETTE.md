# Guide de recette EL ZOBIUM (à lire en premier)

Objectif : vous permettre de **découvrir, tester et valider personnellement** le projet, sans rien risquer sur votre vrai serveur Discord ni sur de vraies données.
Les noms (EL ZOBIUM, El Zobbot) et le logo restent **provisoires** : rien n'est renommé ni redessiné pendant la recette.

## Deux modes, deux niveaux de risque

| Mode | Ce qu'il lance | Discord | Données | Risque |
| --- | --- | --- | --- | --- |
| **Démonstration** (option 1) | Site + faux Discord + base jetable | Un faux Discord local : aucune connexion à Internet requise | Entièrement fictives (14 membres, 3 escouades, 6 opérations, 6 profils de progression, 523 objets, 154 fiches) | Aucun |
| **Serveur de TEST** (option 4) | Site + vrai bot | Un VRAI serveur Discord que vous créez, vide, distinct du principal | Base de recette locale, séparée | Faible : le bot n'agit que sur le serveur de test (voir `RECETTE-SERVEUR-DISCORD-TEST.md`) |

Le bot ne peut pas tourner en démonstration (le faux Discord n'a pas de passerelle) : **pour tester les commandes du bot, il faut le mode « serveur de TEST »**.

## 1. Démarrer sur Windows (démonstration)

1. Installez **Node.js 22 LTS** et **Docker Desktop** (lancez-le, attendez qu'il soit « en cours d'exécution »).
2. Téléchargez ou clonez le dépôt, ouvrez le dossier `robrun`.
3. Double-cliquez **`recette.cmd`**, choisissez **1**.
   - La première fois : `npm install` (quelques minutes), puis une base PostgreSQL jetable démarre (port 5442, jamais celle du développement), les données fictives sont chargées, le site se compile (1 à 2 minutes).
   - Le navigateur s'ouvre sur `http://localhost:3000/connexion`. Utilisez exactement **`localhost`**.
4. Sur la page de connexion, cliquez « Se connecter avec Discord » : le **faux Discord** propose des identités (Le Patron, Ombre, Pousse, Corbeau…). Choisissez-en une ; le tableau du guide interactif dit laquelle utiliser pour chaque test.
5. Pour arrêter : `recette.cmd` → **6**. La base de recette est **recréée à neuf à chaque démarrage** : vos essais ne s'accumulent pas.

Sans Docker : `node scripts/recette.mjs demo --sans-docker --db-url=postgresql://utilisateur:motdepasse@localhost:5432/robrun_recette_test` (la base doit déjà exister côté serveur PostgreSQL ; son nom doit contenir « test » : elle est vidée).

> **Limite honnête** : ces scripts ont été exercés sur Linux (Node, PostgreSQL, faux Discord). **Je n'ai pas pu les lancer sur un vrai Windows ni avec Docker Desktop.** Si `recette.cmd` affiche une erreur, copiez le message (sans secret) : il dit toujours quoi faire.

## 2. Le guide de test interactif

`recette.cmd` → **2** (ou ouvrez `docs/recette/guide-interactif.html`). 104 tests : parcours principaux, **une fiche par page du site** (43) et **une fiche par automatisation** (26). Chaque test indique l'identité à utiliser, un lien direct vers la page, les étapes et le résultat attendu. Vos coches et notes restent dans votre navigateur ; « Exporter » produit un fichier texte à me transmettre.
Il est régénéré par `npm run recette:guide`.

## 3. La bibliothèque graphique

`recette.cmd` → **3** : ouvre `docs/bibliotheque-graphique-13-7/index.html` (425 ressources, fond clair/sombre, tailles, provenance, coût, manquantes). Aucun serveur n'est nécessaire, mais il faut ouvrir le fichier **depuis le dépôt** (il référence `apps/web/public/icons/`).
Les illustrations d'objets sont **génériques et originales** ; aucune image authentique du jeu n'est utilisée (autorisation écrite requise).

## 4. Permissions par rôle

`docs/MATRICE-PERMISSIONS-RECETTE.md` : pour chaque identité de démonstration, la matrice **mesurée en direct** de chaque page du site (ouverte / refusée) comparée à la table de permissions.
Rejouer : démonstration lancée, puis `DATABASE_URL=… npm run recette:permissions`. Les rôles réels de votre serveur doivent être revérifiés en mode test (guide, section « Permissions »).

## 5. Tester de vraies automatisations (confirmation avant tout envoi)

1. Dans le site (`/admin/automatisation`), choisissez le salon **du serveur de test** pour une automatisation. Un **test** envoie un message fictif ; **« Exécuter maintenant »** envoie le vrai message : le site demande une confirmation.
2. En ligne de commande : `npm run recette:automatisations -- liste | apercu <clé> | tester <clé> | executer <clé>`. Sans `--envoyer`, rien ne part. Avec `--envoyer`, il faut **en plus** `RECETTE_AUTORISE_ENVOI=OUI`, retaper les 4 derniers chiffres du serveur de test et la phrase `ENVOYER <clé>`. Le serveur du `.env` principal est refusé.
3. Ordre conseillé : voir `docs/RECETTE-DISCORD-REEL.md` (fiche des 26 automatisations).

## 6. Lighthouse sur une construction de production

Résultats et méthode : `docs/PERFORMANCE-RECETTE.md`. Mesure sur la machine de travail (`next build` + `next start`), **pas** celle de Railway.

## 7. Sécurité : recommandations restantes

`docs/RAPPORT-13-7-SMART-ATELIER.md` (section « Recette ») : ce qui a été corrigé (atomicité de l'import et de la duplication, diffusion anonymisée par défaut à l'import, caractères invisibles neutralisés) et ce qui reste ouvert, avec décision.

## 8. Avant le déploiement

`docs/CHECKLIST-AVANT-DEPLOIEMENT.md` : liste à cocher des validations (vous, puis moi) avant toute mise en ligne. **Rien n'est déployé, aucun serveur Railway modifié, aucune recharge, aucun renommage sans votre accord.**

## Ce que la recette ne fait jamais

Aucune génération payante · aucun appel à un modèle de langage · aucun message envoyé à votre serveur principal · aucune restauration de sauvegarde sur la production · aucun Wipe réel · aucun changement de nom ou de logo.
