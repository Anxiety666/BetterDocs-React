# ROB RUN — Rapport de livraison, Phase 1

Infrastructure, authentification Discord, permissions (RBAC), synchronisation des rôles, administration.
Aucune fonctionnalité métier n'a été ajoutée.

> **Point d'honnêteté n° 1 — le flux Discord réel n'a pas été exécuté.** Aucun identifiant Discord réel n'était disponible
> dans l'environnement de développement (et `discord.com` y est injoignable). L'authentification OAuth2, le bot sur la
> passerelle et les appels à l'API Discord ont été testés **uniquement contre un faux serveur Discord écrit pour les tests**
> (en mémoire, puis en HTTP). Ces tests prouvent la logique de l'application, pas la conformité exacte au comportement de
> Discord. **Le premier essai avec vos vrais identifiants est l'étape de recette à ne pas sauter** (voir §8).
> Aucun contournement de connexion n'existe dans le produit.
>
> **Point d'honnêteté n° 2 — les images Docker n'ont pas été construites** (démon Docker indisponible dans l'environnement).
> `docker-compose.yml` a été validé syntaxiquement (`docker compose config`), pas exécuté.

## 1. Architecture retenue

Monorepo npm (workspaces) dans le sous-dossier `robrun/` — le reste du dépôt est un ancien site Gatsby laissé intact.

```
┌─────────────┐   événements    ┌────────────────┐         ┌──────────────┐
│   Discord   │────────────────▶│  bot (discord.js) ───────▶│              │
│ (rôles = vérité)  réconciliation│  apps/bot      │ écrit   │  PostgreSQL  │
│             │◀────────────────│                │         │  (Prisma)    │
└──────┬──────┘                 └────────────────┘         │  rôles,      │
       │ OAuth2 (login)  REST (revérif. membre, jeton bot) │  membres,    │
       ▼                        ┌────────────────┐ lit/écrit│  sessions,   │
 ┌───────────┐  HTTPS          │ site (Next.js) ├─────────▶│  permissions,│
 │ Navigateur├────────────────▶│  apps/web      │         │  audit       │
 └───────────┘                 └────────────────┘         └──────────────┘
              logique partagée : packages/core (RBAC, client Discord, synchro, fraîcheur)   schéma : packages/db
```

- **Services indépendants** : le site et le bot ne s'appellent jamais ; ils partagent la base PostgreSQL et le paquet
  `@robrun/core` (permissions, règles de synchronisation, client Discord). Chacun a sa configuration validée et ne reçoit
  que ses secrets (le bot n'a ni le secret client OAuth2 ni le secret de session).
- **Discord = source de vérité des rôles.** La base n'en garde qu'un cache horodaté (`rolesVerifiedAt`). Les permissions
  ne sont jamais copiées dans la session : elles sont recalculées à chaque requête.
- **Synchronisation à trois niveaux** : (1) événements du bot (ajout/retrait de rôle, rôle renommé/supprimé, départ,
  exclusion, bannissement) ; (2) réconciliation périodique de secours du bot (toutes les 10 min + au démarrage + à la
  reprise de la passerelle) ; (3) revérification en direct par le site (jeton du bot, lecture seule) quand le cache est
  plus vieux que la fraîcheur exigée.
- **Fraîcheur** : permission ordinaire → cache accepté 300 s ; permission **sensible** (`admin.access`,
  `permissions.manage`, `audit.view`) → 60 s. Discord injoignable : l'ordinaire est toléré jusqu'à 3600 s
  (bandeau « dégradé »), le sensible **jamais** (HTTP 503). Toute erreur Discord (réseau, 5xx, 429 long, 401/403) = « non
  vérifié » = aucun privilège.
- **RBAC** : catalogue central de permissions (`ressource.action`, types consultation / création / modification /
  suppression / administration, drapeau `sensitive`). Octrois = (ID de rôle Discord → clé de permission). Cumul par
  union, refus par défaut, aucune clé hors catalogue acceptée. Ajouter une permission = une entrée dans le catalogue.
  Aucun rôle métier prédéfini.
- **Administrateur principal** : `ADMIN_DISCORD_USER_ID` (configuration serveur, jamais modifiable par l'interface) détient
  tout le catalogue tant qu'il est membre du serveur ; il évite le verrouillage et amorce la délégation.
- **Anti-élévation** : on ne peut accorder/retirer que des permissions que l'on détient soi-même ; toute tentative est
  refusée (403) et journalisée.

## 2. Arborescence

```
robrun/
├─ CLAUDE.md · README.md · docs/RAPPORT.md · .env.example
├─ Dockerfile · docker-compose.yml · docker-compose.dev.yml · .dockerignore
├─ package.json (workspaces, overrides de sécurité) · tsconfig.base.json · vitest.config.ts
├─ packages/
│  ├─ db/    prisma/schema.prisma · migrations/ · src/index.ts
│  └─ core/  src/{config,logger,audit}.ts
│            src/permissions/{catalog,evaluate,delegation}.ts
│            src/discord/{client,types,snowflake}.ts
│            src/sync/{roles,members,reconcile}.ts · src/access/resolve.ts
├─ apps/
│  ├─ web/   src/middleware.ts (CSP à nonce, redirection)
│  │         src/lib/{routes,constants,messages,format}.ts
│  │         src/server/{deps,guard,page-guard,session,security,rate-limit}.ts
│  │         src/server/handlers/{auth,admin}.ts · src/server/services/{admin,user}.ts
│  │         src/app/ (connexion, acces-refuse, (prive)/{tableau-de-bord,profil,admin/…}, api/{auth,admin}/…)
│  │         src/components/ (app-shell, permissions-admin, …)
│  └─ bot/   src/{index,handlers,reconcile-loop}.ts
└─ test-support/ (faux Discord — TESTS UNIQUEMENT, base de test)
```

## 3. Fonctionnalités implémentées

- Connexion Discord OAuth2 (Authorization Code), scopes `identify` + `guilds.members.read` ; récupération de l'ID, du
  pseudo, de l'avatar, de l'appartenance au serveur configuré et des rôles ; calcul des permissions ; autorisation ou
  refus. Hors serveur ou sans aucune permission → pas de session, page d'accès refusé.
- Sessions serveur, expiration absolue (24 h) et par inactivité (2 h), 5 sessions simultanées max par membre, révocation
  immédiate au départ du serveur, déconnexion.
- RBAC (catalogue, évaluation, délégation) avec les 5 permissions initiales demandées.
- Synchronisation : ajout/retrait/suppression/renommage de rôle, départ/exclusion, réconciliation de secours, revérification
  en direct, respect des limites de débit Discord (seaux, `Retry-After`, pause globale, plafond d'attente, pas de
  nouvelle tentative sur 401/403).
- Interface française, sombre, responsive : connexion, tableau de bord, profil, accès refusé (avec raisons), barre latérale
  dynamique, menu mobile sans JavaScript, avatar + pseudo + rôles, déconnexion.
- Administration : liste des rôles du serveur (+ actualisation depuis Discord), matrice d'association permissions ↔ rôles,
  permissions effectives d'un membre (avec rôle d'origine), journal d'audit paginé et filtrable.
- Journal d'audit en ajout seul : changements de permissions, tentatives d'élévation, connexions/refus/déconnexions,
  rôles renommés/supprimés, départs, synchronisations.

## 4. Mécanismes de sécurité

| Exigence | Mise en œuvre |
|---|---|
| Permissions vérifiées côté serveur | `requirePage()` dans **chaque** page (les layouts Next ne sont pas ré-exécutés à chaque navigation), `guardApi()` sur chaque route API, table de routes unique partagée avec la barre latérale |
| Routes privées et API protégées | Middleware (confort) + gardes serveur ; cookie forgé rejeté côté serveur (vérifié en navigateur) |
| CSRF | Contrôle `Origin`/`Sec-Fetch-Site`/`Referer` + jeton `x-csrf-token` (HMAC lié à la session) + cookie `SameSite=Lax` ; déconnexion en POST protégé |
| XSS | React échappe par défaut, aucun `dangerouslySetInnerHTML`, CSP stricte à **nonce** + `strict-dynamic`, `object-src 'none'`, `frame-ancestors 'none'`, messages d'erreur d'URL via liste blanche, hash d'avatar validé par regex |
| Injections | Prisma paramétré, Zod `.strict()`, identifiants validés (snowflake / format de curseur), identifiants jamais concaténés dans les URL Discord sans validation |
| OAuth2 `state` | 256 bits aléatoires, cookie HttpOnly, comparaison à temps constant, vérifié **avant** tout échange de code |
| Cookies | `HttpOnly`, `SameSite=Lax`, `Secure` + préfixe `__Host-` en production ; contenu = jeton opaque de 256 bits |
| Sessions / jetons OAuth2 | Seul le HMAC du jeton est stocké ; jeton OAuth2 utilisateur jamais conservé (utilisé puis révoqué) ; nouveau jeton à chaque connexion (pas de fixation) |
| Aucun secret au navigateur | Aucune variable `NEXT_PUBLIC_*`, `import 'server-only'`, config validée sans divulguer les valeurs, journaux avec masquage des champs sensibles |
| Validation stricte des entrées | Zod, bornes de taille (8 Ko), types de contenu, permissions hors catalogue rejetées (422) |
| Limitation de débit | Par IP (connexion, API) et par utilisateur (écritures, recherche, synchronisation manuelle 3/min), `Retry-After` ; en mémoire (voir limitations) |
| Journalisation administrative | `AuditLog` ajout seul, écrit dans la même transaction que le changement |
| Moindre privilège du bot | Intents `Guilds` + `GuildMembers` seulement, invitation avec `permissions=0`, aucun intent de message, aucune commande ; ne reçoit ni secret client ni secret de session |
| Anti-élévation | Délégation limitée aux permissions détenues + admin principal défini par configuration |
| Défense en profondeur | En-têtes : HSTS (prod), `X-Frame-Options`, `nosniff`, `Referrer-Policy`, `Permissions-Policy`, COOP/CORP ; réponses API `no-store` ; la surcharge d'URL Discord (tests) est **refusée en production** |

## 5. Versions des dépendances (épinglées)

| Paquet | Version | Paquet | Version |
|---|---|---|---|
| Node.js (dév. / image) | 22.23 / `node:22-bookworm-slim` | Prisma / @prisma/client | 6.19.3 |
| TypeScript | 5.9.3 | discord.js | 14.28.1 |
| Next.js | 15.5.29 | Zod | 4.6.7 |
| React / React DOM | 19.1.10 | Vitest | 3.2.7 |
| Tailwind CSS (+ @tailwindcss/postcss) | 4.3.5 | tsx | 4.23.15 |
| PostgreSQL | 16 (dév. 16.15 ; Compose `postgres:16-alpine`) | PostCSS | 8.5.34 (override) |

Choix volontaire : Next 15 / Prisma 6 / Vitest 3 (lignes stables et éprouvées) plutôt que les dernières versions majeures
du registre (Prisma 7–8 RC, TypeScript 7, Vitest 5…), non validées ici. `npm audit --omit=dev` : **0 vulnérabilité**
(trois `overrides` — `postcss`, `effect`, `deepmerge-ts` — corrigent des alertes transitives ; elles étaient
limitées à l'outillage de build/CLI).

## 6. Résultats des tests réellement exécutés

Environnement : Node 22.23, PostgreSQL 16.15 **réel** (migrations appliquées), faux serveur Discord de test.

| Vérification | Résultat |
|---|---|
| `npm run typecheck` (4 workspaces, `strict`) | ✅ 0 erreur |
| `npm run build` (Next.js production) | ✅ compile ; toutes les routes applicatives sont dynamiques (seule `/_not-found` est statique) |
| `npm test` (Vitest) | ✅ **8 fichiers, 114 tests, 0 échec** |
| `npm audit --omit=dev` | ✅ 0 vulnérabilité |
| `docker compose config` (valeurs factices) | ✅ syntaxe valide |
| Parcours navigateur (Chromium/Playwright, `next dev` + faux Discord + PostgreSQL) | ✅ voir ci-dessous |

Répartition : permissions/RBAC 14 · configuration 7 · client Discord 13 · synchronisation & réconciliation 10 ·
résolution des droits 12 · flux d'authentification et accès 31 · API d'administration 23 · gestionnaires du bot 4.

**Scénarios obligatoires du cahier des charges** (tests automatisés) :

| Scénario | Couvert par |
|---|---|
| Utilisateur non connecté | 401 sur toutes les routes API admin ; garde de page « non authentifié » ; cookie absent, inconnu, surdimensionné |
| Utilisateur extérieur au serveur | Callback → `acces-refuse?raison=hors-serveur`, aucune session, audit `login.denied` |
| Utilisateur sans permission | Refus à la connexion (aucune session) ; 403 sur les routes privées |
| Plusieurs rôles | Union des permissions (connexion, résolution, vue administrateur avec origine par rôle) |
| Retrait d'un rôle pendant une session | Par événement du bot (effet immédiat) **et** sans événement (revérification Discord après 60 s) |
| Accès direct à une route interdite | Membre simple : 403 API + garde de page ; `permissions.manage` sans `admin.access` refusé |
| Élévation de privilèges | Octroi/retrait d'une permission non détenue → 403 + audit ; rôle inexistant/supprimé → 404 ; nom de rôle à la place d'un ID → 400 ; permission inconnue → 422 ; CSRF manquant/faux/d'une autre session → 403 ; origine étrangère ou absente → 403 |
| Expiration d'une session | Expiration **absolue** (session toujours active) ; expiration par inactivité ; session supprimée |
| Indisponibilité de l'API Discord | Connexion impossible sans session ; sensible → 503 sans privilège ; ordinaire → toléré « dégradé » puis refusé au-delà de la grâce ; jeton du bot révoqué (401) → non vérifié ; réconciliation interrompue sans rien supprimer |
| Départ du serveur pendant une session | Par événement (session révoquée) et sans événement (détecté en direct, sessions supprimées) |

Autres tests notables : `state` absent/falsifié/sans cookie (le code n'est même pas échangé), scopes exacts, jeton OAuth2
révoqué et absent de la base, jeton de session absent de la base en clair, `Secure` en production, nouvelle connexion =
nouveau jeton, déconnexion (CSRF + origine), limitation de débit par IP (proxy de confiance, IP forgée ignorée),
injection SQL dans la recherche, bornes de corps, idempotence des écritures, audit des modifications, pagination par curseur.

**Validation des tests par mutation** : 8 gardes désactivées une à une (state OAuth2, anti-élévation, CSRF, contrôle
d'origine, revérification Discord, tolérance illimitée si Discord est KO, expiration de session, filtrage des rôles détenus). La première série a
révélé **une lacune** (l'expiration absolue de session n'était pas testée indépendamment de l'inactivité) : test ajouté,
la mutation est désormais détectée. Toutes les autres étaient détectées.

**Parcours navigateur** (faux Discord, mode développement) : non connecté → redirection ; connexion ; tableau de bord ;
cookie `HttpOnly`, `SameSite=Lax`, invisible depuis `document.cookie` ; modification et enregistrement d'une permission ;
inspecteur d'utilisateur ; journal d'audit ; déconnexion puis retour impossible ; membre simple redirigé vers « accès
refusé » sur `/admin/permissions`, 403 sur l'API et sur un `PUT` sans CSRF ; membre sans rôle et extérieur refusés ;
`state` forgé refusé ; administrateur principal connecté avec les 5 liens ; mise en page mobile et menu. **Bug réel
trouvé et corrigé grâce à ce parcours** : la redirection du middleware utilisait une URL relative (500 sur toute route
privée sans cookie) — non détectable par les tests unitaires.

## 7. Limitations connues

1. **Flux Discord réel non exécuté** (voir en tête) : le comportement réel (format exact des réponses, portée de
   `guilds.members.read`, intents, délais) reste à confirmer en recette.
2. **Images Docker non construites** ; Compose seulement validé syntaxiquement.
3. Limiteur de débit **en mémoire**, par instance : à remplacer par un magasin partagé (Redis) avant de passer à
   plusieurs instances web. Sans `TRUST_PROXY`, la limitation par IP est dégradée en garde-fou global (plafond ×10).
4. L'anti-élévation repose sur la détention des permissions, pas sur la **hiérarchie des rôles Discord** (position).
5. La revérification en direct s'appuie sur le jeton du bot : si Discord est injoignable, les actions sensibles sont
   suspendues (choix assumé : disponibilité sacrifiée à la sécurité).
6. Un membre n'apparaît dans la recherche d'administration que s'il s'est connecté ou a été vu par le bot (réconciliation :
   tous les membres, si le bot tourne).
7. Pas de linter ESLint (le typage strict sert de garde-fou) ; pas de test de charge ; pas d'authentification à deux
   facteurs propre au site (celle de Discord s'applique).
8. Avatars servis par `cdn.discordapp.com` : image cassée si ce domaine est bloqué (pas de repli).
9. Un membre dont toutes les permissions sont retirées en cours de session garde sa session (inoffensive : chaque page la
   refuse) et voit « Aucun accès » avec un bouton de déconnexion ; elle n'est purgée qu'à l'expiration ou au départ du serveur.

## 8. Recette recommandée avec vos vrais identifiants (30 min)

1. Suivre le README §1 (portail Discord) et §2 (lancement local).
2. Se connecter avec le compte `ADMIN_DISCORD_USER_ID` → tableau de bord + administration visibles.
3. Page Permissions : vérifier que les rôles du serveur apparaissent (bot lancé, ou bouton d'actualisation).
4. Associer `dashboard.view` à un rôle, se connecter avec un second compte portant ce rôle → accès au tableau de bord seul.
5. Retirer ce rôle au second compte **pendant sa session** : sa prochaine navigation doit être refusée (≤ quelques secondes
   avec le bot ; ≤ 5 min sans le bot pour une page ordinaire, ≤ 60 s pour une action sensible).
6. Faire quitter le serveur à ce compte : accès refusé immédiatement (bot) ou à la prochaine vérification.
7. Couper le bot et tester l'actualisation manuelle des rôles ; vérifier le journal d'audit.
8. Contrôler dans le portail que le **Server Members Intent** est actif et qu'**aucune** permission n'a été donnée au bot.

## 9. Instructions

- **Developer Portal, lancement local, déploiement, dépannage** : [`README.md`](../README.md).
- **Architecture, conventions, règles de sécurité à préserver** : [`CLAUDE.md`](../CLAUDE.md).
- **Variables** : [`.env.example`](../.env.example) (documenté, sans secret).
