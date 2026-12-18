# Références visuelles — procédure reproductible (phase 13.2.1)

Les 51 références (17 pages × 3 appareils) ne sont comparables que si **les données et l'état de démonstration sont identiques** à chaque passage. Cause des écarts constatés avant 13.2.1 : références prises sur un état « sale » (conversations et mémoire de l'assistant visibles dans la colonne de droite de ZOBIUM INTELLIGENCE) et une section dépendant de la date (« À découvrir aujourd’hui » de l'encyclopédie, désormais `data-volatile`, donc masquée).

## Préparer l'état (base de DÉMONSTRATION uniquement, nom contenant « test »)
1. Créer la base : copie de `robrun_ui127_test` (`CREATE DATABASE robrun_shots_test TEMPLATE robrun_ui127_test`), appliquer les migrations (`npm run db:migrate:deploy`).
2. Lancer le faux Discord (`test-support/fake-discord-server.ts`, `E2E_SEED_DEMO=1`) puis `next dev` sur le port 3000 avec les variables de démonstration (voir `docs/GUIDE-OUTILS-EL-ZOBIUM.md`).
3. **Remettre à zéro l'état de l'assistant** avant chaque passage : `DELETE FROM "AssistantPreference"; DELETE FROM "AssistantConversation"; DELETE FROM "AssistantFeedback";`.
4. Empreinte des données : `DEMO_DATABASE_URL=… node visual-references.mjs fingerprint` ; elle doit égaler `demoDataFingerprint` du manifeste (`e3dba226b3a16ab6` à la régénération de 13.2.1).

## Vérifier
- `npm run visual:verify` : images conformes au manifeste (empreintes SHA-256).
- `BASE=http://localhost:3000 npx playwright test -c playwright.config.mjs --trace off --retries=0` : doit donner 51/51 **deux fois de suite**.
- En cas d'échec : `npm run visual:review`, relire attendu/obtenu/diff ; ne jamais accepter sans relecture (`visual:accept <page> --reason "…"`, 5 pages au plus).

## Limites
Émulation Chromium des téléphones (pas WebKit) ; mode développement (`next dev`) ; avatars Discord en initiales (hôte bloqué) ; horloge réelle (`clock: null`) : seules les dates rendues par le serveur et les heures relatives sont masquées.

## Journal des passages (phase 13.2.2)

Six passages complets consécutifs sur le serveur de démonstration : 51/51, 50/51, 51/51, 50/51, **51/51, 51/51**. Les deux échecs étaient des délais `page.goto` (événement `load` bloqué sur des images du CDN Discord refusées par le proxy, `iphone-se`), pas des différences visuelles. La navigation attend désormais `domcontentloaded` puis `load` plafonné à 20 s ; aucune comparaison d'image n'a été assouplie. Les deux derniers passages (après correctif) sont à 51/51.

## Deux jeux de données (phase 13.3.1 : pages PROGRESSION)

Les références passent de 51 à 78 images (26 pages × 3 appareils). Les 9 pages PROGRESSION (`progression`, `progression-accomplissements|defis|titres|objectifs|classements|historique|saisons`, `admin-progression`) se comparent sur un jeu de démonstration **enrichi** (6 membres fictifs, objectifs collectifs, défi avancé, saison fictive) ; les 17 autres sur le jeu d'origine. Les deux ne se mélangent jamais dans une base : l'enrichissement ajoute des contributions et des opérations, donc l'empreinte change.

1. **Passage A (jeu d'origine)** : base neuve (`shots-up.sh`), assistant remis à zéro, `fingerprint` = `e3dba226b3a16ab6`, puis `BASE=http://localhost:3000 npx playwright test -c playwright.config.mjs --trace off --retries=0 --grep-invert progression` (51 images).
2. **Passage B (jeu enrichi)** : sur la même base, `DEMO_DATABASE_URL=… npm run progression:demo` (vide les tables de progression puis rejoue l'activité fictive avec le vrai moteur), assistant remis à zéro, `node visual-references.mjs fingerprint --progression` doit égaler `demoDataFingerprintProgression` du manifeste, puis `… --grep progression` (27 images).
3. L'expérience de rattrapage des défis dépend de l'horloge réelle : **ne pas re-semer entre deux passages** ; après un nouveau semis, l'empreinte enrichie peut changer (`record-progression` après relecture). Les éléments dépendant de la date (échéances de défis, « Cette semaine », « Vos chiffres ») sont `data-volatile` donc masqués ; les paliers d'ancienneté (« Fidèle au poste ») évoluent de jour en jour : les références PROGRESSION se régénèrent volontairement (`accept` avec motif) quand le jour change l'état affiché.
4. `accept` n'accepte JAMAIS un mélange de pages PROGRESSION et autres dans un même appel.

## Horloge de test contrôlée (phase 13.4)

Pour que les références ne dépendent plus de la date réelle, lancer le serveur de démonstration avec une horloge fixe :
`ROBRUN_TEST_CLOCK=2026-12-14T12:00:00Z` (même instant que `END` de `scripts/progression-demo-seed.ts`). Le site utilise alors cet instant
pour tout ce qui passe par `deps.now()` (progression, centre de commandement). Elle est **ignorée en production** et ne change ni l'horloge
SQL (`now()`), ni celle du navigateur (les dates relatives affichées côté client restent masquées par `data-volatile`). Si les références
sont régénérées, noter l'instant dans le journal : `REFERENCES-JOURNAL.md`.
