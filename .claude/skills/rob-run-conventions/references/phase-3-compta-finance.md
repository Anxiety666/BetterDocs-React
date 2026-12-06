<!-- Déplacé à l'identique depuis robrun/CLAUDE.md (lignes 186-204 avant allègement). -->

## Conventions du complément de la phase 3 (comptabilité, rôles financiers réels)

- **Catégorie** : `Contribution.kind` (`CONTRIBUTION` = argent rapporté au clan, `EXPENSE` = argent dépensé/fourni par le clan au joueur ; **jamais une dette contractuelle**). Immuable (trigger
  `Contribution_guard`), défaut `CONTRIBUTION` (l'API sans `kind` reste compatible). Mêmes 5 permissions `contributions.*` pour les deux catégories ; même hiérarchie, idempotence (une clé rejouée avec
  une autre catégorie = 409), corrections/annulations (motif obligatoire, original conservé). L'ancien `/api/contributions/leaderboard` ne compte que `CONTRIBUTION`.
- **Calculs** (`packages/core/src/contributions/finance.ts`, **BigInt exact, jamais de flottant**) : `net = rapporté − dépensé` ; `ratio = rapporté ÷ dépensé` chaîne décimale 4 chiffres (demi-supérieur).
  Cas limites : rapporté > 0 sans dépense → `ratioKind='infinite'` (affiché « ∞ — aucune dépense ») ; rapporté 0 et dépenses > 0 → ratio 0 ; aucune transaction → `unclassified` (« non classé ») ;
  montants identiques → ratio 1, `balanced`. Aucune division par zéro. **Seules les transactions ACTIVES comptent** : une correction remplace le montant, une annulation retire la ligne, rien n'est compté deux fois.
- **Classement** : tri par défaut `ratio` desc (infinis en tête) puis `net` desc ; comparaison **exacte par produits croisés** ; tris `net|earned|spent|count` ; rang calculé **avant** la recherche ; joueurs sans
  transaction listés à part (`unclassified`, membres présents sur le serveur) ; périodes `today|week|month|all|custom` (Europe/Paris) appliquées aux contributions **et** aux dépenses.
- **Tableau de bord** (`GET /api/finance/dashboard`, `contributions.view`) : les classements (meilleurs contributeurs, rentabilité) ne sont calculés que si `contributions.leaderboard.view` est aussi détenue.
  Le bilan net **n'est jamais présenté comme la caisse réelle du clan** (avertissement permanent ; aucune clé « solde/caisse » dans l'API).
- **Rôles financiers réels** (`packages/core/src/finance-roles/`) : `FINANCE_ROLES` (identifiants uniquement, jamais de nom). `inspectFinanceRoles`/`applyFinanceRoles` (`GET/POST /api/admin/finance-roles`,
  `admin.access` + `permissions.manage`) exigent la présence du rôle sur le **serveur configuré** (lue en direct ; Discord injoignable = 503), refusent @everyone et les rôles gérés, ajoutent
  `FINANCE_MANAGER_PERMISSIONS` (= modèle Capitaine, **aucune** permission d'administration) via `setRolePermissions` (hiérarchie, anti-élévation, audit). **Rien n'est appliqué automatiquement.**
- **UI** : `finance-ui.tsx` (indicateurs, `PeriodBar`, ratio/net/statut), `leaderboard-view.tsx` (`/classement`, rentabilité), `finance-dashboard.tsx` (`/finances`), `finance-roles-admin.tsx` (panneau admin).
  Boutons distincts « Ajouter de l'argent rapporté » / « Ajouter de l'argent dépensé » (`contributions-panel.tsx`).
- Essai navigateur : `test-support/browser-trial-phase3.cjs` (base fraîche obligatoire) ; le faux Discord utilise les **vrais identifiants** Capitaine/Officier **sans permissions d'office** (le fondateur les applique dans l'essai).
