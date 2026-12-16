# Résilience et récupération (phase 13.1)

Audit des scénarios de panne, comportement constaté, protections et limites. « Test » = test automatisé ; « Revue » = lu dans le code, non rejoué.

| Scénario | Comportement | Protection contre doublons, pertes et dépenses | Preuve |
| --- | --- | --- | --- |
| **Redémarrage du bot** | Reprise des files en base ; l'interruption est constatée au démarrage (`recordBootGap`) | Verrous `lockedUntil` + nonce Discord (≤ 25 car.) + repères « Notification/Automatisation/Rappel n° … » relus dans le salon : aucun message n'est renvoyé s'il existe déjà | Tests phases 6–11 ; **13.1** : les repères survivent à un changement de marque (`brand.test.ts`) |
| **Coupure réseau / Discord indisponible** | `DiscordClient` : nouvelles tentatives bornées, attente 429 plafonnée, disjoncteur ; tout accès non vérifiable = refus (jamais de privilège par défaut) | Les envois restent `PENDING` en base ; reprise automatique ; nonce + `enforce_nonce` | Tests `discord-client`, `access` |
| **PostgreSQL indisponible** | Site : `/api/health` renvoie 503, les pages refusent proprement ; bot : chaque boucle journalise et continue | **13.1** : `createBackoff` — le délai double (jusqu'à 10 min, avec variation aléatoire) tant que les cycles échouent, puis revient à la normale au premier succès : plus de martèlement ni de journaux inondés | `resilience.test.ts`, `phase131-loops-resilience.test.ts` (base « morte » : un cycle, un seul message d'erreur, pas de chevauchement) |
| **Échec d'une automatisation** | Statut `FAILED` + diagnostic classé (403, 404 salon…) ; les autres automatisations continuent | `runKey` unique : une occurrence n'est jamais créée deux fois ; pas de rattrapage avant l'activation ; anti-spam 10 messages/salon/heure | Tests phase 9–10.6 ; visible dans `/admin/sante` (échecs 24 h, exécutions bloquées > 15 min) |
| **Tâche interrompue en cours d'envoi** | Verrou expiré → reprise ; « Exécuter maintenant » resté `PENDING` > 10 min → `FAILED` | Repère relu avant tout renvoi | Tests phases 8.3, 10.8 |
| **Déploiement raté / migration** | **13.1** : `npm run db:migrate:safe` = sauvegarde chiffrée vérifiée AVANT `migrate deploy`, abandon si elle échoue | Aucune restauration automatique ; restauration seulement vers une base isolée (garde-fous codés et testés) | `backup-drill.test.ts`, essai CLI |
| **Limites des API externes** | MetaForge/Steam : quotas par fournisseur, `retryAfter`, données périmées signalées | Aucun appel payant ; hôtes en liste blanche exacte | Tests phase 10 ; `/admin/sante` signale un fournisseur instable (≥ 3 échecs) |
| **Saturation** | Limitation de débit locale + PostgreSQL ; files plafonnées (rappels 25/envoi, etc.) ; **13.1** : alerte à 70 % / 90 % des connexions PostgreSQL | Plafonds quotidiens relus sous verrou advisory | Tests phases 11–11.1 ; `health.test.ts` |
| **Messages collectifs et finances** | Inchangés : garde-fous, doubles validations et aperçus conservés | La couche de marque ne modifie que des textes affichés, jamais nonce, mentions (`allowed_mentions`), montants ni boutons | `brand.test.ts` |

## Limites connues (honnêtes)

- Un plantage brutal du processus du bot entre « message envoyé » et « enregistrement en base » est rattrapé par le repère relu dans le salon : testé avec le faux Discord, **jamais** avec un vrai Discord.
- Le délai progressif s'applique aux 6 boucles à file (annonces, opérations, notifications financières, rappels, automatisations, renseignements). Les boucles de réconciliation, de connaissances et de RGPD (périodes longues, déjà espacées) ne l'utilisent pas.
- Le bot ne se redémarre pas seul : c'est le rôle de l'hébergeur (politique de redémarrage Railway/Docker). `/admin/sante` signale un bot muet depuis plus de 90 s.
- Aucune panne réelle n'a été provoquée sur Railway (consigne : aucune modification des données ni du service réels).
