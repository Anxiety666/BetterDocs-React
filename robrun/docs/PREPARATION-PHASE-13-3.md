# Préparation de la phase 13.3 — niveaux, expérience, défis, trophées, statistiques, objectifs collectifs

Document de cadrage du 17 décembre 2026. **La phase 13.3 n'est pas commencée** : aucune table, aucune route, aucune permission, aucune interface. Seule la courbe de niveaux, en fonctions pures et testées, est prête (`packages/core/src/progression/curve.ts`).

## 1. Principes non négociables (hérités du reste du projet)

- Un niveau, un trophée ou un défi **n'attribue jamais de rôle Discord ni de droit** (comme l'Académie).
- **Aucune expérience n'est tirée d'un montant d'argent** : les finances restent un registre, pas un jeu. Les contributions ne comptent éventuellement que comme « événement » (jamais le montant), et seulement si le membre l'accepte.
- Progression **visible par son propriétaire seul** (aucune permission n'existe pour consulter celle des autres, comme pour l'Académie) ; le classement par expérience est **facultatif et désactivé par défaut**.
- Objectifs collectifs : **agrégats anonymes**, jamais de ligne par membre.
- Tout est désactivé par défaut, auditable, couvert par l'export/l'effacement RGPD ; aucune notification Discord collective sans les garde-fous existants (salon réservé, confirmation, anti-spam).
- Catalogue de permissions inchangé (45) tant qu'une décision explicite n'en crée pas : proposition = réutiliser `wiki.manage` pour configurer, `wiki.view` pour consulter.

## 2. Courbe de niveaux (prête)

Cumul pour atteindre le niveau n : `50·n·(n−1)` (niveau 2 = 100 XP, 5 = 1 000, 10 = 4 500, 50 = 122 500). 50 niveaux, plafond au niveau 50. `levelOf` est l'inverse exact de `xpForLevel` (test sur les 50 niveaux).

## 3. Sources d'expérience proposées (catalogue de règles, pas de code encore)

| Source | Exemple de gain | Anti-abus |
| --- | --- | --- |
| Académie | module terminé 40 XP, quiz réussi 25 XP, parcours terminé 150 XP | une fois par module/quiz ; jamais de re-gain après réinitialisation |
| Opérations | présence confirmée 30 XP | uniquement si l'organisateur marque « présent » ; plafond hebdomadaire |
| Encyclopédie | proposition de correction acceptée 20 XP | seulement après relecture du staff |
| Défis | gain propre au défi | un seul gain par défi et par période |
| Assiduité | série de jours de connexion | plafond ; pas de pénalité à l'absence |

Les valeurs sont des propositions à valider ; elles vivront dans une table de règles modifiable (jamais codées en dur dans l'interface).

## 4. Modèle de données proposé (non créé)

`ProgressionProfile` (userId, xp, level dérivé, optIn), `XpEvent` (ajout seul : userId, source, sourceRef unique, points, date), `Challenge` / `ChallengeProgress`, `Trophy` / `TrophyAward` (ajout seul), `CollectiveGoal` / `CollectiveGoalTick` (agrégats). Idempotence par `(userId, source, sourceRef)` unique ; aucun DELETE ; droits PostgreSQL explicites ; le bot n'écrit rien (il lit seulement pour afficher).

## 5. Défis, trophées, statistiques, objectifs collectifs

- **Défis** : hebdomadaires/mensuels, définis par le staff, critères parmi des événements existants (module d'Académie, présence). Sans critère monétaire.
- **Trophées** : médailles, écussons de rareté, emblèmes de niveau (visuels du niveau A de la revue des icônes : 47 icônes, ≈ 0,675 pollen, **génération non autorisée à ce jour**). Sans image, des emblèmes vectoriels originaux existent déjà (`components/ui/emblems.tsx`).
- **Statistiques** : page personnelle (XP par source, courbe de niveau, séries) ; aucune statistique comparative entre membres sans opt-in.
- **Objectifs collectifs** : jauge commune (ex. « 40 présences à des opérations ce mois-ci ») alimentée par des agrégats ; publication Discord seulement via une automatisation existante, désactivée par défaut.

## 6. Ordre de travail proposé

1. Migration additive + services core (règles, `XpEvent` idempotents, niveaux) + tests (rôle restreint, concurrence, RGPD).
2. Page « Ma progression » (lecture seule) + intégration Académie.
3. Défis et trophées (administration, attribution manuelle puis automatique).
4. Objectifs collectifs et statistiques agrégées.
5. Commandes Discord de lecture (`/niveau`), jamais d'écriture.

## 7. Décisions attendues de votre part

- Valider les sources et valeurs d'expérience (§3), l'opt-in du classement et le plafond hebdomadaire.
- Autoriser (ou non) la dépense du niveau A d'icônes (≈ 0,675 pollen) ; sinon emblèmes vectoriels.
- Confirmer qu'aucune permission nouvelle n'est souhaitée (§1).
