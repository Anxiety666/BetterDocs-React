# Rapport — Phase 2 : gestion des membres et interface d'administration

Branche `claude/robrun-phase1-infra-auth-ex6u8m` (non fusionnée). Aucune fonctionnalité de clans, ressources, opérations,
comptabilité ou diplomatie n'a été implémentée ; aucune API ROB RUN n'a été inventée ; aucune interaction avec le processus du jeu.

> **Ce qui a été validé et ce qui ne l'a pas été.** Tout a été exécuté contre un **faux Discord** (en mémoire pour les tests,
> en HTTP pour l'essai navigateur). **Aucune connexion à un vrai Discord n'a jamais eu lieu** (installation Windows et Discord réel :
> reportés à votre demande). Le script PowerShell n'a **jamais été exécuté ni même analysé par PowerShell** (§9).

## 1. Fonctionnalités livrées (par numéro de la demande)

| # | Fonctionnalité | Où |
|---|---|---|
| 1 | **Page Membres** : avatar, pseudo Discord, pseudo ROB RUN, rôles, statut sur le serveur ; avec `members.details.view` en plus : ID Discord, date d'arrivée, première/dernière connexion au site, permissions effectives. Recherche instantanée (requête après 250 ms d'inactivité de saisie), filtres rôle / présence / usage du site, tris, pagination (total, pages). « Jamais connecté au site » (aucune session ouverte) est distingué de « profil » ; **la dernière connexion au site n'est jamais présentée comme une présence Discord** (mention explicite dans la fiche). | `/membres`, `/api/members`, `/api/members/[id]` |
| 2 | **Profil personnel** : infos Discord en lecture seule, **pseudo ROB RUN déclaratif** (affiché « non vérifié »), courte présentation facultative, rôles, permissions, ancienneté sur le serveur. | `/profil`, `/api/profile` |
| 3 | **Tableau de bord dynamique**, bloc par bloc selon les permissions : membres (présents, avec profil, jamais connectés, nouveaux 7/30 j), répartition par rôle, annonces visibles, derniers événements (réservés à `audit.view`), bot et synchronisation. Chaque bloc a ses états *chargement / erreur / indisponible / aucune donnée* ; **aucun chiffre inventé** (une source en panne donne « indisponible », jamais 0). Sans autre droit que `dashboard.view`, aucune donnée n'est calculée. | `/tableau-de-bord`, `/api/dashboard` |
| 4 | **Annonces** : créer, modifier, archiver/restaurer, titre, contenu, importance (info / important / urgent), épinglage, date de publication, expiration facultative, **visibilité par rôle Discord**. Jamais envoyées sur Discord (aucun appel Discord à l'écriture, testé). | `/annonces`, `/admin/annonces`, `/api/announcements/**` |
| 5 | **Centre d'administration** (membres, rôles et permissions, annonces, journal d'audit, configuration, bot) ; **configuration du site** : nom d'affichage, logo (PNG/JPEG/WebP), couleur principale, message d'accueil, description du serveur. Aucun secret ni réglage d'infrastructure n'est modifiable ni exposé. | `/admin/**`, `/api/settings` |
| 6 | **État du bot par signal de vie persistant** : connecté / déconnecté / inconnu, dernier signal, durée de fonctionnement, dernière synchronisation réussie, dernière erreur **nettoyée**, version. Un signal périmé (> 90 s) n'est **jamais** « connecté ». | `/admin/bot`, `/api/bot/status`, `apps/bot/src/heartbeat.ts` |
| 7 | **10 nouvelles permissions** au catalogue (§4). Aucune n'est accordée automatiquement. | `packages/core/src/permissions/catalog.ts` |
| 8 | **Direction artistique** : thème sombre original (anthracite, rouge braise, jaune hasard, bandes de chantier), icônes SVG cohérentes, menu latéral repliable (état mémorisé), mobile/tablette/bureau, notifications, boîtes de confirmation, navigation clavier (lien d'évitement, focus visibles, `Échap`), pas d'animation superflue. Aucun élément propriétaire ROB RUN. | `apps/web/src/components/**` |
| 9 | **Extensibilité** : routes déclarées dans un seul registre (`lib/routes.ts`), services par domaine dans `@robrun/core` (`members/`, `profile/`, `announcements/`, `settings/`, `bot-status/`) ; rien de futur n'est implémenté. | |
| 10 | **Script Windows** `scripts/demarrer.ps1` + `demarrer.cmd` (§9). | |
| 11 | Sécurité et tests (§5–§7). | |
| 12 | Ce rapport, `CLAUDE.md` mis à jour, poussé sur la branche (pas de fusion, pas de PR). | |

## 2. Choix techniques

- **Toutes les restrictions sont appliquées côté serveur**, jamais par masquage d'interface : `guardApi` (limite IP → origine → session et
  permissions → CSRF → limite par utilisateur) gagne `anyOf` (au moins une permission) et `consider` (permissions vérifiées avec la même
  fraîcheur, utilisées pour choisir la forme de la réponse sans être exigées). Les permissions sont **recalculées à chaque requête** ;
  les actions sensibles sont revérifiées en direct auprès de Discord (injoignable ⇒ 503, jamais « accordé par défaut »).
- **DTO filtrés à la source** : le DTO de base ne contient ni ID Discord, ni bio, ni dates, ni permissions ; tris et recherche par ID
  exigent `members.details.view` (sinon ignorés, pour ne rien deviner par déduction).
- **Annonces** : visible = non archivée, publiée, non expirée, et (aucun rôle visé **ou** détenteur d'un rôle visé). L'état
  « programmée / expirée » est **calculé à la lecture** (aucune tâche planifiée à tenir). Concurrence **optimiste** par colonne
  `version` (409 `conflit_version` avec l'état courant) ; archivage jamais destructeur. Texte conservé comme texte (aucun HTML interprété).
- **Signal de vie** : l'horodatage utilise `now()` de PostgreSQL (pas de dérive d'horloge entre processus) ; l'état est calculé à la
  lecture ; une ligne unique ; le bot ne tombe pas si l'écriture du signal échoue ; la dernière erreur de synchronisation est nettoyée
  à l'écriture **et** à la lecture (jeton, URL, mot de passe, chemin).
- **Journal d'audit** : catégorie `SYSTEM`, noms des champs modifiés uniquement — **jamais le contenu** (annonce, bio, pseudo).
- **Validation** : Zod `.strict()` (aucun champ de gestion injectable), tailles limitées, caractères bidirectionnels/invisibles/de
  contrôle refusés dans les titres et pseudos (422) et nettoyés dans les contenus.
- **Logo** : stocké en base (pas de système de fichiers), formats raster seulement (SVG refusé : exécutable), **en-tête du fichier
  vérifié** (le type annoncé ne fait pas foi), servi avec `default-src 'none'; sandbox`, ETag/304.
- **Couleur** : hexadécimale, contraste ≥ 3:1 sur le fond sombre (sinon refusée côté serveur *et* interface) ; appliquée par variables CSS
  sur `<html>` ; texte sur accent calculé automatiquement. Le layout racine est `force-dynamic` (le thème suit la configuration).
- **Variables non modifiables par l'interface** : `ADMIN_DISCORD_USER_ID`, jetons, secrets, URL de base : inchangé.

## 3. Migration

`packages/db/prisma/migrations/20261207090000_phase2_members_announcements` — **additive** : ajoute `User.bio`, `User.robPseudo`,
`User.joinedGuildAt`, les tables `Announcement`, `AnnouncementRole`, `SiteSettings`, `BotHeartbeat`, l'énumération
d'importance, des contraintes de validité et les droits DML du rôle restreint (privilèges par défaut ; `AuditLog` reste en ajout seul).
Aucune table ni colonne existante n'est modifiée ou supprimée.

**Conservation des données** (`packages/core/test/phase2-migration.test.ts`, vrai `psql`, base jetable) : une base « Phase 1.2 » contenant
utilisateur, rôles, permissions accordées et journal est migrée ; **les lignes sont identiques avant/après**, aucune permission n'est
accordée, les nouvelles tables sont vides, rejouer la migration échoue proprement sans rien détruire, les contraintes refusent les valeurs
invalides, la cascade d'une annonce ne touche que ses rôles ciblés, et le rôle restreint n'a que les droits prévus.

## 4. Nouvelles permissions (catalogue RBAC)

| Clé | Type | Sensible* | Pour |
|---|---|---|---|
| `members.view` | view | non | liste des membres (sans données détaillées) |
| `members.details.view` | view | **oui** | ID Discord, dates, permissions effectives, tris/recherche détaillés |
| `profile.update` | update | **oui** | modifier son pseudo ROB RUN et sa présentation |
| `announcements.view` | view | non | lire les annonces visant ses rôles |
| `announcements.create` | create | **oui** | publier |
| `announcements.update` | update | **oui** | modifier, voir toutes les annonces en gestion |
| `announcements.archive` | update | **oui** | archiver / restaurer |
| `settings.view` | view | **oui** | consulter la configuration |
| `settings.manage` | admin | **oui** | modifier nom, logo, couleur, textes |
| `bot.status.view` | view | **oui** | état du bot et de la synchronisation |

\* « Sensible » = revérifiée à ≤ 10 s, et vérifiée **en direct** pour toute modification (convention de la phase 1.1 : les permissions
qui donnent accès à des données personnelles ou modifient la plateforme). **Aucune permission n'est accordée automatiquement aux rôles
existants** (testé, y compris après migration) ; l'administrateur principal les détient implicitement, comme toutes celles du catalogue.

## 5. Résultats des vérifications (exécutées)

| Vérification | Résultat |
|---|---|
| `prettier --check`, `eslint`, `tsc` (tous les workspaces) | ✔ sans erreur |
| `npm test` (PostgreSQL réel + faux Discord) | ✔ **308 / 308** = **225 existants (tous conservés)** + **83 nouveaux** |
| Tests web sous le rôle restreint `robrun_app` (script du rôle rejoué avant) | ✔ 144 / 144 ; `TRUNCATE`, `DROP`, `UPDATE`/`DELETE` sur `AuditLog`, lecture de `_prisma_migrations` refusés |
| `npm run build` | ✔ toutes les routes |
| `npm audit --omit=dev` | ✔ 0 vulnérabilité |
| Secrets dans les lignes ajoutées de la phase (motifs jetons Discord/webhook, GitHub, AWS, Google, Slack, Stripe, clés privées, JWT, URL avec identifiants) | ✔ 0 occurrence réelle ; 2 fausses valeurs de test (`hunter2`, URL de webhook factice) servent à prouver le *nettoyage* ; la seconde est assemblée à l'exécution (précédent GitHub push-protection) |
| Un seul fichier de test existant modifié | `packages/core/test/permissions.test.ts` : 1 ligne (le motif de clé accepte désormais les clés à 3 segments `members.details.view`) |

**Les 83 nouveaux tests** couvrent, par fichier : `phase2.test.ts` (14 : catalogue, services, sanitisation, `joinedAt`, première
connexion), `phase2-members` (13), `phase2-profile` (7), `phase2-announcements` (17), `phase2-settings` (10), `phase2-bot-dashboard` (12),
`phase2-migration` (5), `heartbeat` du bot (5). Correspondance avec la demande n° 11 :

| Exigence | Tests |
|---|---|
| nouvelles permissions | catalogue + chaque route exige SA permission ; aucune octroyée par défaut (y compris après migration) |
| accès non autorisé au profil | 401 / 403 / CSRF / autre origine ; champs Discord et identité d'autrui non modifiables |
| annonces ciblées par rôle | visible *seulement* des détenteurs ; rôle retiré en séance ⇒ masquée à la requête suivante ; rôle inconnu 422 |
| contournement des API | schéma strict, champs de gestion injectés, identifiants malformés (traversée, injection), tri/recherche détaillés sans droit, fiche sans droit |
| rôle retiré en séance | détails retirés, accès coupé, membre parti sans accès, `profile.update` / `announcements.create` retirés |
| modifications concurrentes | version périmée 409 ; deux modifications simultanées : un gagnant ; archivage concurrent |
| signaux périmés | signal périmé jamais « connecté » ; jamais vu ⇒ inconnu ; passerelle coupée ⇒ déconnecté |
| Discord indisponible | 503 et rien d'écrit (profil, annonces, membres détaillés) ; synchronisation en échec : erreur nettoyée, boucle vivante |
| conservation après migration | §3 |

**Validation des tests par mutation** (le code est modifié, un test doit échouer — fait et restauré) : signal périmé traité comme connecté
→ échec ; ciblage par rôle des annonces supprimé → 3 échecs ; fiche détaillée sans droit → échec ; `firstLoginAt` jamais fixé → échec du test
de non-régression (§7).

## 6. Essais navigateur (réels, desktop + mobile)

Chromium (Playwright) contre `next dev` + faux serveur Discord HTTP, **flux OAuth2 complet** (autorisation → callback → session) pour 4 profils
(aucun contournement d'authentification). Script : `test-support/browser-trial.cjs` (manuel, hors CI). **30 / 30 étapes réussies** :

- **Bureau 1440 × 900** (Lieutenant, droits étendus) : tableau de bord réel ; repli du menu (clavier, état mémorisé après rechargement) ;
  lien d'évitement au premier `Tab` ; membres (colonnes détaillées, recherche, filtre rôle, « jamais connectés », tri par dernière
  connexion, pagination, fiche avec `Échap`) ; création d'une annonce ciblée par rôle + notification ; confirmation d'archivage
  (annuler puis valider) ; changement de nom, couleur, logo, message d'accueil → thème appliqué après rechargement ; couleur trop sombre
  bloquée dans l'interface ; état du bot ; centre d'administration ; journal d'audit lisible.
- **Utilisateur limité (Équipier)** : aucun lien d'administration ; liste de membres **sans** colonnes détaillées ni tris détaillés, et la page
  ne contient l'ID Discord d'**aucun autre** membre ; pages `/admin/**` redirigées vers « accès refusé », API `/api/settings` et `/api/bot/status` en 403 ;
  profil modifié et persistant, pseudo à caractère bidirectionnel refusé ; tableau de bord sans blocs non autorisés.
- **Téléphone 390 × 844** (tactile) et **tablette 820 × 1180** : aucun défilement horizontal sur 11 pages ; menu déroulant ; membres en cartes ;
  formulaire d'annonce utilisable.

Captures : `docs/captures-phase-2/` (16 images : `01-…` tableau de bord, `03-…` membres, `04-…` fiche, `05–07` annonces, `08-…` thème
personnalisé, `09-…` bot, `10-…` administration, `11-…` erreur de validation, `12–15` mobile, `16-…` tablette).

Limites de ces essais : `next dev` (pas le build de production) ; Chromium uniquement (pas Firefox/Safari, appareils **émulés**) ; les
avatars Discord (`cdn.discordapp.com`) sont bloqués par le bac à sable : les avatars apparaissent comme des disques vides (c'est le
comportement prévu en cas d'injoignabilité) ; la pastille « N » visible dans les captures est l'indicateur de développement de Next ; le
**signal de vie a été inséré à la main** dans la base pendant l'essai (le vrai bot n'a pas tourné contre un vrai Discord — il est en revanche
couvert par `apps/bot/test/heartbeat.test.ts`) ; aucun audit d'accessibilité automatisé (axe) ni lecteur d'écran : seuls le clavier et la
structure ont été vérifiés.

## 7. Problèmes trouvés et corrigés pendant la phase

- **Bug réel trouvé par l'essai navigateur** : `firstLoginAt` n'était renseigné que lorsque l'utilisateur était *créé* par la connexion. Un membre
  connu auparavant par la synchronisation du bot, puis se connectant pour la première fois, avait une dernière connexion mais restait
  « jamais connecté » (tableau de bord : 0 inscrit). Corrigé (`applyMemberState`, mise à jour atomique `WHERE firstLoginAt IS NULL`, jamais
  écrasée) + test de non-régression qui échoue sans le correctif. **Les 307 tests passaient pourtant** : c'est le parcours réel qui l'a révélé.
- Tests : titre avec caractères interdits attendu en 422 ; limite de téléversement du logo (6/min) respectée par les tests ; test de migration
  corrigé pour l'ordre des étapes ; un test avait une faute (`discordClientSecret` au lieu de `clientSecret`) non vue par Vitest mais **vue par `tsc`**
  — d'où l'importance de lancer le typage en plus des tests.
- Interface : sélecteur « Trier par » tronqué sur écran large (colonne élargie) ; le bouton de repli du menu, placé en bas de la barre latérale, est
  masqué par l'indicateur de développement de Next **en mode dev uniquement** (non présent en production).
- Essai navigateur : deux assertions du script échouaient à tort (texte mis en capitales par le CSS ; ID du *viewer* lui-même présent dans la page, ce qui est normal) : le script a été corrigé, pas le site. Le site ne contenait bien l'ID d'aucun autre membre.

## 8. Limitations restantes (à connaître)

1. **Aucune validation avec un vrai Discord** : intents, événements, limites, positions de rôles, avatars ; installation Windows réelle à faire.
2. **L'URL d'avatar contient l'ID Discord** du membre (format public du CDN) : un détenteur de `members.view` seul peut donc *déduire* les ID des
   membres qui ont un avatar personnalisé en inspectant les images. Le tri/recherche et les champs détaillés sont protégés, pas cette URL.
   Pour l'éviter : proxifier les avatars côté serveur (non fait).
3. Annonces et configuration : modifications **concurrentes détectées, pas fusionnées** (409 : l'utilisateur recharge et recommence).
4. « Derniers événements » = entrées du journal d'audit (aucun autre flux d'événements n'existe).
5. Le logo est limité en taille/dimensions (valeurs dans le code) ; pas de recadrage.
6. Le contraste de la couleur principale n'est garanti que contre le fond sombre (≥ 3:1), pas sur toutes les surfaces.
7. La CI GitHub Actions n'a pas été exécutée sur cette phase ; les images Docker n'ont pas été construites.

## 9. Script de démarrage Windows (`scripts/demarrer.ps1`, `demarrer.cmd`)

Contrôle Node ≥ 22, npm, Docker ; vérifie que `.env` existe et que ses variables requises sont renseignées (**noms seulement** : aucune valeur n'est
lue pour l'affichage) ; installe les dépendances si besoin ; démarre PostgreSQL (`docker compose up -d`) et attend `pg_isready` ; affiche l'état des
migrations (`db:migrate:status`, lecture seule) puis applique **seulement** les manquantes ; lance le diagnostic (informatif) ; ouvre le site et le
bot dans deux fenêtres ; attend `/api/health`. Options : `-VerifierSeulement`, `-SansBase`, `-SansBot`. Il **ne crée, n'écrase, n'affiche jamais
`.env`** et **ne supprime aucune donnée** (ni `down -v`, ni `migrate reset`). S'arrête à la première erreur avec `[ERREUR]` + l'action à faire.

**Non exécuté, non analysé.** Aucun PowerShell n'était disponible ; une tentative de l'obtenir pour au moins vérifier la syntaxe a été bloquée par
la politique de l'environnement (exécution d'un binaire téléchargé) et **n'a pas été contournée**. Le script a été relu à la main (syntaxe Windows
PowerShell 5.1, encodage UTF-8 avec BOM, gestion explicite de `$LASTEXITCODE`). **Vous serez le premier à l'exécuter** ; en cas d'erreur, les étapes
manuelles du `GUIDE-WINDOWS.md` restent valables. Seul `npm run db:migrate:status` (nouveau script npm) a été exécuté, sous Linux.

## 10. Fichiers principaux

`packages/db/prisma/{schema.prisma,migrations/20261207090000_…}` · `packages/core/src/{permissions/catalog.ts,members,profile,announcements,settings,bot-status,text.ts,version.ts,sync/members.ts}` ·
`apps/bot/src/{heartbeat,reconcile-loop,index,handlers}.ts` · `apps/web/src/server/{guard.ts,handlers/*,services/dashboard.ts,site.ts,page-guard.ts}` ·
`apps/web/src/app/**` (pages et routes) · `apps/web/src/components/**` · `scripts/demarrer.ps1` · `demarrer.cmd` · `test-support/browser-trial.cjs` ·
tests `*/test/phase2*.test.ts`, `apps/bot/test/heartbeat.test.ts` · `docs/captures-phase-2/` · `CLAUDE.md`, `README.md`, guides.
