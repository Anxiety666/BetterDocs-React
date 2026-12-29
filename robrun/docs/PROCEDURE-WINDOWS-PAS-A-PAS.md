# Procédure Windows pas à pas — mise à jour puis mise en service

Hypothèse : EL ZOBIUM est déjà installé dans un dossier `robrun` (site + bot). Remplacez `C:\chemin\robrun` par votre dossier. **Site et bot sont mis à jour ensemble par le même script** : ils partagent le même code et la même base ; les migrations ne font qu'**ajouter** (aucune suppression de table ou colonne : contrôlé sur toutes les migrations depuis `5ef872b`).

## A. Avant de commencer (2 minutes)

1. Fermez rien : ne touchez ni à `.env` ni à la base.
2. Ouvrez **PowerShell** (Windows + X, « Terminal »), puis :

```powershell
cd C:\chemin\robrun
git status --short
```

Cette commande doit n'afficher aucun fichier suivi modifié (des lignes `??` sont tolérées). Sinon, ne continuez pas : envoyez la sortie.

## B. Contrôle sans rien modifier

Double-clic sur `verifier-avant-mise-a-jour.cmd`, ou :

```powershell
.\scripts\mettre-a-jour.ps1 -VerifierSeulement
```

Résultat attendu : tout en vert (git, node, npm, configuration, sauvegarde possible, migrations à appliquer listées). Une ligne rouge explique l'action à faire ; ne passez pas à l'étape C avant.

## C. Mise à jour (sauvegarde, code, migrations, redémarrage)

Double-clic sur `mettre-a-jour.cmd`, ou :

```powershell
.\scripts\mettre-a-jour.ps1
```

Le script, dans l'ordre : sauvegarde chiffrée (arrêt si impossible), mémorisation de la version actuelle, récupération de la branche validée, `npm ci`, migrations additives, redémarrage du site **et** du bot dans deux fenêtres, vérification (`/api/health`, migrations, `doctor`). Version précise : `.\scripts\mettre-a-jour.ps1 -Commit <sha>`.

## D. Vérifier que tout est à jour

```powershell
npm run doctor
npm run db:migrate:status
```

Puis dans le site : **Administration → Santé** : la version du site et celle du bot (`0.2.0+<commit>`) doivent être identiques, aucune alerte « bot non redémarré ». Contrôle de vos données : le nombre de membres, d'opérations et l'historique financier sont inchangés (rien n'est supprimé par les migrations).

## E. Revenir en arrière si besoin

Double-clic sur `revenir-version.cmd`, ou :

```powershell
.\scripts\revenir-version.ps1
```

Il vérifie d'abord la compatibilité de la base ; s'il répond « INCOMPATIBLE », gardez la version actuelle et lancez `npm run diagnostic` pour obtenir un rapport anonymisé. N'utilisez jamais `-Forcer` sans avoir lu l'avertissement.

## F. En cas de panne

```powershell
npm run diagnostic
```

Relisez le fichier créé dans `diagnostics` (secrets masqués) avant tout envoi.

## Honnêteté

Ces scripts n'ont jamais été exécutés sur un vrai Windows par l'agent de développement ; ils échouent « fermés » (arrêt sans rien modifier). L'étape B est la première vraie validation.
