# Phase 13.6.1 — rapport de livraison

Commit de départ des vérifications : `f660c68` ; correctifs ultérieurs : `c4b0a50` (durcissement `bannerKey`, test de rappel d'objectif insensible au nonce). Aucune dépense, aucune génération, aucun déploiement, aucune phase 13.7.

## Tests
- Suite complète (`npx vitest run --maxWorkers=4`, base `robrun_test`) : **2221 réussis, 28 ignorés, 3 échecs** — trois délais de 10 s dans `phase4-commands-write` (charge) ; le fichier relancé seul : **43/43**. Le défaut de 25 workers sur 4 CPU provoque ces délais (cause des interruptions précédentes).
- Rôles PostgreSQL restreints (`apps/web`, rôles `robrun_app` + `robrun_bot`, comme la CI) : 1260/1261 ; l'échec (`phase9-automation`, rappel d'objectif) venait d'un nonce hexadécimal contenant « 100 » (aucun montant) ; le test inspecte désormais le contenu visible ; relancé : 32/32.
- `npm run build` : réussi. Prettier, ESLint, `tsc` (web, core, bot) : propres.

## Accessibilité et performance
- axe-core (16 pages × 3 appareils = 48 combinaisons, aucune règle désactivée) : **0 violation**.
- Contrôles manuels (`tools/a11y-manual.mjs`) : 9/10 ; le dixième signale le portail de développement de Next (`nextjs-portal`), qui n'existe pas en production et que l'audit axe exclut déjà.
- Lighthouse production locale (hors Railway), 2 passes, médiane : connexion 100/99 (ordinateur/téléphone), accueil, atelier, collection, escouades : performance 100, accessibilité 100, bonnes pratiques 96. Limite documentée : le cache du navigateur est conservé entre passes (poids JS des pages connectées sous-estimé).

## Régression visuelle
- Base de démonstration conforme à la procédure (empreinte `e3dba226b3a16ab6`, horloge fixée). Avant relecture : 21 écarts sur 51, tous des changements voulus (entrée « En partie » du menu, scènes d'en-tête, visuels de profil, mention de provenance des illustrations, badges ACADEMY) ; références régénérées pour 12 pages avec motif journalisé (`tools/visual/REFERENCES-JOURNAL.md`).
- Deux passes consécutives après acceptation : passe 1 = 50/51 (un délai de navigation de 90 s du serveur de développement sur `banque`, Pixel 7, sans différence d'image), passe 2 = **51/51**.
- Pages PROGRESSION et COMMAND CENTER : non rejouées dans la suite de références (jeux de données enrichis propres) ; captures réelles relues à la place.

## Captures et graphique
- 114 captures d'intégration réelle (six profils d'identité, COMMAND CENTER complet, PC / iPhone SE / Pixel 7) ; vérification des bannières d'escouade avec un nom d'un seul caractère et un nom de 62 caractères : lisibles, retour à la ligne propre ; bannières distinctes.
- Audit des icônes : 126 retenues, 126 utilisées, 0 inutilisée. Scènes < 125 Ko. Bibliothèque graphique régénérée (`docs/bibliotheque-graphique-13-6-1/`).

## Revue de sécurité indépendante (lecture seule)
Aucune faille confirmée. Trois risques potentiels : identifiant technique d'une récompense secrète verrouillée présent dans le DTO ; équiper un élément dérivé du niveau complet sans `contributions.view` (déjà accepté en 13.6, faible) ; appelants des vignettes Discord non tous relus. Recommandations : `bannerKey` borné par regex (**appliqué**), contrainte CHECK en base (non faite : migration immuable, à envisager plus tard), test de droits du rôle bot sur `Squad`, filtrage des cosmétiques retirés dans la recherche (public, sans fuite).

## Limites
Aucun vrai Discord (faux Discord seulement) ; émulation Chromium des téléphones ; mesures locales, pas Railway ; ressources réelles ROB RUN (495 objets) : chantier distinct, aucune image du jeu déployée.
