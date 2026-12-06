# Rapport — Phase 5.1 : plusieurs administrateurs principaux

> **À lire en premier — ce qui a été vérifié et ce qui ne l'a pas été.**
>
> | Vérification | Statut |
> | --- | --- |
> | 63 nouveaux tests (liste/configuration, accès, doctor, site, trésorerie, commandes Discord) ; **les 739 tests existants sont conservés** (802 au total) | ✔ 802/802 réussis |
> | Tests web avec le **rôle PostgreSQL restreint** `robrun_app` | ✔ 520/520 |
> | Tests de mutation (12 gardes) | ✔ 12/12 détectées (une, M9, **n'était pas détectée** au premier passage : test ajouté, voir §6) |
> | `prettier`, `eslint`, `tsc`, `next build`, `npm audit --omit=dev` (0 vulnérabilité) | ✔ exécutés |
> | `docker compose config` : 4 cas (liste, ancienne variable, les deux, aucune) | ✔ exécuté (la résolution des variables, pas le démarrage de conteneurs) |
> | Comportement avec un **vrai** Discord | ✘ **jamais exécuté** (faux Discord uniquement) |
> | Démarrage réel des conteneurs Docker, script `scripts/demarrer.ps1` (Windows) | ✘ **non exécutés** |
>
> Aucune autre fonctionnalité n'a été développée : la phase se limite aux administrateurs principaux.

## 1. Résumé

Le site et le bot acceptent désormais **plusieurs administrateurs principaux**, désignés par leurs identifiants Discord dans la
variable `ADMIN_DISCORD_USER_IDS` (séparés par des virgules). L'ancienne `ADMIN_DISCORD_USER_ID` reste valable seule.

| Exigence | Réalisation |
| --- | --- |
| Variable `ADMIN_DISCORD_USER_IDS` | `packages/core/src/principal-admins.ts` : liste, espaces/virgule finale tolérés, doublons supprimés, 20 au plus ; un élément invalide invalide **toute** la liste (échec fermé) |
| Compatibilité `ADMIN_DISCORD_USER_ID` | Valable seule. **Si les deux sont renseignées, la liste fait foi et l'ancienne est ignorée** (pas d'union) ; `doctor` le signale |
| Toutes les permissions du site et du bot | Chaque administrateur obtient tout le catalogue (`isOwner`) : site (`guardApi`), connexion, commandes Discord (`authorizeCommand`), trésorerie, hiérarchie |
| Appartenance au serveur **obligatoire** | Inchangée dans son principe, désormais prouvée par test pour chaque administrateur : `resolveAccess` renvoie `not_in_guild` avant tout calcul de droit ; connexion refusée (`hors-serveur`) ; fiche/vue des permissions exigent `inGuild` ; Discord injoignable = aucun privilège |
| Hiérarchie, permissions, trésorerie, commandes, doctor | Adaptés (voir §3) |
| Liste non modifiable depuis l'interface | Aucune table, route, commande ni composant ne la lit ou l'écrit ; réglages du site refusent tout champ de ce type (400) ; test d'**analyse statique** des fichiers autorisés à la lire |
| Traçabilité individuelle | Chaque écriture (audit, contributions, trésorerie) porte l'identifiant et le pseudo de l'**auteur réel** ; testé avec deux administrateurs |
| Compose, `.env.example`, scripts, guides | Mis à jour (§4) |

## 2. Décisions à valider

1. **La liste l'emporte sur l'ancienne variable** (pas d'union). Raison : retirer quelqu'un de `ADMIN_DISCORD_USER_IDS` ne doit pas laisser un privilège caché dans une ancienne variable oubliée. Si vous préférez une union, c'est un changement d'une ligne, mais déconseillé.
2. **Échec fermé** : un seul identifiant invalide dans la liste → le site refuse de démarrer (jamais une liste « partielle »). Le bot, lui, démarre sans administrateur uniquement si **aucune** variable n'est renseignée ; une valeur invalide fait échouer son démarrage.
3. **Au moins un administrateur est obligatoire pour le site** (comme avant avec l'unique variable) : sans cela, personne ne pourrait réparer des permissions vidées par erreur.
4. **Plafond de 20** administrateurs ; `doctor` avertit au-delà de 10 (chacun détient tous les droits).
5. **Prise en compte d'un changement de liste** : au redémarrage du site et du bot (la configuration est lue au démarrage). Dès le redémarrage, les droits sont recalculés à chaque requête : un identifiant retiré perd ses droits immédiatement, y compris pour ses sessions déjà ouvertes.
6. Le champ `ownerDiscordId` de la configuration du bot est conservé **uniquement par compatibilité** (premier identifiant) ; le code n'utilise plus que `ownerDiscordIds`.

## 3. Ce qui change dans le code

- Nouveau : `packages/core/src/principal-admins.ts` (`resolvePrincipalAdmins`, `isPrincipalAdmin`, `MAX_PRINCIPAL_ADMINS`).
- `config.ts` : `ADMIN_DISCORD_USER_IDS` + `ADMIN_DISCORD_USER_ID` ; configuration du site `adminDiscordUserIds` (≥ 1), du bot `ownerDiscordIds` ; messages d'erreur sans valeur.
- Comparaison d'identifiant remplacée par `isPrincipalAdmin` : `access/resolve.ts`, `discord-commands/authorize.ts` (`CommandEnv.ownerDiscordIds`), `server/guard.ts`, `server/handlers/auth.ts`, `server/handlers/members.ts`, `server/services/admin.ts`, `members/service.ts`, `apps/bot/src/index.ts`. Les décisions de hiérarchie (`canManageRole`, `evaluateContributionActor`) reçoivent toujours un booléen `isOwner` : leur logique n'a pas changé.
- `doctor` : contrôle de format, d'ancienne variable ignorée, de nombre, et d'**appartenance au serveur pour chaque administrateur** (échec si aucun n'est présent, avertissement sinon ; titre historique « Administrateur principal » conservé pour un seul).
- Aucun changement de schéma, aucune migration, aucune nouvelle permission.

## 4. Configuration et documentation

- `.env.example` : `ADMIN_DISCORD_USER_IDS` documentée (exemple, règles, redémarrage) ; ancienne variable commentée.
- `docker-compose.yml` (web **et** bot) : `ADMIN_DISCORD_USER_IDS: ${ADMIN_DISCORD_USER_IDS:-${ADMIN_DISCORD_USER_ID:?…}}` — l'une des deux est obligatoire, échec explicite sinon. Vérifié avec `docker compose config` dans les 4 cas.
- `scripts/demarrer.ps1` : exige la liste **ou** l'ancienne variable (jamais affichées). **Non exécuté** (pas de Windows ici).
- `README.md`, `docs/GUIDE-INSTALLATION.md` (nouvelle sous-section « Plusieurs administrateurs principaux », tableau de dépannage du `doctor`), `docs/GUIDE-WINDOWS.md`, `CLAUDE.md`.

## 5. Tests

| Fichier | Tests | Contenu |
| --- | ---: | --- |
| `packages/core/test/principal-admins.test.ts` | 26 | Analyse (espaces, doublons, virgules, plafond, snowflakes invalides, aucune valeur dans les messages), ancienne variable, priorité de la liste, configuration web/bot |
| `packages/core/test/doctor-admins.test.ts` | 11 | Contrôle par administrateur, avertissement/échec selon la présence, ancienne variable, valeur d'exemple, aucun secret |
| `apps/web/test/phase51-admins.test.ts` | 26 | Site (connexion sans rôle, droits complets, non listé refusé, départ du serveur avant et **pendant** la session, Discord injoignable, hors hiérarchie, audit individuel, vue/fiche des permissions), compatibilité, liste non modifiable (réglages, réponses, analyse statique, schéma), trésorerie (initialisation et opérations du second administrateur, capitaine refusé), commandes Discord (`/recette`, `/decaissement` avec départ entre aperçu et confirmation, `/aide`, `/rapporte` hors hiérarchie) |
| **Nouveaux** | **63** | |
| Existants | 739 | **conservés** |
| **Total** | **802** | 802/802 (propriétaire) ; web 520/520 avec le rôle restreint |

### Modifications des tests existants (outillage uniquement, aucune assertion changée ni supprimée)

1. `packages/core/test/access.test.ts` : le faux environnement passe `ownerDiscordIds: [OWNER_ID]` (au lieu de `ownerDiscordId`).
2. `apps/web/test/phase4-helpers.ts` : `CommandEnv` reçoit `ownerDiscordIds: [OWNER_ID]` ; le contexte garde en plus `ownerDiscordId` (pratique des tests existants, hors type de production).

### Tests de mutation (garde désactivée ⇒ au moins un test doit échouer)

| # | Garde désactivée | Résultat |
| --- | --- | --- |
| M1 | Seul le premier administrateur est reconnu (`resolveAccess`) | 8 échecs ✔ |
| M2 | Appartenance non exigée pour la vue des permissions | 1 échec ✔ |
| M3 | Connexion : seul le premier administrateur est reconnu | 8 échecs ✔ |
| M4 | Union liste + ancienne variable | 3 échecs ✔ |
| M5 | Élément invalide ignoré (liste partielle) | 1 échec ✔ |
| M6 | Correspondance par préfixe d'identifiant | 7 échecs ✔ |
| M7 | Commandes Discord : seul le premier administrateur | 4 échecs ✔ |
| M8 | Garde du site : seul le premier administrateur | 4 échecs ✔ |
| M9 | Fiche détaillée d'un membre : seul le premier administrateur | **non détectée au premier passage** → test ajouté (fiche détaillée) ⇒ 1 échec ✔ |
| M10 | `resolveAccess` : appartenance au serveur non exigée | 2 échecs ✔ |
| M11 | `doctor` : pas de contrôle par administrateur | 5 échecs ✔ |
| M12 | Configuration du bot : liste vide | 1 échec ✔ |

Les sources ont été restaurées après chaque mutation (vérifié : aucune mutation résiduelle dans le diff).

## 6. Limitations et points d'attention

- **Jamais testé avec un vrai Discord** : appartenance, rôles et événements ne sont vérifiés que contre le faux Discord.
- Un administrateur principal n'est **pas protégé en tant que cible** : la règle de hiérarchie des contributions ne regarde que les rôles Discord du membre concerné (comportement existant depuis la phase 3, inchangé). Un administrateur sans rôle est donc au « rang le plus bas » pour un capitaine. Ce n'est pas une élévation de privilèges (ces actions sont journalisées au nom de leur auteur), mais à connaître.
- La liste est lue au démarrage : un changement de `.env` exige le redémarrage du site **et** du bot ; si seul l'un des deux est redémarré, ils divergent jusqu'au redémarrage de l'autre (les droits du site sont alors ceux de sa propre liste, ceux des commandes Discord ceux de la liste du bot).
- Pas d'interface pour consulter la liste : volontaire (aucune exposition ; seul `npm run doctor` la confirme, depuis la machine qui possède le `.env`).
- Docker : conteneurs jamais construits ni démarrés ici.

## 7. Fichiers

Nouveaux : `packages/core/src/principal-admins.ts`, `packages/core/test/{principal-admins,doctor-admins}.test.ts`, `apps/web/test/phase51-admins.test.ts`, `docs/RAPPORT-PHASE-5.1.md`.
Modifiés : `packages/core/src/{config,index}.ts`, `access/resolve.ts`, `discord-commands/authorize.ts`, `members/service.ts`, `doctor/checks.ts`, `apps/web/src/server/{guard.ts,handlers/auth.ts,handlers/members.ts,services/admin.ts}`, `apps/bot/src/index.ts`, `docker-compose.yml`, `.env.example`, `scripts/demarrer.ps1`, `README.md`, `docs/GUIDE-INSTALLATION.md`, `docs/GUIDE-WINDOWS.md`, `CLAUDE.md`, `packages/core/test/access.test.ts`, `apps/web/test/phase4-helpers.ts`.
