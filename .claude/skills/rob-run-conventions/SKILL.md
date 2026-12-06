---
name: rob-run-conventions
description: Conventions détaillées de ROB RUN par domaine (membres/annonces, contributions et comptabilité, rôle Recrue, commandes Discord, banque et trésorerie, administrateurs principaux, conventions générales de code, tests et limites connues). À charger avant de modifier ou d'étendre l'un de ces domaines ; inutile pour une tâche sans rapport.
---

# rob-run-conventions

Contenu **déplacé à l'identique** depuis `robrun/CLAUDE.md` (allègement des jetons). Les règles critiques de sécurité, d'intégrité des données et de permissions restent **aussi** dans `robrun/CLAUDE.md` : en cas de doute, la règle la plus stricte s'applique.

**Ne charger que le fichier utile** (un seul `Read`), selon la tâche :

| Tâche | Fichier (dans `references/`) |
| --- | --- |
| Ajouter une permission, route API, modèle Prisma, en-têtes HTTP, scripts npm, conventions générales | `conventions-generales.md` |
| Membres, profil, annonces, configuration du site, signal de vie du bot, thème | `phase-2-membres-annonces.md` |
| Contributions (dons), modèles de permissions, périodes, idempotence, hiérarchie des contributions | `phase-3-contributions.md` |
| Comptabilité individuelle, ratio/net, classement de rentabilité, tableau financier, rôles Capitaine/Officier | `phase-3-compta-finance.md` |
| Rôle Recrue (lecture seule des finances) | `phase-3-1-recrue.md` |
| Commandes Discord (`/profil`, `/rapporte`…), enregistrement, confirmation, réponses éphémères | `phase-4-commandes-discord.md` |
| Banque et trésorerie (solde dérivé, initialisation, rapprochement, `/banque`) | `phase-5-banque-tresorerie.md` |
| Administrateurs principaux (`ADMIN_DISCORD_USER_IDS`), `doctor` | `phase-5-1-administrateurs.md` |
| Écrire ou lancer des tests, mutations, limites connues, variables de test | `tests-et-limites.md` |
| Historique des phases (qui a fait quoi, nombre de tests par phase) | `etat-avancement.md` |

Autres ressources : `docs/GUIDE-INSTALLATION.md`, `docs/RAPPORT-PHASE-*.md` (rapports d'audit par phase, à lire seulement si la tâche les cite).
