# Phase 6.2 — RGPD et sécurité des données

## Livré
- **Espace personnel** (Mon profil → « Mes données personnelles ») : consultation, export JSON, demandes (accès, rectification, effacement, limitation, opposition, portabilité), suivi, annulation.
- **Administration « Confidentialité et RGPD »** (`privacy.manage`, sensible, jamais accordée d'office) : demandes, échéances (30 j), simulation d'effacement, statistiques de conservation, historique des traitements, réglages de purge.
- **Conservation** : anciens membres 90 j, IP 6 mois, connexions 12 mois, audit 12 mois (extension justifiée), annonces archivées 24 mois. Purges **désactivées par défaut** ; activation/raccourcissement = proposition + confirmation d'un autre administrateur (déclencheur base). Sauvegardes : aucune durée fixée.
- **Effacement** : pseudonyme aléatoire sans table de correspondance ; montants, dates, totaux intacts ; commentaires/révisions effacés ; messages Discord du bot corrigés ; exclusion pour empêcher la recréation par la synchro.
- **Base** : migration additive `20261213090000_phase62_privacy`, rôle `robrun_privacy`, fonctions SECURITY DEFINER (search_path figé, sans SQL dynamique, PUBLIC révoqué), déclencheurs d'immuabilité conservés.
- Pages légales mises à jour ; boucle de purge du bot (no-op tant que désactivée).

## Revue sécurité (security-reviewer) — corrigé
Dates de demande imposées par la base ; validateur = membre connu ; passage à APPROUVÉ vérifié en base ; confirmation de réglage = exactement la proposition (et proposant/confirmateur connus) ; `coolingOffDays` soumis à double validation ; trace d'intention d'exécution dans l'audit.

## Risques résiduels
- Un accès SQL complet au rôle applicatif (jeton volé) reste le scénario le plus fort : séparer les rôles web/bot et attester les validations (HMAC) serait l'étape suivante.
- Purge `audit` sans distinction de catégorie (désactivée par défaut) ; pas de délai d'attente entre confirmation et premier effet.
- `RolePermission.grantedById` non pseudonymisé ; concurrence de deux validations simultanées (disponibilité, pas sécurité).
- Ré-identification indirecte possible dans un petit clan ; pseudonymes <4 caractères non nettoyés dans les textes libres ; sauvegardes hébergeur non modifiées.
- Un membre sans aucune permission ne peut pas se connecter (règle existante) : il doit passer par le contact de l'éditeur.

## Déploiement
Migration non destructive ; elle crée un rôle (`CREATEROLE` ou superutilisateur requis). Aucune purge active. Variables `LEGAL_*` toujours nécessaires.
