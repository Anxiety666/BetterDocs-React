# Guide des outils de développement — EL ZOBIUM

Ce guide décrit l'outillage ajouté à l'environnement de développement (hors application). **Rien ici ne modifie le site, le bot, une règle métier, une permission, une donnée financière ni une automatisation.** Les outils produisent des rapports dans `tools/reports/`.

Dernière vérification : 15/12/2026, machine de travail (4 cœurs, 16 Go), serveur de démonstration (base `robrun_ui127_test`, faux Discord).

## 1. Vue d'ensemble

| Outil | Version | Provenance | Où | Rôle |
|---|---|---|---|---|
| axe-core + `@axe-core/playwright` | 4.14.1 | npm (Deque, MPL-2.0) | `tools/` | Accessibilité automatique WCAG 2.2 AA |
| Playwright + `@playwright/test` | 1.63.0 | npm (Microsoft, Apache-2.0), Chromium 158 préinstallé | `tools/` | Pilotage navigateur, régression visuelle |
| Lighthouse | 13.8.0 | npm (Google, Apache-2.0) | `tools/` | Performance, bonnes pratiques |
| Knip | 6.56.0 | npm (MIT) | `tools/` + `knip.json` | Code, exports et dépendances inutilisés |
| Sharp | 0.35.6 | npm (Apache-2.0) | `tools/` | Conversion/compression d'illustrations |
| SVGO | 4.1.0 | npm (MIT) | `tools/` | Optimisation SVG |
| Semgrep | 1.189.0 | **PyPI** (`semgrep`, LGPL-2.1), venv `~/.venvs/semgrep` | hors dépôt | Analyse statique de sécurité, règles **locales** |
| Skill `frontend-design` | 1.1.1 | dépôt officiel Anthropic `claude-plugins-official` (Apache-2.0), copie identique | `.claude/skills/frontend-design/` (+ `UPSTREAM.md`) | Conseils de conception sur demande |

- `tools/` est un paquet **autonome** (`tools/package.json` + `package-lock.json`, hors workspaces) : `tools/node_modules` n'est jamais commité, et le `Dockerfile` ne copie pas `tools/` → **aucun de ces outils n'est dans les images de production**.
- Ne jamais installer le paquet npm `semgrep` (homonyme abandonné) : seul le paquet PyPI est le bon.
- `npm audit` dans `tools/` : 3 vulnérabilités « moderate » de dépendances de développement d'outils (Lighthouse/Knip, jamais en production) ; `npm audit --omit=dev` à la racine du projet reste à 0.
- Aucun service payant, aucune clé, aucune donnée privée envoyée : tout s'exécute en local.

### Installation (après un redémarrage du conteneur, `node_modules` et le venv disparaissent)

```bash
cd robrun/tools && npm ci
python3 -m venv ~/.venvs/semgrep && ~/.venvs/semgrep/bin/pip install semgrep==1.189.0
# Pile de démonstration : voir « Serveur de démonstration » ci-dessous
```

### Serveur de démonstration (prérequis des outils navigateur)
Base dont le nom contient `test`, faux Discord (port 4010), `next dev` (port 3000), connexion par `#as-<rôle>` (proprio, admin, membre, lieutenant, capitaine). Ce faux Discord **ne remplace pas** un test avec le vrai Discord. `npm run build` corrompt le `.next` du serveur de développement : arrêter celui-ci, supprimer `apps/web/.next`, relancer.

## 2. Accessibilité (axe-core)

- Commande : `cd tools && node a11y-axe.mjs [--devices=pc,se,p7] [--filter=<regex de nom>] [--out=…]` (3 appareils : ordinateur 1440×900, iPhone SE, Pixel 7 — émulation **Chromium**, pas WebKit).
- 30 pages de `tools/lib/pages.mjs` (uniquement des routes qui existent).
- Étiquettes : `wcag2a, wcag2aa, wcag21a, wcag21aa, wcag22aa`. **Aucune règle désactivée.** Une seule exclusion : le portail de développement Next (`nextjs-portal`).
- Résultat (rapport détaillé : `docs/RAPPORT-ACCESSIBILITE-OUTILS.md`) : 4 familles de défauts confirmées — `/membres` (nom accessible ≠ texte visible, 25 nœuds), `/membres/[id]`, `/finances`, `/banque` (`<dl>` mal formé), `/strategie` (contraste 3,99:1 d'un numéro décoratif), `/admin/encyclopedie` (région défilante inaccessible au clavier). **Aucune n'est corrigée dans ce lot** (hors périmètre : aucune retouche du site demandée). Éléments « à vérifier » (contrastes sur images et dégradés) = revue manuelle.
- Automatisable ≈ 30–40 % des critères. À faire à la main : lecteur d'écran, ordre de tabulation et piège de focus (Ctrl+K, feuille « Menu »), visibilité du focus, zoom 200 %/reflow, qualité des messages d'erreur.
- « 0 violation » signifie « rien de détectable automatiquement », jamais « conforme ».

## 3. Performance (Lighthouse)

- Commande : `cd tools && node lighthouse.mjs --mode=dev|prod [--base=http://localhost:3000] [--runs=2] [--filter=<regex>]`. L'hôte est limité à `localhost`/`127.0.0.1`.
- Mesures : performance, accessibilité, bonnes pratiques, FCP, LCP, CLS, TBT, Speed Index, poids JS, poids total, nombre de requêtes ; **ordinateur** (profil bureau) et **téléphone** (émulation Moto G Power, 4G simulée, ralentissement CPU ×4) ; médiane de N passes.
- **Ne jamais présenter une mesure du serveur de développement comme celle de Railway.** Trois niveaux distincts :
  1. *Développement* (`next dev`) : JS non minifié, compilation à la demande → **indicatif seulement**.
  2. *Production locale* (`next build` + `next start`, cette machine) : code réellement optimisé, mais réseau/CPU/région de cette machine ≠ Railway.
  3. *Railway* : seule la vraie URL publique donne la mesure qui compte (non mesurée ici).
- Lighthouse ne doit tourner **seul** (jamais en parallèle d'une autre tâche lourde).


### Mesure « production locale » authentifiée et incidents (phase 12.9.3)

- **Toujours passer `--base=http://localhost:3100`** pour `next start` : sans cela l'outil vise le port 3000 (développement), `FAILED_DOCUMENT_REQUEST` et le script attendait sans rien produire. C'était la cause du « blocage » constaté (un serveur de production lancé, un audit dirigé vers un port vide) ; un second défaut faisait planter tout le script sur la première mesure invalide.
- Garde-fous ajoutés à `tools/lighthouse.mjs` : **5 minutes maximum par page et par format** (`--page-timeout=300`), une mesure invalide ou une erreur Lighthouse est **notée dans `failures`** (cause + page) puis on passe à la suivante ; les résultats sont **enregistrés après chaque page** (`partial: true` jusqu'à la fin) ; un arrêt du conteneur ne perd donc plus ce qui est déjà mesuré.
- Session de mesure : `tools/lib/prod-session.mjs` (`--auth=minted`) crée une session de **membre ordinaire** dans la base de DÉMONSTRATION (nom contenant « test » exigé, jamais une base réelle), valable le temps de la mesure puis supprimée ; elle rafraîchit la vérification de rôle toutes les 20 s pour respecter la fraîcheur de 60 s sans l'affaiblir. Limites : les pages sensibles/administration ne sont pas mesurables (fraîcheur 10 s, droits) ; le cache du navigateur est conservé entre passes, donc le **poids JS des pages connectées est sous-estimé** (la page de connexion, sans cache, est exacte).
- Arrêt propre : `kill` du seul PID lancé par la session, puis contrôle qu'aucun `chrome-headless` n'est resté actif (les processus « defunct » sont inoffensifs).

### Résultats du serveur de développement (indicatifs ; 2 passes, médiane)

| Page | Appareil | Perf | Accessibilité | Bonnes pratiques | LCP | CLS | TBT | JS | Requêtes |
|---|---|---|---|---|---|---|---|---|---|
| Connexion | ordinateur | 85 | 100 | 100 | 0,24 s | 0 | 369 ms | 1,9 Mo | 14 |
| Connexion | téléphone | 76 | 100 | 100 | 0,8 s | 0 | 1 367 ms | 1,9 Mo | 18 |
| Accueil | ordinateur | 64 | 100 | 96 | 2,7 s | 0,071 | 456 ms | 2,1 Mo | 18 |
| Accueil | téléphone | 47 | 100 | 96 | 14,2 s | 0,006 | 2 110 ms | 2,1 Mo | 16 |
| Encyclopédie (armes) | ordinateur / téléphone | 66 / 72 | 100 | 96 | 2,7 s / 1,5 s | 0 | 470 / 2 124 ms | 2,0 Mo | 12 / 11 |
| Fiche guide | ordinateur / téléphone | 66 / 47 | 100 | 96 | 2,7 s / 14,0 s | 0 | 442 / 2 160 ms | 2,0 Mo | 12 / 11 |
| ACADEMY | ordinateur / téléphone | 82 / 72 | 100 | 96 | 0,35 s / 1,2 s | 0 | 518 / 2 276 ms | 2,0 Mo | 12 / 11 |
| INTELLIGENCE | ordinateur / téléphone | 81 / 72 | 100 | 96 | 2,8 s / 1,0 s | 0 | 493 / 1 968 ms | 2,0 Mo | 12 / 11 |
| STRATEGY | ordinateur / téléphone | 77 / 71 | 100 | 96 | 2,8 s / 14,7 s | 0 | 532 / 2 298 ms | 2,1 Mo | 12 / 11 |
| Classement | ordinateur / téléphone | 50 / 65 | 100 | 96 | 2,8 s / 14,2 s | **0,205 / 0,316** | 756 / 2 522 ms | 2,0 Mo | 15 / 14 |
| Admin › automatisation | ordinateur / téléphone | 55 / 44 | 100 | 96 | 3,0 s / 15,0 s | 0,047 / 0,068 | 1 071 / 5 141 ms | 2,1 Mo | 16 / 15 |

Lecture prudente : le poids JS (≈ 2 Mo) et le TBT sont **gonflés par le mode développement** ; des LCP téléphone de 14 s sont des artefacts de compilation/ralentissement simulé à ne pas retenir sans mesure en production. Le seul signal probablement réel à surveiller : le **CLS du classement (0,2–0,3)**, déjà visible en développement (à reconfirmer en production).

### Résultats « production locale » (`next build` + `next start`, cette machine — **pas Railway**)

Seule la page publique `/connexion` est mesurable : le mode production refuse la surcharge du faux Discord (`DISCORD_API_BASE_URL`), impose un `DISCORD_REDIRECT_URI` en HTTPS et des secrets non « factices », donc aucune session de démonstration n'existe en production. Cache vidé avant chaque passe, médiane de 3 passes. Une première série (cache réchauffé par un chargement préalable) affichait 0 Ko de JS : écartée, elle était faussée.

| Page | Appareil | Perf | Accessibilité | Bonnes pratiques | LCP | CLS | TBT | JS | Total | Requêtes |
|---|---|---|---|---|---|---|---|---|---|---|
| Connexion | ordinateur | 100 | 100 | 96 | 0,22 s | 0 | 0 ms | 114 Ko | 201 Ko | 18 |
| Connexion | téléphone (4G simulée) | 100 | 100 | 96 | 0,84 s | 0,004 | 57 ms | 114 Ko | 203 Ko | 22 |

Comparaison : en développement la même page pèse ≈ 1,9 Mo de JS ; en production, 114 Ko. Les autres pages ne peuvent être mesurées en production qu'avec un compte réel sur l'URL Railway (hors de portée ici) ; cette mesure Railway reste à faire.

## 4. Régression visuelle (Playwright Test)

- Fichiers : `tools/playwright.config.mjs`, `tools/visual/pages.spec.mjs`, références `tools/visual/__references__/{pc,iphone-se,pixel-7}/<page>.png` (**51 images**, ≈ 8 Mo).
- Pages : Connexion, Accueil, Opérations, Membres, Profil, Encyclopédie (accueil, armes, fiche guide), ACADEMY, LIVE, INTELLIGENCE, STRATEGY, Classement, Finances, Banque, Automatisations, Administration (17 pages × 3 appareils ; ordinateur 1440×900, iPhone SE, Pixel 7).
- Commande de contrôle : `cd tools && npx playwright test -c playwright.config.mjs` (échoue si une image diffère ou si une référence manque).
- **Les nouvelles références ne sont JAMAIS acceptées automatiquement** : `updateSnapshots: 'none'`. Créer ou accepter une référence est une action volontaire : `npx playwright test -c playwright.config.mjs --update-snapshots [--grep <page>]`, suivie d'une relecture des images modifiées (`git diff --stat`, ouverture des PNG) avant commit.
- Déterminisme : mêmes données de démonstration, `animations: 'disabled'`, curseur masqué, mouvement réduit, fuseau Europe/Paris, thème sombre ; seuls les éléments réellement variables sont masqués : `<time>`, `[data-volatile]`, squelettes, **compte à rebours** (repéré par son texte « 01 j 10 h 00 min »), et l'indicateur du serveur de développement Next est caché par `visual/stable.css`. Capture = première hauteur d'écran.
- Stabilité mesurée : plusieurs passes complètes sans reprise → **51/51** (deux fois), 50/51 (échecs = coupure du serveur de développement : `page.goto` bloqué 90 s ou limitation de débit des connexions, jamais une différence d'image). Une reprise (`retries: 1`) absorbe ces coupures. Une connexion par rôle (cookies réutilisés) évite la limitation de débit.
- **Gestion durable des références (13.2.1)** : `tools/visual-references.mjs` + `visual/references.manifest.json` (version du jeu, empreintes SHA-256 des 51 images, navigateur, viewports, `clock`, empreinte des données de démonstration, membre de démonstration) et `visual/REFERENCES-JOURNAL.md` (une entrée par régénération). `npm run visual:verify` détecte toute image modifiée, manquante ou non référencée sans journal ; `visual:review` (après un échec) rassemble attendu/obtenu/diff dans `reports/visual-review/` ; `visual:accept <page> --reason "…"` ne régénère QUE les pages relues (5 au plus), exige un motif de 15 caractères et des données de démonstration identiques à l'empreinte du manifeste (sinon l'écart peut venir des données : refus). Rien n'est masqué pour « faire passer » : seuls les éléments réellement variables le sont (voir ci-dessus). `clock: null` = horloge réelle (références existantes) ; une date ISO dans le manifeste fige l'horloge du navigateur à la prochaine régénération complète. **Limite honnête** : les références actuelles datent d'avant ce dispositif (jeu de données et horloge d'origine non enregistrés) ; la suite complète n'a pas été relancée ici faute de serveur de démonstration dans cette session.
- Limites : émulation Chromium des téléphones (pas le moteur WebKit d'un iPhone) ; avatars Discord non chargés ici (hôte `cdn.discordapp.com` bloqué par le réseau de l'environnement) ; première capture après un démarrage à froid parfois différente (rendu en cours).
- Constats de console relevés pendant l'audit de l'Accueil (non corrigés) : erreur d'hydratation React (« a tree hydrated but some attributes … didn't match »), une ressource 404, et l'indicateur « 1 Issue » de Next en développement. À instruire dans un lot dédié.

## 5. Sécurité (Semgrep local + garde des API)

- Commande : `bash tools/semgrep.sh [--json] [chemins]`. Règles **locales** `security/semgrep/robrun.yml` (13 règles, adaptées à notre architecture : SQL brut non paramétré et concaténé, XSS `dangerouslySetInnerHTML`/`innerHTML`, `eval`, `child_process`, montants en `Number`/`parseFloat`, secrets dans `NEXT_PUBLIC_*` et identifiants codés en dur, mentions Discord non neutralisées, `fetch` hors liste d'hôtes, `process.env` hors configuration, `document.cookie`). Le registre `semgrep.dev` n'est pas joignable : **aucune règle externe**, `--metrics=off --disable-version-check`, aucune donnée envoyée.
- `node tools/check-guards.mjs` : vérifie que chaque handler d'API (149) appelle `guardApi`/`guardRoute` (exceptions justifiées : santé, auth, logo public).
- Résultat du premier passage (584 fichiers) : **13 résultats, 0 vulnérabilité confirmée**.

| Résultat | Nombre | Verdict |
|---|---|---|
| `robrun-raw-sql-unsafe` dans `test-support/db.ts` (liste de tables constante, clé de test) | 5 | Faux positif : aucune entrée utilisateur, base de test uniquement |
| `robrun-child-process` dans `test-support/*.cjs` et `global-setup.ts` (migrations, préparation de base) | 8 | Faux positif : scripts de test, commandes constantes |
| Code de production (`apps/`, `packages/`, `scripts/`) | 0 | — |

- Revue complémentaire par le sous-agent `security-reviewer` (lecture seule, 12 familles de handlers, outillage `tools/`, règles Semgrep) : **0 faille confirmée**, 3 points de vérification (contrôle `anyOf` de `guardApi`, portée des routes RGPD « self », test 403 du Wipe pour un détenteur de `sessions.view` non propriétaire) et recommandations d'amélioration : refuser un `--base` non local (appliqué), élargir les règles Semgrep (`Prisma.raw`, `Set-Cookie`/`cookies().set` sans `httpOnly`, `http.request`, `node:child_process`) et vérifier `mutate:true` sur toutes les écritures (non automatisable proprement dans `check-guards` à ce stade ; **limite connue**). Non vérifié : implémentation interne de `guardApi`, handlers non échantillonnés, comportement avec le vrai Discord.
- Semgrep complète les tests ; ce n'est pas un audit de sécurité complet.

## 6. Qualité du code (Knip)

- Commande : `cd robrun && NODE_OPTIONS=--max-old-space-size=3072 tools/node_modules/.bin/knip --no-progress` (config `knip.json` : monorepo, routes Next, scripts, tests, commandes Discord, points d'entrée dynamiques).
- Premier résultat (`tools/reports/knip.txt`) : **0 fichier inutilisé, 0 dépendance inutilisée**, 46 exports inutilisés, 12 types exportés inutilisés, 1 export dupliqué (`TREASURY_PERMISSIONS | TREASURY_FOUNDER_PERMISSIONS`). Exemples notables : `requirePage` (`page-guard.ts` : les pages utilisent `requireRoute`), `KIND_ICON`, `parseFacts`, `RankBadge`, `SceneBand`.
- **Rien n'est supprimé automatiquement** : ce sont des candidats à relire (certains exports servent aux tests ou à un futur usage ; ceux qui touchent aux gardes d'accès demandent une revue de sécurité avant retrait).

## 7. Illustrations (Sharp + SVGO)

- Commande : `cd tools && node illustrations.mjs [--in=../assets/illustrations/originaux] [--out=../apps/web/public/scenes] [--check] [--force]` ; tests : `node --test test/illustrations.test.mjs` (7/7).
- Dépôt des originaux : `assets/illustrations/originaux/` (alimenté par `tools/imagegen`, avec fournisseur, modèle, graine et prompt conservés en `.json` ; noms attendus : home, login, wiki, academy, strategy, live, intel, ops, admin, clan ; variante téléphone facultative `<nom>-tel.png`).
- Traitement : conversion WebP, redimensionnement (2560 px max, jamais d'agrandissement ; alerte sous 1920 px), variante téléphone 1200×700 (recadrage centré « à relire » si aucune variante fournie), suppression des métadonnées, rotation EXIF appliquée, sRGB, qualité recherchée de 80 à 45 jusqu'au budget (80 Ko large, 60 Ko téléphone, 500 Ko total), contrôle de fidélité (PSNR ≥ 32 dB), SVG optimisé avec `viewBox` conservé et refus de `<script>`, `<foreignObject>`, gestionnaires `on*`, URL externes.
- **Les originaux ne sont jamais modifiés ni écrasés** : empreinte SHA-256 vérifiée avant/après, sortie refusée dans le dossier des originaux.
- Génération : `tools/imagegen/` (file persistante, Pollinations en priorité, jamais de dépense sans accord, aucun SVG/Canvas de substitution) : voir `docs/GUIDE-GENERATION-IMAGES.md`. Manifeste des 10 univers : `docs/MANIFESTE-ILLUSTRATIONS.md`.

## 8. Skills, agents et connecteurs : quand les utiliser

| Besoin | Outil | Usage / condition | Résultat produit ce jour |
|---|---|---|---|
| Direction de conception, nouvelle interface | `frontend-design` (skill projet, copie officielle) | Sur demande ; la direction EL ZOBIUM validée prime (le skill déconseille les étiquettes en majuscules, `da-label` les utilise) | Provenance vérifiée (Apache-2.0, un fichier d'instructions, aucun script, aucun accès réseau) |
| Nettoyage « look IA » | `unslop` | **Seulement sur demande** ; jamais de redesign automatique | — (non lancé : « pas de nouvelle refonte esthétique ») |
| Critique de maquette/écran | `design:design-critique` | Écrans stables, sur captures de référence | Appliquée à l'Accueil (ordinateur + iPhone SE) : a révélé que le compte à rebours variait entre captures et que l'indicateur de développement apparaissait → corrigé dans la suite visuelle |
| Accessibilité | `design:accessibility-review` | Complète axe-core (avant revue manuelle) | `docs/RAPPORT-ACCESSIBILITE-OUTILS.md` (critères WCAG, gravité, correctif minimal, vérifications manuelles) |
| Sécurité d'un diff | `security-review` + sous-agent `security-reviewer` (lecture seule) | Après toute modification d'authentification, permissions, finances, banque, Discord, migrations, secrets | `security-reviewer` lancé sur 12 familles de handlers + outillage + règles Semgrep (voir §5) |
| Revue de code | `code-review`, `simplify` | Avant commit d'un lot de code applicatif (aucun code applicatif modifié ce jour) | Non applicable : seul de l'outillage a changé |
| Documentation de bibliothèques | Context7 (connecté) | Seulement pour une API/option/version incertaine | Pas nécessaire ce jour |
| Règles et vérification du projet | `rob-run-conventions` (charger le fichier du domaine), `rob-run-check` (à la validation) | Avant de toucher un domaine ; vérification complète à la demande | Conventions respectées (aucun domaine touché) |
| Navigateur | Playwright direct (`tools/`) | Captures, audits, journées de test | Utilisé |

### UI UX Pro Max — étudié (code lu, rien exécuté), **non installé**
Dépôt `nextlevelbuilder/ui-ux-pro-max-skill`, commit lu `8b1c526` (15/12/2026), version 2.15.0, licence **MIT**, 794 fichiers, très actif, **absent du répertoire officiel Anthropic**. Lecture seule en clone superficiel hors du projet ; aucun script lancé.

| Question | Constat |
|---|---|
| Contenu | Skill principal `ui-ux-pro-max` (SKILL.md ≈ 19 Ko) + bases CSV locales (80 styles, 194 palettes, 74 associations de polices, 141 règles UX, 23 piles techniques) interrogées par `scripts/search.py` (Python, stdlib) ; 6 sous-skills (`design`, `design-system`, `brand`, `slides`, `banner-design`, `ui-styling`) ; une CLI npm `uipro` (copie les fichiers vers 16 assistants) |
| Scripts du skill principal | Python local : aucun appel réseau, aucun `subprocess` hors tests ; seules URL = liens de polices Google dans l'aperçu HTML optionnel (`--preview`) |
| Écritures | `--persist` écrit `design-system/MASTER.md` (et jetons) dans le projet : à ne **pas** utiliser ici (il créerait une direction concurrente de la direction EL ZOBIUM validée) |
| Sous-skill `design` (logos) | `logo/generate.py` appelle des API d'images externes (Gemini, AtlasCloud, MuAPI, UberLLM) avec clés d'API : **contraire à notre règle** (aucun service d'IA payant ni donnée envoyée à un fournisseur externe) → à exclure |
| Instructions intégrées | Aucune instruction suspecte repérée dans le SKILL.md (pas d'installation, de `curl`, d'`sudo`, d'envoi de données) ; lecture non exhaustive des 794 fichiers |
| Compatibilité | Plugin Claude Code (`.claude-plugin`), skills au format standard ; pas de crochet (hook) automatique repéré |
| Complémentarité | Chevauche `frontend-design` (conseils généraux) et `unslop` (correction du « look IA ») ; apporte surtout des **bases de référence consultables** (palettes, polices, règles UX/accessibilité) |

Décision : **ne pas installer maintenant** (pas de besoin avéré tant qu'aucune refonte n'est demandée, et risque de dérive de direction artistique). Si vous le souhaitez plus tard : copier **uniquement** le dossier `ui-ux-pro-max` (SKILL.md + `data` + `scripts`, sans `design/logo`, sans la CLI npm) dans `.claude/skills/` à l'identique, avec un `UPSTREAM.md`, l'utiliser **sans** `--persist`, en lecture seule, et trancher toute divergence au profit de la direction EL ZOBIUM validée.

## 9. Documentation Discord et sources communautaires

- **Discord (doc officielle)** : lisible **sans modifier la liste d'hôtes autorisés** grâce à un clone en lecture seule du dépôt public `discord/discord-api-docs` dans `/home/user/discord/discord-api-docs` (commit `b2750ed`, fichiers MDX sous `developers/` : `resources/message.mdx`, `components/`, `interactions/`, `topics/rate-limits.mdx`, `topics/permissions.mdx`…). L'ouverture de `discord.com` n'est donc **pas nécessaire** ; elle ne servirait qu'à la version navigable.
- **Reddit** : accès légal = API de données officielle (application enregistrée, OAuth, conditions d'utilisation, restrictions sur l'entraînement de modèles et obligations de suppression) ; l'hôte est refusé par l'environnement → rien contourné ; la voie utilisable ici est l'import manuel d'exports/extraits fournis par l'équipe.
- **YouTube** : API Data v3 officielle (quotas) ; sous-titres téléchargeables seulement pour ses propres vidéos ou avec autorisation ; l'aspiration de transcriptions contourne les conditions → à éviter ; hôte refusé ici ; voie légale = transcriptions fournies par l'auteur.
- **Steam** : déjà utilisé via `api.steampowered.com` (statistiques, actualités du jeu) ; `steamcommunity.com` est autorisé mais le HTML de la communauté relève d'une zone grise → import manuel de contenus choisis.
- **Aperçu fidèle des embeds sans message réel** : recommandation = rendu **local interne** (HTML/CSS reproduisant l'embed à partir des constructeurs de `apps/bot/src/commands/*` et `design.ts`) + capture Playwright, sans appel Discord. `@skyra/discord-components-core` 4.0.2 (MIT, dernière mise à jour juin 2025) est une alternative mais ne couvre probablement pas les composants récents. Aucun message n'est envoyé dans les deux cas.

## 10. Méthode de travail (productivité et mémoire)

1. **Un seul traitement lourd à la fois** (audit, Lighthouse, build, suite complète, ESLint) ; mesures Lighthouse jamais en parallèle.
2. Arrêter les serveurs de démonstration inutilisés ; ne tuer que les processus démarrés par soi (par identifiant) ; `npm run build` impose de recréer le `.next` de développement.
3. Captures et audits **par lots** ; filtres `--filter`/`--grep` pour relancer une seule page.
4. Tests **ciblés** pendant le développement ; suite complète, build et `rob-run-check` seulement à la validation finale.
5. `NODE_OPTIONS=--max-old-space-size=3072` pour ESLint/Knip (risque de manque de mémoire).
6. Ne pas exporter `POSTGRES_*` dans le shell avant la suite complète (fait échouer `railway-config`).
7. Suivi persistant : décisions et résultats écrits dans ce guide, `CLAUDE.md` et `docs/RAPPORT-*.md` **avant** tout résumé de contexte ; un commit poussé par jalon.
8. Agents spécialisés seulement pour une vraie valeur (revue indépendante, travail réellement parallèle) ; pas de multiplication au détriment de la stabilité.
9. Le conteneur peut redémarrer : la base PostgreSQL, `tools/node_modules` et le venv Semgrep doivent être relancés (voir §1).

## 11. Mise à jour des outils

1. `cd tools && npm outdated` ; modifier une version à la fois (versions épinglées), `npm install --save-exact`, relancer l'outil concerné et `npm audit` (dans `tools/`).
2. Playwright : la version de `@playwright/test` doit suivre celle du navigateur préinstallé (ici 1.63.0 ↔ Chromium 158) ; ne pas lancer `playwright install`.
3. Après une mise à jour de Playwright ou du système de polices : régénérer **explicitement** les références visuelles et relire les images.
4. Semgrep : `pip install -U semgrep==<version>` dans le venv ; relancer, comparer au tableau du §5.
5. Skill `frontend-design` : recopier depuis le dépôt officiel et mettre à jour `UPSTREAM.md` (jamais de modification locale du `SKILL.md`).
6. Jamais d'installation dans l'application ni dans les images : tout reste dans `tools/`.

## 12. Limites connues (résumé)

- Aucune validation avec le vrai Discord ; faux Discord de démonstration seulement.
- Aucune mesure sur Railway ; production locale ≠ Railway.
- Émulation Chromium des téléphones (pas de WebKit).
- Défauts d'accessibilité confirmés mais non corrigés ; contrastes sur images à vérifier à la main.
- UI UX Pro Max : étudié mais non installé (voir §8).
- `check-guards` ne vérifie pas `mutate:true` ; Semgrep local = règles écrites par nous (couverture limitée).
- `tools/node_modules` (≈ 190 Mo) et le venv Semgrep sont à recréer après un redémarrage.
