# Checklist de mise en service réelle — SMART AUTOPILOT

Version interactive : page **Administration → SMART AUTOPILOT**, section « Checklist de mise en service réelle » (les lignes « vérifié automatiquement » se cochent d'elles-mêmes ; vos cases manuelles restent dans votre navigateur, jamais envoyées). Cette page reprend les mêmes points, en texte.

Rien ici ne s'exécute tout seul : chaque étape est un geste de votre part. **Aucune installation réelle n'a été faite par l'agent de développement** (faux Discord seulement).

## 1. Avant de commencer
- [ ] **Contrôle sans modification** : `mettre-a-jour.cmd -VerifierSeulement` (lecture seule : ne crée ni sauvegarde, ni fichier, ni changement de version ; il lit seulement l'état de Git distant et des migrations).
- [ ] **Mise à jour** : `mettre-a-jour.cmd` (sauvegarde chiffrée obligatoire avant toute modification), puis **redémarrer le bot**.
- [ ] Le bot El Zobbot est **connecté** (vérifié automatiquement) ; le site et le bot affichent la **même version** (`/admin/sante`).
- [ ] Les **écritures du gestionnaire de serveur** sont autorisées (interrupteur fermé par défaut, `/admin/serveur`). Sans cela, aucun salon n'est créé.

## 2. Installation (par vagues)
- [ ] **Analyser** le serveur (lecture seule) — vérifié automatiquement.
- [ ] **Relire** les salons et les aperçus des publications avant de valider.
- [ ] Choisir **« Par vagues »** et ne cocher que la **vague 1 (Technique)**. Installer.
- [ ] Ouvrir Discord : les salons créés sont bien **réservés** (invisibles pour @everyone) quand ils doivent l'être.
- [ ] **Permissions du bot** conformes — vérifié automatiquement.

## 3. Après l'installation
- [ ] Une **première publication** arrive dans le bon salon (« Exécuter maintenant » sur une carte pour ne pas attendre).
- [ ] Le **rapport de fonctionnement** ne signale aucun problème — vérifié automatiquement.
- [ ] La **surveillance permanente** est activée — vérifié automatiquement.
- [ ] Tester l'**arrêt d'urgence** (puis le lever).
- [ ] **Attendre la durée d'observation** (24 à 72 h) avant d'activer la vague suivante.

## Ordre des vagues et durée d'observation
| Vague | Contenu | Observer |
| --- | --- | --- |
| 1 | Technique (accès restreint) | 24 h |
| 2 | Informations du jeu (publiques, volume faible) | 48 h |
| 3 | Opérations du clan | 48 h |
| 4 | Progression | 48 h |
| 5 | Communauté | 72 h |
| 6 | Gestion et finances (accès restreint) | 72 h |

Les automatisations des vagues suivantes sont **configurées mais désactivées** : les activer plus tard ne recrée aucun salon et ne touche à aucun réglage. Le volume attendu de chaque vague est affiché avant l'installation.

## En cas de doute
Suspendre toutes les automatisations (réversible), arrêt d'urgence, `/admin/sante`, `npm run diagnostic` (rapport masqué), retour arrière `revenir-version.cmd` (le mode `-Forcer` exige de taper une phrase de confirmation et crée une sauvegarde fraîche).
