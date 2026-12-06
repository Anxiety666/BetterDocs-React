<!-- Déplacé à l'identique depuis robrun/CLAUDE.md (lignes 205-214 avant allègement). -->

## Conventions de la phase 3.1 (rôle Recrue)

- **Recrue = lecture seule des finances** : `FINANCE_READER_PERMISSIONS` (`permissions/templates.ts`, valeur fixe) = `dashboard.view`, `members.view`, `contributions.view`, `contributions.leaderboard.view`. **Jamais** d'historique détaillé
  (`contributions.history.view` expose motifs/commentaires/responsables), de détail des membres, d'écriture ni d'administration. Les droits restent **additifs** : un rôle n'est jamais un refus (Recrue + Capitaine = droits du Capitaine).
- **Identifiants officiels** (jamais de noms) : Capitaine `1571924444367028272`, Officier `1571926147065847938` (`FINANCE_ROLES`, inchangés), Recrue `1571926243769581578` (`RECRUIT_ROLE`, **hors** de `FINANCE_ROLES` : le contrat existant des responsables ne change pas).
- **Application explicite** : `inspectRecruitRole` / `applyRecruitRole` (`finance-roles/index.ts`) ; `POST /api/admin/recruit-role` exige `admin.access` + `permissions.manage`, `{confirm:true}` (422 sinon), `removeIncompatible` pour retirer les permissions incompatibles
  (écriture/administration ou consultation sensible hors jeu de la Recrue ; refus `incompatible` sans cette confirmation). Présence du rôle sur le **serveur configuré** vérifiée en direct. Passage obligatoire par `setRolePermissions`. Audit `finance_role.recruit_applied`.
- `GET /api/admin/finance-roles` renvoie `roles` (responsables) + `recruit` ; le panneau (`finance-roles-admin.tsx`) affiche les trois rôles avec un récapitulatif de confirmation.
- Essai navigateur : `test-support/browser-trial-phase3-1.cjs` (base fraîche + `psql` du rôle Recrue avec 2 permissions incompatibles, voir l'en-tête du script ; **tuer `next dev` avant de recréer la base**). Le faux Discord porte le rôle Recrue réel (position 2) et les comptes « Pousse » (Recrue) et « Hybride » (Recrue + Capitaine).
