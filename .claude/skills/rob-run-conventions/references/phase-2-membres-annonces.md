<!-- Déplacé à l'identique depuis robrun/CLAUDE.md (lignes 145-164 avant allègement). -->

## Conventions de la phase 2 (membres, annonces, configuration, bot)

- **Permissions** : 10 clés ajoutées (`members.view`, `members.details.view`, `profile.update`, `announcements.*`, `settings.view|manage`,
  `bot.status.view`). **Jamais accordées automatiquement** aux rôles existants (ni par migration, ni par code). Les helpers de tests
  partagés ne leur en donnent pas : `setupPhase2()` (`apps/web/test/phase2-helpers.ts`) crée des rôles de test dédiés.
- **Toute restriction est côté serveur.** `guardApi({ required, anyOf?, consider?, … })` : `anyOf` = au moins une permission, `consider` =
  permissions vérifiées (même fraîcheur) servant à choisir la forme de la réponse sans être exigées. DTO filtrés à la source
  (le DTO de base n'a ni ID Discord, ni bio, ni dates, ni permissions) ; tris/recherche détaillés ignorés sans `members.details.view`.
- **Annonces** : visible = non archivée, publiée, non expirée et (aucun rôle visé OU détenteur d'un rôle visé). États calculés à la
  lecture. Concurrence optimiste (`version`, 409 `conflit_version`). Jamais envoyées sur Discord. Jamais supprimées (archivage).
- **Journal d'audit** des actions de la phase 2 : catégorie `SYSTEM`, **noms de champs seulement, jamais le contenu**.
- **Signal de vie du bot** (`BotHeartbeat`, ligne unique, `now()` PostgreSQL) : jamais vu ou > 90 s ⇒ `unknown` (jamais « connecté ») ;
  erreur de synchronisation nettoyée à l'écriture ET à la lecture (`bot-status/sanitize.ts`).
- **Textes** : titres/pseudos refusent (422) les caractères bidirectionnels/invisibles/de contrôle ; contenus et bio sont nettoyés.
- **Thème** : couleur principale hexadécimale, contraste ≥ 3:1 sur le fond sombre ; appliquée par variables CSS (`--color-crimson`…) ;
  layout racine `force-dynamic`. Logo : PNG/JPEG/WebP uniquement, en-tête vérifié, servi `sandbox` avec ETag.
- **« Jamais connecté » ≠ présence Discord** : `firstLoginAt` n'est fixé qu'à une vraie connexion au site (y compris pour un membre déjà
  connu par la synchronisation) ; ne jamais présenter une date de connexion au site comme une présence en ligne.
- Essai navigateur manuel : `test-support/browser-trial.cjs` (Playwright, faux Discord HTTP, flux OAuth2 complet, **aucun contournement**).

## Annonces → Discord (phase 6)
- File en base `AnnouncementDiscord` (une ligne par annonce publiée sur Discord) exécutée par le **bot** (`apps/bot/src/announcement-loop.ts` → `processAnnouncementDiscordQueue`) ; le site n'écrit jamais sur Discord. Salon = réglage serveur `AnnouncementDiscordSettings` (jamais choisi par le client).
- Règle unique `checkPublishTarget` (aperçu, demande web ET worker) : droits du bot (voir/écrire/intégrer), **confidentialité** d'une annonce ciblée (`evaluateChannelPrivacy`, fermé par défaut, relu à chaque envoi/modification ; salon devenu non sûr → message supprimé), mention explicite d'un seul rôle autorisé.
- Embed : `buildDiscordAnnouncement` (aperçu = envoi), `@` neutralisé, `allowed_mentions` explicite. Statuts `PENDING|PUBLISHED|ERROR|DELETED`, codes d'erreur stables (`DISCORD_ERROR_CODES`), jamais de contenu dans l'audit.
- `createAnnouncement/updateAnnouncement/setAnnouncementArchived` acceptent `opts.discord` ; le DTO de gestion expose `discord`. Tests : `packages/core/test/announcement-discord.test.ts`, `apps/web/test/phase6-announcement-discord.test.ts`, `phase6-migration.test.ts` (migrations additives uniquement : la CI Railway déploie la branche).
