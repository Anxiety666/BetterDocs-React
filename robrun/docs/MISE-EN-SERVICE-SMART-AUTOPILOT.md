# Mise en service réelle de SMART AUTOPILOT (à faire APRÈS validation de votre part)

Rien n'est modifié sur votre Discord tant que vous n'avez pas validé chaque étape. Aucune dépense n'est engagée par cette procédure. Pré-requis : mise à jour terminée (`docs/PROCEDURE-WINDOWS-PAS-A-PAS.md`), bot en ligne, vous connecté comme administrateur principal. Suivi : bloc « Recette réelle guidée » et « Checklist de mise en service » de `/admin/autopilot`.

## Étape 1 — Analyse (lecture seule)
Site → **Administration → SMART AUTOPILOT** → « Analyser mon serveur ». Le site lit salons, catégories et rôles ; **aucune écriture**. Vous obtenez : ce qui existe et sera réutilisé, les salons manquants recommandés, les 39 automatisations classées (prêtes / déjà en place / bloquées / à décider / exclues) et les paramètres recommandés. Alternative hors site : `npm run autopilot:analyse` (lecture seule, `docs/GUIDE-ANALYSE-LECTURE-SEULE-13-7-7.md`).

## Étape 2 — Personnalisation
Dans le plan : exclure/inclure une automatisation, renommer un salon à créer, choisir un salon existant, regrouper, changer jours/heures/fréquences. Messages, couleurs, illustrations et destinations : Automatisation et atelier de messages.

## Étape 3 — Validation par vous
Relisez le plan. **Rien n'est créé avant votre clic « Appliquer »**, et l'interrupteur d'écriture du gestionnaire de serveur est fermé par défaut : vous l'ouvrez vous-même, en dernier.

## Étape 4 — Installation progressive (vagues)
Choisissez les vagues (ex. vague 1 seule : informations de base). Les automatisations hors vague sont enregistrées **désactivées** et s'activent plus tard sans doublon. Une sauvegarde de configuration est prise avant chaque application ; restauration possible. Commencez par UN salon de test.

## Étape 5 — Surveillance
Rapport de fonctionnement, détection des dysfonctionnements, corrections limitées (rattacher/désactiver), **interrupteur d'arrêt d'urgence** et « Suspendre toutes les automatisations » à tout moment.

## Étape 6 — Recette réelle
Cochez le bloc « Recette réelle guidée » (18 contrôles) dans un salon de test.

## Ce que cela ne fait jamais
Supprimer ou modifier un salon existant, donner un droit Administrateur, mentionner @everyone, envoyer quoi que ce soit en votre nom, dépenser.
