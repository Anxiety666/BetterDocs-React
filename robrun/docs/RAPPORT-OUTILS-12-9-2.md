# EL ZOBIUM — Audit des capacités, outils, plugins, skills et MCP

Rapport d'inventaire et de recommandations (aucune installation, aucune modification du site, du bot, de la sécurité ou des configurations). Constaté le 15/12/2026 dans la session cloud actuelle. Sources : inspection du conteneur, listes d'outils de la session, catalogue de plugins et de connecteurs du compte, registre npm / PyPI (lecture seule), recherche GitHub (lecture seule, périmètre restreint).

Principe : « installé » ≠ « utilisable ». Chaque ligne indique l'état réel : **Utilisable** (je l'ai ou je peux l'appeler maintenant), **Disponible** (existe mais je ne l'ai pas utilisé / pas encore activé), **En panne** (configuré mais ne se connecte pas), **Absent**.

---

## 1. Inventaire de l'environnement actuel

### 1.1 Plugins Claude Code
| Élément | État réel |
| --- | --- |
| Plugins activés sur le compte claude.ai (`ListPlugins`) | **Aucun** |
| Plugin « unslop » (marketplace du compte) | **Utilisable** : sa copie est aussi dans `.claude/skills/unslop` (déjà employée en 12.9.2) |
| Plugin « Design » (Anthropic, dépôt `knowledge-work-plugins`) | **Skills utilisables** (`design:design-critique`, `design:accessibility-review`, `design:design-system`, `design:design-handoff`, `design:ux-copy`, `design:user-research`, `design:research-synthesis`) ; ses **serveurs MCP sont en panne** (Figma, Slack, Notion, Linear, Asana, Atlassian, Intercom : « Proxy refused to open a tunnel 403 ») |
| Plugin « discord » (canal de discussion Claude ↔ Discord) | **En panne** (connexion fermée) ; il n'a de toute façon aucun lien avec le bot El Zobbot |
| Plugin « browser-use » | **Disponible** (outils `browser_exec`, `browser_screenshot`) mais **non utilisé** : Playwright direct est plus simple et déjà validé |
| `claude-code-setup`, `cowork-plugin-management`, `anthropic-skills` | Utilisables mais **sans rapport** avec EL ZOBIUM (documents, tableurs, widgets, etc.) |

### 1.2 Skills
- **Du projet** (`.claude/skills`) : `unslop` (copie à l'identique), `rob-run-conventions` (conventions par domaine), `rob-run-check` (vérification complète sur bases isolées), `claude-automation-recommender`. **Utilisables.**
- **Génériques** : `code-review`, `simplify`, `security-review`, `run`, `claude-api`, `loop`, `update-config`, `fewer-permission-prompts`, `init`… **Utilisables.** Les skills du plugin Design (voir 1.1) complètent le tout.
- **Non utilisés à ce jour** : `design:accessibility-review`, `design:design-critique`, `code-review`, `security-review`. C'est un manque de ma part, pas un manque d'outil : ils sont disponibles.

### 1.3 Serveurs MCP / connecteurs
| Serveur | État | Utilité pour EL ZOBIUM |
| --- | --- | --- |
| **Context7** (connecteur claude.ai) | **Utilisable** | Documentation à jour (Next, Tailwind, discord.js, Prisma, Playwright…) |
| `claude-artifacts`, `Claude_Docs` | Utilisables | Publication de pages/documents ; sans rapport direct avec le site |
| Gmail, Google Docs/Drive/Sheets | Utilisables | Hors sujet (données personnelles : **ne pas les utiliser**) |
| `claude-code-remote` (sessions, environnement, déclencheurs) | Utilisable | Gestion de l'environnement cloud, sessions parallèles |
| Figma (connecteur annuaire) | **Non installé** | Voir §3 |
| Google Agenda, Indeed, Spotify | Non connectés | Hors sujet |

### 1.4 Agents et sous-agents
`general-purpose`, `Explore` (recherche large en lecture seule), `Plan`, **`security-reviewer`** (projet, lecture seule), `claude-code-guide`, `web-fetch`, `statusline-setup`, plus la duplication de moi-même (`fork`). **Utilisables**, mais je ne les lance que si vous le demandez explicitement (règle de la session) ; c'est la principale raison pour laquelle je n'ai pas fait de revues parallèles jusqu'ici.

### 1.5 Hooks
- Projet (`.claude/settings.json`) : `protect-files.mjs` (avant écriture/commande : secrets, migrations commitées, skills externes) et `format-prettier.mjs` (après édition). Testés (`hooks.test.mjs`). **Pas une frontière de sécurité** (le dit le README).
- Hôte : rappel de fin de tour (commit/push des changements non poussés), blocage de `sleep` en avant-plan, blocage des commandes contenant `.env` / `.key`.

### 1.6 Outils de développement
**Utilisables** : Node 22, TypeScript, ESLint 10, Prettier, Vitest + PostgreSQL 16 réel, Prisma, Next 15, Git, `gh` (API REST seulement), ffmpeg, ImageMagick (`convert`), Python 3 + Pillow, Java, `sharp` (présent via Next, non déclaré). **Absents du conteneur** : Docker (validé seulement par la CI), Lighthouse, axe-core, Knip, Semgrep, Storybook.
Machine : 4 cœurs, 16 Go de RAM (≈ 9 Go déjà occupés par PostgreSQL + `next dev` + Chromium).

### 1.7 Recherche
`WebSearch`, `WebFetch`, Context7, `gh` (recherche de code/dépôts). Réseau limité à une liste blanche (registres de paquets, GitHub, MetaForge, Steam, une trentaine de sites de jeu listés dans la session). **Refusés** : Reddit, YouTube, `cdn.discordapp.com`, `discord.com` et la plupart des autres hôtes.

### 1.8 Design et création visuelle
**Utilisables** : Unslop, skills Design (critique, système, handoff, accessibilité, textes), génération **par le code** (SVG, CSS, canvas, Pillow/sharp pour recadrer/compresser/convertir en WebP). **Absent : aucun outil de génération d'images** (ni diffusion, ni accès à une API d'images).

### 1.9 Tests navigateur
**Utilisables** : Playwright 1.66 + Chromium préinstallés (captures, parcours, émulation iPhone SE / Pixel 7). Scripts du dépôt : `capture-phase1291.cjs`, `journeys-phase1291.cjs` (29 contrôles, 29/29), `perf-phase1291.cjs`, `ui-audit-phase111.cjs`. Faux Discord pour le bot.

### 1.10 Sécurité, performance, accessibilité
- **Sécurité** : `security-reviewer`, skill `security-review`, `npm audit` (0 vulnérabilité), CI, tests 401/403/CSRF, hooks. **Pas de SAST** (Semgrep) ni de dépôt de secrets scanné automatiquement.
- **Performance** : script maison sur serveur de développement (**indicatif seulement**). Pas de Lighthouse, pas de budget de poids de page.
- **Accessibilité** : audit maison (cibles tactiles ≥ 44 px : 66 pages, 0 défaut), contrastes vérifiés dans `settings/contrast`. **Pas de moteur axe-core** : je n'ai donc pas de mesure automatique WCAG complète (rôles ARIA, noms accessibles, ordre de focus, contraste réel rendu).

---

## 2. Ce qui me limite réellement

| Domaine | Limite constatée | Gravité |
| --- | --- | --- |
| **Direction artistique / illustrations** | Je ne peux pas générer d'images (peintures, scènes, rendus d'objets). Je ne sais livrer que du vectoriel original, du CSS et des emplacements (`public/scenes/<nom>.webp`). La critique externe (« immersion perfectible ») vise précisément ce qu'aucune amélioration de code ne remplacera : **des images originales**. | **Majeure** |
| **UI/UX** | Je conçois bien la structure, moins la « sensation premium » sans référence visuelle. Un seul jeu de règles (Unslop) a guidé : pas de bibliothèque de patterns gaming ni de revue critique indépendante. | Moyenne |
| **Analyse des captures** | Je vois les images, mais je dois les redimensionner (planches contact) et je ne vois pas le mouvement ni les micro-interactions ; je ne mesure pas à l'œil les contrastes ni les alignements au pixel. | Moyenne |
| **Tests visuels** | Aucune **régression visuelle** automatisée (pas de comparaison d'images référence/nouvelle) : une retouche de CSS peut casser une page sans alerte. | Moyenne |
| **Téléphone** | Émulation Chromium seulement : pas de vrai clavier virtuel, pas de vraie barre d'adresse mobile, pas de tactile réel, pas de Safari iOS. « Vérifier le clavier » n'est qu'approché. | Moyenne |
| **Documentations** | Context7 couvre bien les bibliothèques ; **la documentation Discord officielle (`discord.com`) est inaccessible** depuis le réseau. | Moyenne |
| **Recherche ROB RUN / communauté** | Reddit et YouTube sont refusés, Steam/MetaForge et quelques sites seulement joignables ; pas de transcription vidéo. La base de connaissances ne peut pas progresser sur ces sources sans export fourni par vous. | Majeure pour INTELLIGENCE |
| **Messages Discord** | Aucun rendu fidèle d'un embed (le faux Discord vérifie les limites de l'API, pas l'apparence) ; **aucun test réel**. La qualité visuelle des embeds repose sur mon jugement du JSON. | Moyenne |
| **Performance** | Mesures sur serveur de développement uniquement ; pas de Lighthouse ni de profil de poids JS. | Moyenne |
| **Sécurité** | Pas de SAST automatisé ; pas de scan de secrets ; les revues indépendantes dépendent de votre accord pour lancer un sous-agent. | Faible à moyenne |
| **Mémoire / interruptions** | Contexte long → résumés qui font perdre des détails (déjà arrivé) ; ESLint complet peut saturer la mémoire ; suite de tests ≈ 6–7 min incompatible avec d'autres gros processus ; `npm run build` corrompt le cache du serveur de démonstration (redémarrage manuel à chaque fois). | Majeure pour la cadence |
| **Rapidité** | Pas de parallélisme sans sous-agents ; démonstration à reconstruire après chaque build ; captures pleine page = 111 images à relire. | Moyenne |
| **Réseau** | Liste blanche stricte : toute nouvelle source ou outil hors npm/PyPI/GitHub doit être autorisé explicitement. | Faible (contraignant mais sain) |

**Capacités qui manquent vraiment** (par ordre d'impact) : 1) générer ou obtenir des images originales de qualité ; 2) mesure automatique d'accessibilité et de performance ; 3) régression visuelle ; 4) une bibliothèque de composants isolés pour itérer vite sans lancer toute l'application ; 5) sources communautaires lisibles ; 6) un rendu fidèle des embeds Discord.

---

## 3. Recherche des outils complémentaires

Vérifications faites : existence et version sur le registre officiel (npm / PyPI), licence, date de dernière publication, mainteneur, présence dans l'annuaire Anthropic. **Limite** : mon accès GitHub est restreint à ce dépôt, je n'ai donc pas pu **lire le contenu** des dépôts tiers ; toute recommandation concernant un plugin tiers suppose une lecture du code avant installation.

| Outil | Existence / provenance | Maintenance | Licence | Remarques |
| --- | --- | --- | --- | --- |
| **Frontend Design** (plugin Anthropic) | Annuaire Anthropic, éditeur « anthropics » (dépôt `claude-plugins-official`), v1.1.1, un seul skill, périmètre « contenu isolé » | Mis à jour 27/10/2026 | — | Gratuit, aucune permission réseau |
| **Design** (plugin Anthropic) | Annuaire Anthropic, v1.2.0 | à jour | — | Skills déjà visibles chez moi ; MCP en panne |
| **UI UX Pro Max** (`nextlevelbuilder/ui-ux-pro-max-skill`) | Dépôt GitHub existant (recherche), **non présent dans l'annuaire Anthropic** (non trouvé par mes recherches) | dernière activité 14/12/2026 | MIT | Popularité très élevée (≈ 164 000 étoiles d'après l'API : chiffre non vérifié, à ne pas considérer comme une garantie). **Contenu non audité.** |
| **Unslop** | Déjà présent, auteur identifié (@heydamir, CC BY 4.0) | — | CC BY 4.0 | Aucun complément officiel trouvé |
| **UI/UX Behaves** (communauté, annuaire) | v1.5.0, auteur individuel | nov. 2026 | n.d. | Règles par état d'écran (vide, erreur, tableau, formulaire) + commandes `audit`/`review` |
| **VectorLab UI/UX Skills** (communauté) | v1.0.0 | sept.–oct. 2026 | n.d. | Inclut un skill `anti-slop` : **doublon d'Unslop** |
| **Axe Accessibility** (Deque, partenaire) | Annuaire, éditeur « dequelabs », v0.2.0 | sept. 2026 | n.d. | Serveur MCP **distant** : probablement bloqué par le réseau et enverrait du contenu de page à un service externe → déconseillé ici |
| **axe-core** + **@axe-core/playwright** | npm : 4.14.1, mainteneurs Deque | publié 14/12/2026 (core), 24/11/2026 (adaptateur) | MPL-2.0 | Local, gratuit, s'intègre à mes scripts Playwright actuels |
| **Lighthouse** + **@lhci/cli** | npm : 13.8.0 / 0.17.0, équipe Chrome | 14/12/2026 et 09/12/2026 | Apache-2.0 | Local ; mesures fiables seulement sur build de production |
| **Playwright** | Déjà installé (1.66.0) | 14/12/2026 | Apache-2.0 | Contient aussi les captures de régression visuelle (`toHaveScreenshot`) |
| **Playwright MCP** (`@playwright/mcp` 0.0.87) | npm, mainteneur Playwright | 10/12/2026 | Apache-2.0 | Version 0.x ; **doublon** de mon usage direct de Playwright |
| **Chrome DevTools MCP** (`chrome-devtools-mcp` 1.16.0) | npm, Apache-2.0, maintenu | 09/12/2026 | Apache-2.0 | Traces de performance, console, réseau ; éditeur à confirmer (non vérifié) ; utile pour la performance réelle |
| **Context7** | Déjà connecté (connecteur) ; paquet `@upstash/context7-mcp` 4.9.9 | 10/12/2026 | MIT | **Doublon** : ne rien installer |
| **Figma MCP** | **Officiel** : connecteur de l'annuaire (« Figma », non installé, compte Figma requis). Le paquet npm `figma-developer-mcp` est **tiers** (dernière mise à jour 18/06/2026) ; `@figma/mcp` **n'existe pas** | — | — | Utile **seulement** si vous produisez des maquettes dans Figma ; sinon inutile |
| **Storybook** | npm 11.0.5, MIT | 14/12/2026 | MIT | Utile pour itérer sur les composants (cartes, comparateur) ; **lourd** (dépendances, build) |
| **Sharp** | Déjà présent via Next (0.35.6) | 28/11/2026 | Apache-2.0 | À déclarer explicitement pour produire/optimiser les WebP |
| **Motion** | npm 15.0.2, MIT | 08/12/2026 | MIT | Micro-interactions ; ajoute du JavaScript client ; CSS suffit pour 90 % des cas |
| **Semgrep** | **PyPI** 1.189.0 (le paquet npm « semgrep » 0.0.1 est un homonyme abandonné de 2022 : **ne pas l'installer**) | actif | LGPL-2.1 (moteur) | Règles gratuites communautaires ; installation par `pip`, pas de compte nécessaire pour le mode local |
| **Knip** | npm 6.56.0, ISC | 13/12/2026 | ISC | Fichiers, exports et dépendances inutilisés ; utile après la refonte (beaucoup de classes `da-*` et de composants remplacés) |
| **SVGO** | npm 4.1.0, MIT | 24/08/2026 | MIT | Nettoie/minifie les SVG d'illustrations |
| **pa11y** | npm 10.0.0 | 26/11/2026 | LGPL-3.0 | **Doublon** d'axe-core |
| **Canva, Adobe, Subframe, Moda, Webflow, Magic Patterns…** (connecteurs de l'annuaire) | Existent | — | **Payants / comptes externes** | Envoi de contenu à des tiers, pas d'usage pour un site existant : **déconseillés** |

---

## 4. Design et expérience utilisateur : ce qui apporterait une vraie valeur au-delà d'Unslop

Unslop est une méthode de **nettoyage** (retirer ce qui sonne « généré par IA »). Il ne fournit ni références gaming, ni bibliothèque de patterns, ni mesure. Ce qui manque :

1. **Revue critique indépendante** (skill `design:design-critique`, déjà disponible) à lancer sur les captures avant chaque étape.
2. **Règles par état d'écran** (vide, erreur, chargement, tableau, formulaire) : « UI/UX Behaves » est le plus pertinent pour les formulaires d'administration et les tableaux (rappels, finances) ; à lire avant installation.
3. **Composants isolés** (Storybook) pour concevoir cartes d'équipement, comparateurs et parcours Académie sans relancer la démo : gain réel de vitesse, mais coût d'installation et de maintenance non négligeable. Une alternative légère : **une page de galerie interne** (`/admin/design`, hors production) construite avec les composants existants. À décider.
4. **Mesure** : axe-core (accessibilité), Lighthouse (performance, build de production), régression visuelle Playwright (comparaison automatique de captures). Ce sont les trois contrôles qui font le plus défaut.
5. **Référence visuelle** : la vraie lacune de « premium » est l'image (voir §5), pas le code.

Plugins de design « méthode » supplémentaires (UI UX Pro Max, VectorLab) : leur apport par rapport à Unslop + Frontend Design est **incertain** et se recoupe ; à n'envisager qu'après lecture et seulement un à la fois.

---

## 5. Illustrations et ressources graphiques

**Ce que je peux réellement faire avec l'environnement actuel**
- Illustrations **vectorielles originales** (SVG) : motifs, silhouettes, scènes simples, icônes cohérentes, emblèmes, bannières géométriques.
- Traitement : recadrage, redimensionnement, conversion WebP, variantes téléphone (`<nom>-tel.webp`), compression (Pillow, ImageMagick, sharp), nettoyage SVG (SVGO si autorisé).
- Intégration : emplacements déjà prêts (`public/scenes/`, `ScenePhoto`, `da-photo`, repli propre si fichier absent).

**Ce que je ne peux pas faire** : peindre des scènes immersives, rendre des objets (armes, véhicules, coffres) avec matières et lumière, faire des portraits ou des décors réalistes. Aucun outil de génération d'images n'est disponible ; **je ne le simulerai pas** avec du vectoriel présenté comme équivalent.

**Images à fournir (générées séparément, par exemple avec ChatGPT)**, d'après `docs/ILLUSTRATIONS-A-FOURNIR.md` :
| Fichier | Usage | Format |
| --- | --- | --- |
| `login.webp` + `login-tel.webp` | Écran de connexion (priorité n° 1) | 1920×1080 + 750×1334 ; sujet d'un côté, zone calme pour le titre |
| `home.webp` + `home-tel.webp` | Bannière du tableau de bord | idem |
| `wiki.webp`, `strategy.webp`, `academy.webp`, `live.webp`, `intel.webp`, `admin.webp`, `clan.webp` (+ `-tel`) | Bandeaux d'univers | 1920×600 environ ; sombres, texte lisible par-dessus |
| (option) pastilles d'équipements | Fiches d'armes, véhicules, clés | 512×512, fond transparent |

Règles : style **original** (pas de personnage, logo, interface ni capture du jeu), cohérent avec « braquages de nuit, plans, casiers d'équipement », palette encre/crimson/or, pas de texte incrusté. Les images ne seront **jamais présentées comme des captures officielles** ; une mention « illustration originale, non issue du jeu » reste affichée (déjà prévue par `SCENE_NOTE`). Optimisation et intégration : je m'en charge.

---

## 6. Discord et El Zobbot

| Besoin | Constat | Outil / approche |
| --- | --- | --- |
| Conception des embeds, boutons, menus | Déjà centralisé dans `commands/design.ts` ; discord.js 14.28 et ses constructeurs sont présents | **Aucun nouvel outil** ; Context7 pour l'API discord.js |
| Aperçu visuel des messages | N'existe pas côté bot (le site a `discord-text.tsx` pour le texte) | **Construire** un rendu d'aperçu d'embed en HTML + capture Playwright (interne, gratuit) pour juger l'apparence sans envoyer de message |
| Tests d'interactions | Faux Discord strict (limites de l'API, 50035) ; commandes testées sous le vrai rôle `robrun_bot` | Suffisant pour la logique ; **ne remplace pas** la recette réelle (`docs/RECETTE-DISCORD-REEL.md`) |
| Documentation Discord | `discord.com` bloqué | Demander l'autorisation de l'hôte de documentation, ou passer par Context7 / discord.js |
| Détection d'erreurs / permissions manquantes | Déjà : `explainDiscordError`, diagnostic d'automatisation | Rien à ajouter ; Semgrep pourrait repérer des appels non protégés |
| Plugin « discord » | Sert à discuter avec Claude, **pas** à tester le bot | Inutile pour ce besoin |

Le niveau de qualité du bot peut égaler celui du site **sans outil externe** ; ce qui manque est l'aperçu fidèle et surtout un test réel dans un serveur Discord (action de votre côté).

---

## 7. Recherche et connaissances ROB RUN (ZOBIUM INTELLIGENCE)

| Source | Accès actuel | Remarque |
| --- | --- | --- |
| Officiel (Kefir, aide, Steam) | **Oui** (`kefirgames.helpshift.com`, `api.steampowered.com`, `steamcommunity.com`) | Déjà importé ; classé OFFICIAL |
| MetaForge | **Oui** (API contrôlée) | Déjà importé |
| Sites de guides listés (≈ 25) | **Oui**, lecture manuelle | Recoupement déjà géré par `crosscheck.ts` |
| Reddit | **Non** (refusé) | **Ne pas contourner** ; seul un export fourni par vous serait exploitable |
| YouTube / transcriptions | **Non** | Idem ; transcriptions collées par vous = utilisables |
| Wikis / forums autres | Non listés | À autoriser au cas par cas |
| Recherche multilingue | Capacité du modèle (moi) | Je peux rédiger des résumés français **faits par moi** et étiquetés comme tels ; pas de service de traduction externe (aucun envoi de données) |
| Détection de contradictions, structuration, actualisation | Déjà dans le dépôt (`crosscheck`, LIVE avec brouillons à valider, fiches « à revérifier ») | Aucun outil externe nécessaire |

Aucun outil à installer n'améliore ce domaine tant que les accès restent limités ; le gain vient de **sources que vous me transmettez** (exports de discussions, transcriptions autorisées) et de leur validation éditoriale.

---

## 8. Productivité et autonomie

Problèmes réels de la session : perte de détails par résumé, saturation mémoire (ESLint, tests + serveur), démonstration à relancer après chaque build, validation longue.

Mesures sans coût :
1. **Mémoire persistante** : CLAUDE.md et le rapport de phase servent déjà ; ajouter **un skill de projet « recette visuelle »** qui décrit la procédure de captures/parcours/restauration du serveur (pour ne plus la redécouvrir).
2. **Un seul gros processus à la fois** (suite de tests OU captures OU build) ; ESLint par dossier avec `NODE_OPTIONS=--max-old-space-size=3072` (déjà appliqué).
3. **Revues parallèles** (`security-reviewer`, `design-critique`, `code-review`) : disponibles ; je les lance **sur votre accord** à chaque étape importante.
4. **Knip** et **régression visuelle** pour prévenir les régressions de refonte.
5. **Script unique** `validate:all` (format, lint, tsc, tests ciblés) pour éviter de recomposer les commandes.

---

## 9. Recommandations

Classement tenant compte de : gratuit, local, aucun envoi de donnée, pas de doublon.

### Catégorie 1 — Indispensables (apport direct, risque très faible)
| Outil | Catégorie | Lien officiel | Utilité pour EL ZOBIUM | Compatibilité | Coût | Prérequis / permissions | Risques | Ressources | Installation | Gain | Doublon |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| **axe-core** + `@axe-core/playwright` | Accessibilité | npmjs.com/package/axe-core | Mesure WCAG automatique sur toutes les pages (contrastes réels, noms accessibles, focus) | Branché sur Playwright déjà présent | Gratuit (MPL-2.0) | Node ; lit les pages locales uniquement | Faux positifs à trier ; dépendance de test | Faible | `npm i -D axe-core @axe-core/playwright` (depuis `robrun/`, workspace de test) | Fin du « je pense que c'est accessible » | Aucun (mon audit actuel ne vérifie que les cibles tactiles) |
| **Régression visuelle Playwright** (`toHaveScreenshot`, déjà dans Playwright) | Tests visuels | playwright.dev | Alerte si une retouche de CSS change une page | Déjà installé | Gratuit | Captures de référence à versionner (poids) | Captures dépendantes de la police/OS : à fixer en CI | Moyenne | Aucune installation ; script à écrire | Prévention des régressions sur 40 pages | Aucun |
| **Images originales** (fournies par vous) | Illustration | — | Résout le principal défaut relevé (immersion) | Emplacements prêts | Selon votre outil | Fichiers WebP | Droits / originalité à votre charge | — | Dépôt dans `public/scenes/` | **Le plus fort gain visuel** | Aucun |
| **Skills `design:*` + `security-review` + `code-review`** (déjà disponibles) | Revue | — | Critique indépendante avant validation | Prêts | Gratuit | Aucune | — | — | Rien à installer | Qualité de rendu et de sécurité | Aucun |

### Catégorie 2 — Fortement recommandés
| Outil | Rôle | Lien | Utilité | Coût / prérequis | Risques | Installation | Gain | Doublon |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| **Lighthouse** (+ `@lhci/cli` en CI, option) | Performance, accessibilité, bonnes pratiques | npmjs.com/package/lighthouse | Mesures sur build de production : poids, LCP, CLS, SEO inutile (site privé) | Gratuit ; Chromium déjà présent | Scores variables, à interpréter | `npm i -D lighthouse` ; lancement sur `next start` | Mesures de performance réelles | Remplace mon script indicatif |
| **Frontend Design** (plugin Anthropic) | Skill design | github.com/anthropics/claude-plugins-official (dossier `plugins/frontend-design`) | Seconde direction d'interface complémentaire à Unslop | Gratuit ; contenu isolé, sans MCP | Style opiniâtre à comparer avec la direction actuelle | via `/plugin` (marketplace officielle) | Contre-proposition de composition | Partiel avec Unslop |
| **Knip** | Code mort | npmjs.com/package/knip | Nettoyer les composants et classes remplacés par la refonte | Gratuit (ISC) | Faux positifs sur exports dynamiques Next | `npm i -D knip` | Base plus légère, moins de dette | Aucun |
| **Semgrep** (via **pip**, mode local) | SAST | pypi.org/project/semgrep | Règles de sécurité JS/TS/Next sur tout le dépôt, complémentaire à `security-reviewer` | Gratuit ; aucun compte, **aucune** télémétrie à activer (`--metrics=off`) | Règles à choisir sans envoi de code (pas de `--config auto`) ; temps de scan | `pip install semgrep` | Détection automatique de classes de failles | Complète la revue manuelle |
| **sharp** (déclaré) + **SVGO** | Images / SVG | npmjs.com/package/sharp, /svgo | Pipeline WebP : formats large/téléphone, compression, nettoyage SVG | Gratuit | Aucun notable | `npm i -D sharp svgo` + script `assets:build` | Cohérence et poids des images | Aucun |

### Catégorie 3 — Facultatifs
| Outil | Quand l'envisager |
| --- | --- |
| **Chrome DevTools MCP** (`chrome-devtools-mcp`) | Si l'on veut des traces de performance et de la console directement dans la conversation ; éditeur à confirmer ; consomme la mémoire d'un Chrome de plus |
| **Storybook** | Si vous voulez itérer sur les composants hors application ; alternative plus légère : page de galerie interne |
| **UI/UX Behaves** | Pour une revue systématique des formulaires/tableaux d'administration ; **lire son contenu avant** |
| **Motion** | Seulement si le CSS ne suffit pas (transitions de liste, regroupements) ; ajoute du JS client |
| **Figma (connecteur officiel)** | Seulement si vous préparez des maquettes dans Figma ; compte requis |
| **UI UX Pro Max** | Après lecture du dépôt, comme source d'inspiration de palettes/typographies ; recoupe Unslop et Frontend Design |

### Catégorie 4 — Inutiles ou déconseillés
- **Playwright MCP**, **Context7 MCP (paquet)** : doublons de ce que j'ai déjà (Playwright direct, Context7 connecté).
- **pa11y** : doublon d'axe-core, licence LGPL.
- **Paquet npm `semgrep`** : homonyme abandonné (0.0.1, 2022) ; **n'utiliser que le paquet PyPI**.
- **`figma-developer-mcp`** (tiers) : non officiel ; préférer le connecteur officiel si Figma est un jour utilisé.
- **Axe Accessibility (MCP distant)** : service distant, envoi de contenu, probablement bloqué par le réseau.
- **VectorLab UI/UX Skills** : doublon d'Unslop (`anti-slop`).
- **Canva, Adobe, Subframe, Moda, Webflow, Magic Patterns, Copy Any Design** : comptes/abonnements externes, envoi de données à des tiers, génération de sites entiers hors sujet ; **ne pas utiliser**.
- **Plugins Gmail / Drive / Sheets / Spotify / Indeed** : sans rapport, données personnelles.

### Combinaison optimale proposée (minimale)
1. **Vous** : fournir les images originales (`login`, `home`, puis les bandeaux d'univers).
2. **Outils** : `axe-core` + `@axe-core/playwright`, Lighthouse, Knip, Semgrep (PyPI, local), sharp + SVGO — tous gratuits et locaux, **aucun plugin** à ajouter pour cela.
3. **Plugin** : Frontend Design (Anthropic) à titre de contre-avis ; skills `design:*` et revues déjà disponibles.
4. **Procédure** : un skill de projet « recette visuelle » + script `validate:all`, rien de plus.
Total : 5 paquets de développement, 1 plugin, aucun abonnement, aucun service externe.

Réglages que je demanderais : autoriser l'hôte de documentation Discord (si vous le souhaitez), et vos accords pour les installations ci-dessus **une par une**.

---

## 10. Vérifications complémentaires

### Pages « Page introuvable » : `/admin/membres` et `/admin/roles`
**Anciennes routes du script de capture, pas des liens cassés.**
- Ces deux chemins n'existent **dans aucune version** du code : aucune page `(prive)/admin/membres` ni `admin/roles` dans l'historique Git, aucune entrée dans `ROUTES` (`lib/routes.ts`), et **aucun composant** ne pointe vers eux (seules les routes d'API `/api/admin/roles/...` existent, et elles sont correctes).
- Ils ont été ajoutés à la liste du script `test-support/capture-phase1291.cjs` à la phase 12.9.1 (commit `d09645a`) et n'ont jamais été corrigés ; la capture montre donc la page 404 légitime.
- Les vraies pages équivalentes existent et sont bien capturées : **`/membres`** (annuaire) et **`/admin/permissions`** (rôles et droits).
- Conséquence : l'archive ZIP contient deux captures sans valeur (3 appareils × 2 pages = 6 fichiers). **Correction proposée (non appliquée, vous avez demandé de ne rien modifier)** : retirer ces deux entrées du script et régénérer le ZIP.

### Dernier commit de la phase 12.9.2 et CI
- Dernier commit : **`6eb63fb`** (« Phase 12.9.2 : validation après généralisation, rapport, CLAUDE.md et archive de captures »), précédé de `64cfbcf` (généralisation), `1d1a3c3` (archive des propositions) et `89b508b` (propositions).
- CI de `6eb63fb` : job **`docker` : succès** ; job **`verifier` : voir le message de fin de ce rapport** (il était encore en cours à la rédaction ; je ne l'annonce « vert » qu'après lecture du résultat).
- Rappel des contrôles locaux : suite 1712/1712, parcours 29/29, build OK, 0 vulnérabilité.

---

## 11. Respect des autorisations
Rien n'a été installé ni activé ; aucune configuration de sécurité modifiée ; aucun secret ni donnée privée envoyé ; aucun service payant ; ni le site ni le bot modifiés ; pas de phase 13. Les seules écritures sont ce rapport. Les consultations externes se sont limitées à des métadonnées publiques de paquets (`npm view`, `pip index`) et à la recherche GitHub, sans transmettre d'information sur le projet.
