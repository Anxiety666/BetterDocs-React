# Fonctionnalités à valider sur votre vrai Discord (13.7.6 et 13.7.7)

Tout ce qui suit a été vérifié **uniquement contre le faux Discord** de tests (strict sur les limites d'API, mais pas l'API réelle). Aucune de ces fonctions n'a été exécutée contre un vrai serveur.

## SMART AUTOPILOT (13.7.7)
| # | Fonction | À constater sur le vrai serveur |
| --- | --- | --- |
| 1 | Analyse en lecture seule (`npm run autopilot:analyse`) | Lecture des rôles, salons, membre bot ; pagination des gros serveurs ; aucun appel d'écriture |
| 2 | Calcul de l'accès des salons réservés | Les rôles que le plan juge « autorisés » correspondent aux vraies permissions (overwrites de catégories, héritage) |
| 3 | Création de catégories et de salons | Noms acceptés, ordre, topics, overwrites (réservé = invisible à `@everyone`, visible au bot et aux rôles) |
| 4 | Droits réels du bot | Gérer les salons suffit ; le bot voit bien les salons qu'il crée |
| 5 | Réutilisation d'un salon existant | Détection par nom (accents, emojis, préfixes) |
| 6 | Première publication de chaque automatisation | Mise en page de l'embed, bannières `disc-*` (si le site est en https), pied de page, aucun ping |
| 7 | Contrôle de confidentialité à chaque envoi | Refus d'envoi si un salon réservé devient public |
| 8 | Surveillance et détection d'anomalies | Salon supprimé/renommé, droit du bot retiré : détection dans le délai (5 à 10 min) |
| 9 | Réparation (rattacher/désactiver) | Seulement en autonomie contrôlée, plafonds, mandat valide |
| 10 | Mandat | Perte de droits ou départ de l'administrateur → corrections suspendues (le cache de rôles doit être frais) |
| 11 | Arrêt d'urgence, suspension, restauration | Effet immédiat ; restauration sans suppression |
| 12 | Limites de débit Discord (429) | Création de nombreux salons d'affilée |

## DISCORD CONTROL CENTER et SERVER MANAGER (13.7.3 à 13.7.5)
Temps réel (Gateway), envoi de messages avec pièces jointes, réactions, épingles, sondages, annonces programmées, modération (avertir, timeout, expulser, bannir), rôles, accueil, tickets, recrutement, vocaux temporaires, statistiques, sauvegardes de structure et restauration, SMART AUTOMATION et atelier. Procédure de recette : `docs/RECETTE-SERVEUR-DISCORD-TEST.md` (serveur de **test**, pas votre serveur réel).

## 13.7.6
Sélecteur de salons de SMART AUTOMATION (liste réelle des salons, message « Discord injoignable » distinct de « aucun salon »), diagnostic Discord, recette Windows (`recette.cmd`, jamais lancée sur un vrai Windows par l'agent).

## Hors Discord
OAuth2 réel (jamais exécuté avec de vrais identifiants), Railway (guides seulement), fournisseurs d'IA (aucun appel réel).

## Limites de sécurité connues (non corrigées, documentées)
Voir `docs/RAPPORT-SECURITE-13-7-7.md` : mandat appliqué côté TypeScript et non en SQL ; droits dérivés du cache de rôles ; plafonds horaire/quotidien non atomiques entre deux exécutions simultanées ; audit des actions de suspension/sauvegarde/rejet dans le journal des décisions seulement.
