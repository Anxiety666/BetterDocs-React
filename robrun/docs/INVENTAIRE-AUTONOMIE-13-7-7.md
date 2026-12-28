# Inventaire de l'autonomie SMART AUTOPILOT (ce qui est réellement opérationnel)

Vérifié par tests contre le faux Discord (jamais un vrai serveur). « Test » = fichier `apps/web/test/…`.

| Capacité | État | Preuve |
| --- | --- | --- |
| Surveillance permanente par le bot (`monitorOnce`, boucle `automation-loop.ts`) | opérationnelle, sous le rôle PostgreSQL restreint `robrun_autopilot`/`robrun_bot` | `phase1377b-autopilot-watch` |
| Détection des anomalies (salon supprimé, droits perdus, association manquante, contradictions) | opérationnelle | `phase1377-autopilot`, `phase1377i-simulation` |
| Réparation automatique autorisée (rattacher / désactiver uniquement) | opérationnelle ; SQL `robrun_autopilot_autofix` borne niveau, arrêt d'urgence, type, plafonds, vérification < 15 min | `phase1377b`, `phase1377g-mandate` |
| Configuration des automatisations | opérationnelle (même moteur SMART AUTOMATION, activation seulement si salon conforme) | `phase1377-autopilot-api` |
| Création des salons | opérationnelle (SERVER MANAGER `runWrite`, interrupteur fermé par défaut, jamais de suppression/modification d'un salon existant) | `phase1377-autopilot`, `phase1377e-robustness` |
| Nouvelles automatisations communautaires | 9 ajouts (catalogue 39), désactivées par défaut | `phase1377c-new-automations` |
| Gestion des interruptions | installation reprenable, panne Discord rapportée sans exception, verrou advisory contre deux installations | `phase1377e-robustness` |
| Historique des décisions | journal en ajout seul (base), auteur de l'autorisation tracé | `phase1377-autopilot` |
| Arrêt d'urgence | opérationnel (UI + base) | `phase1377b` |
| Restauration | sauvegarde avant toute application/suspension, restauration à la demande | `phase1377-autopilot` |
| **Mandat de l'autonomie** (nouveau) | corrections automatiques seulement si l'administrateur qui les a autorisées est encore membre ET détient `automation.manage` + `discord.channels.manage` (ou admin principal) ; sinon suspendues, constat conservé « à valider », décision journalisée | `phase1377g-mandate` |
| Plan personnalisable, volume estimé | opérationnel | `phase1377d-plan-custom` |
| Analyse lecture seule d'un serveur réel | opérationnelle (script), jamais exécutée sur un vrai serveur par l'agent | `phase1377h-readonly` |

## Limites connues (non corrigées)
- Aucune validation avec un vrai Discord.
- Audit : `suspendAll`, `createSnapshot`, `dismissFinding`, `applyFinding` n'écrivent que le journal des décisions (pas `AuditLog`) ; `restoreSnapshot`/`applyPlan` auditent hors transaction.
- Fenêtre de 15 min entre vérification du salon et correction (TOCTOU borné par la base).
- Le confinement du bot dépend de la configuration `BOT_DATABASE_URL`/rôle restreint.
- Tout détenteur de `automation.manage` + `discord.channels.manage` peut régler l'autonomie.
