# Inventaire des messages d'El Zobbot (phase 12.8)

Identité commune : `apps/bot/src/commands/design.ts` (couleurs sémantiques, pied « EL ZOBIUM · argent virtuel du jeu », une icône par famille, titres courts). Les messages d'automatisation et de MP sont construits dans `@robrun/core` (le bot n'a aucune règle métier).

## Familles de messages et état

| Famille | Source | Couleur / icône | État 12.8 |
| --- | --- | --- | --- |
| Profil, finances, classement, historique | `commands/embeds.ts` | rouge marque, 💰 🏆 | conforme au design (12.6) |
| Banque, recette, décaissement, confirmations | `embeds.ts` (`bankEmbed`, `treasuryConfirmationEmbed`) | 🏦 ; confirmation avec boutons `rr:` / `rt:` | inchangé : confirmations financières conservées |
| Aide (menu, fiche par commande) | `embeds.ts`, `help-sheets.ts` | ❓ | 34 fiches (12.7) |
| Renseignements, serveurs, wipe, joueurs, actualités | `intel-embeds.ts` | 🌐 🗓️ | conforme, source et date toujours affichées |
| ZOBIUM INTELLIGENCE, encyclopédie | `assistant-embeds.ts` | 🧠 📖, pied « assistant à règles » | conforme, sources en champ |
| Stratégie (/equipement, /progression, liens) | `strategy-handler.ts` | ⚔️ | conforme |
| Départ collectif (/wipe …) | `wipe-handler.ts`, `core/departures/embed.ts` | 🗓️ | conforme |
| Opérations (publication, boutons, rappels) | `core/events/embed.ts` | ⚔️ 🔔 | conforme |
| Annonces | `core/announcements/discord-embed.ts` | rouge marque | conforme |
| Notifications financières | `core/finance-notifications/message.ts` | vert ajout, rouge retrait, orange correction | conforme (référence, responsable, session) |
| 26 automatisations | `core/automation/{reports,game-reports,message,customize,presets}.ts` | selon le thème | audité par test (`phase128-automation-audit`) : limites Discord, aucune mention globale, horaires, tolérances |
| MP de rappel de connexion | `core/reminders/message.ts` | rouge marque, 3 boutons de lien + désinscription | texte et titre inchangés (titre figé par test) |
| Erreurs et refus | `embeds.ts` (`errorEmbed`, `warningEmbed`) | ⛔ ⚠️ | messages explicites par cause |

## Limites assumées
- Ce lot n'a pas fait de refonte graphique complète de chaque embed : les familles étaient déjà alignées sur le système de design en 12.6, et le vrai rendu Discord n'a pas pu être vérifié (faux Discord uniquement).
- Aucune donnée de jeu inventée ; aucune fonctionnalité Discord hors API réelle (embeds, boutons, menus, liens).
