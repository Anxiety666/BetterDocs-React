<!-- Déplacé à l'identique depuis robrun/CLAUDE.md (lignes 165-185 avant allègement). -->

## Conventions de la phase 3 (contributions, modèles de permissions)

- **Permissions** : `contributions.view|history.view|leaderboard.view|create|correct`, toutes sensibles, **jamais accordées automatiquement** (ni migration, ni code, ni modèle appliqué
  sans action explicite). `setupPhase3()` (`apps/web/test/phase3-helpers.ts`) crée des rôles de test avec les droits des modèles. Total, historique et classement sont **trois droits distincts** ;
  `getMemberContributionView` ne calcule une section que si l'appelant l'a demandée (le handler l'active selon ses permissions). Corriger/annuler exige `correct` **et** `history.view`.
- **Montants** : `NUMERIC(24,0)`, **chaîne** dans l'API et les DTO, `BigInt` pour valider (`parseAmount`), sommes/rangs en SQL. **Jamais de `Number` ni de `parseFloat` sur un montant**
  (le front ne fait que grouper la chaîne, `lib/money.ts`). Bornes : 1..10¹⁵.
- **Contributions immuables, appliquées par la base** : trigger `Contribution_guard` (pas de DELETE, champs d'origine immuables, annulée = figée, toute modification = `version+1` + révision),
  `ContributionRevision` en ajout seul, rôle `robrun_app` sans DELETE/UPDATE sur l'historique (`01-app-role.sh` + CI). **Jamais de suppression** : annulation avec motif. Une modification
  insère la **révision d'abord** puis met à jour (`revise` dans `contributions/service.ts`). Toute nouvelle écriture sur ces tables passe par ce service.
- **Hiérarchie des contributions** (`contributions/access.ts`) : propriétaire exempté ; pas de don/correction sur soi-même ; rang **strictement supérieur** au plus haut rôle du donateur ;
  positions et rôles du donateur relus **en direct** sur Discord (`authoritativeDecision`), Discord injoignable = 503. L'affichage (`capabilities`) n'est qu'indicatif.
- **Idempotence** : toute création porte une `idempotencyKey` (16–64 car.) unique par enregistreur ; même clé + mêmes données = même don (200), autres données = 409.
- **Périodes** : fuseau du clan `Europe/Paris` (`contributions/period.ts`), semaine = lundi→lundi, fin personnalisée incluse ; classement sur la **date du don**, rang ex æquo (`RANK`).
- **Modèles** : défauts en code (`permissions/templates.ts`), personnalisation stockée (`PermissionTemplate`, versionnée) ; **Membre = consultation seule** (validé serveur). L'application à un rôle
  passe par `setRolePermissions` (hiérarchie, anti-élévation, audit) : ne jamais écrire `RolePermission` ailleurs. Ne jamais créer de rôle Discord ni attribuer de rôle à un membre.
- **Audit** (catégorie `SYSTEM`/`PERMISSIONS`, identifiants et noms de champs seulement, jamais montants ni commentaires) : `contribution.created|corrected|cancelled|hierarchy_blocked|self_blocked`,
  `template.updated|applied|escalation_blocked`.
- **Pas de mesure d'activité** : les dons ne sont jamais présentés comme une mesure exhaustive ; aucune sanction automatique pour faible contribution ; aucune intégration d'argent réel ni d'API ROB RUN.
- Essai navigateur : voir « Conventions du complément de la phase 3 » (**réinitialiser la base entre deux passages**) ; le faux Discord de test crée Capitaine, Officier, Fondateur et des transactions de démonstration.
