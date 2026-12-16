# Procédure : changer de serveur Discord (préparation, rien n'est migré)

**Cette procédure n'a PAS été exécutée.** Elle est rédigée pour le jour où un nouveau serveur est créé. Aucun identifiant du serveur réel n'est modifié par la phase 13.1.

## 1. Préparer le nouveau serveur (manuel, côté Discord)

- Créer les rôles équivalents (Capitaine, Officier, Combattant, Recrue…) et les salons (annonces, opérations, finances réservés, technique…).
- Inviter le bot **sans** permission Administrateur ; vérifier les droits sur chaque salon.
- Noter l'ancien → nouvel identifiant de chaque rôle et salon dans un fichier `correspondances.json` (hors dépôt) :
  `{ "roles": { "<ancien>": "<nouveau>" }, "channels": { "<ancien>": "<nouveau>" } }`.

## 2. Mesurer l'impact (lecture seule)

```bash
DATABASE_URL=<lecture seule> npx tsx scripts/discord-migration-plan.ts --mapping=correspondances.json
```

Le script liste, pour chaque table qui référence un rôle ou un salon, le nombre d'occurrences, ce qui a une correspondance, ce qui n'en a pas, et l'action à mener. Il ne modifie rien. Un test vérifie que la liste couvre toutes les colonnes d'identifiants du schéma.

## 3. Bascule (à faire avec l'administrateur, hors de cette phase)

1. **Sauvegarde chiffrée vérifiée** juste avant (`docs/SAUVEGARDES-ET-RESTAURATION.md`).
2. Mettre à jour l'environnement : `DISCORD_GUILD_ID`, jeton/ID client si le bot change, `ADMIN_DISCORD_USER_IDS` si besoin. Redémarrer web et bot.
3. Le bot resynchronise les rôles et les membres ; les droits sont **recalculés** (refus par défaut). Les permissions par rôle ne sont **jamais** reportées automatiquement : les réaccorder depuis `/admin/roles` (anti-élévation et audit habituels).
4. Rechoisir salons et rôles : annonces, opérations, notifications financières (salon réservé), automatisations (réactiver une par une), rappels, départ collectif, objectifs.
5. Les messages déjà publiés sur l'ancien serveur restent dans l'historique (lecture seule) ; rien n'est republié.
6. Vérifier : `/admin/sante`, `npm run doctor`, une connexion test, un envoi test fictif.

## 4. Retour arrière

Remettre l'ancien `DISCORD_GUILD_ID` ; les données ne sont pas supprimées. En cas de problème sur la base : restauration dans une base ISOLÉE d'abord.
