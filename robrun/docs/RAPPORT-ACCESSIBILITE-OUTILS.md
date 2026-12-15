# Premier rapport d'accessibilité — EL ZOBIUM (WCAG 2.2 AA)

Sources : axe-core 4.14.1 (`@axe-core/playwright`, étiquettes `wcag2a`, `wcag2aa`, `wcag21a`, `wcag21aa`, `wcag22aa`, **aucune règle désactivée**) ;
revue par le skill `design:accessibility-review` (gabarit WCAG, sans modification du code) ; sources relues : `members-view.tsx`, `globals.css`, `assistant-admin.tsx`.
Données : faux Discord de démonstration, serveur de développement. Rapports bruts : `tools/reports/a11y-axe*.json`.

## Portée réellement auditée

- 30 pages × 3 appareils (ordinateur 1440×900, iPhone SE, Pixel 7), émulation Chromium (pas de WebKit réel).
- Le passage Pixel 7 a été interrompu une fois (délai de connexion) puis relancé en deux parties ; les journaux (`a11y-axe.log`, `a11y-part2.log`) complètent le JSON pour les premières pages Pixel 7.
- **Correction de périmètre** : la page `/banque` était d'abord auditée avec le compte Capitaine, qui est redirigé vers « accès refusé » ; elle l'est désormais avec le compte administrateur (résultat ci‑dessous).

## Résultat : violations confirmées (4 familles, aucune critique « bloquante »)

| # | Page(s) | Règle axe | Critère WCAG | Gravité | Constat | Correctif minimal (non appliqué) |
|---|---|---|---|---|---|---|
| 1 | `/membres` (25 nœuds, tous appareils) | `label-content-name-mismatch` | 2.5.3 Label in Name (A) | Majeure | `aria-label="Ouvrir la fiche de Aigle"` ne contient pas le texte visible (nom + `@pseudo`) ; une commande vocale « cliquer Aigle » peut échouer. | Supprimer l'`aria-label` (le contenu du bouton suffit) ou le faire commencer par le texte visible (`Aigle — ouvrir la fiche`). |
| 2 | `/membres/[id]`, `/finances`, `/banque` (1 nœud chacun) | `definition-list` | 1.3.1 Info and Relationships (A) | Majeure | `<dl>` dont les enfants sont `div > p` ou `[role=img]` au lieu de `dt`/`dd`. | Remplacer `p` par `dt`/`dd` dans les groupes `div`, ou transformer le `dl` en `ul`/`div` si ce n'est pas une paire terme/définition (le `[role=img]` doit sortir du `dl`). |
| 3 | `/strategie` (1 nœud, ordinateur) | `color-contrast` | 1.4.3 Contrast (AA) | Mineure | `.da-slot-n` : #d57038 sur #3f2923 = **3,99:1** (attendu 4,5:1), texte 13 px. L'élément est `aria-hidden` (numéro décoratif) : lecteur d'écran non concerné, mais lecture à l'écran réduite. | `.da-slot-n { opacity: 1 }` et éclaircir légèrement `--u` pour ce texte (≥ 4,5:1), sans changer la direction artistique. |
| 4 | `/admin/encyclopedie` (1 nœud, iPhone SE) | `scrollable-region-focusable` | 2.1.1 Keyboard (A) | Majeure | Tableau `overflow-x-auto` (assistant-admin, « Couverture ») sans contenu focalisable : un utilisateur clavier ne peut pas le faire défiler. | Ajouter `tabIndex={0}`, `role="region"` et `aria-label="Couverture de l'encyclopédie"` sur le conteneur défilant. |

Aucune violation sur les autres pages (connexion, accueil, annonces, opérations, encyclopédie, fiches, ACADEMY, LIVE, INTELLIGENCE, classement, administration…).
Pourquoi ne pas corriger tout de suite : la demande du jour est un renforcement de l'outillage sans retouche du site ; chaque correctif touche une interface (tests de captures, `getByRole` des tests existants) et sera fait dans un lot dédié après validation. **Rien n'a été masqué ni désactivé pour obtenir un résultat vert.**

## « À vérifier » (axe ne peut pas conclure : revue manuelle obligatoire)

- `color-contrast` (≈ 1 par page, 116 nœuds sur l'accueil) : fond non déterminable à cause d'images, dégradés ou pseudo-éléments (`.truncate`, `.text-signal` sur la connexion immersive, accueil `da-board`). Mesurer à la pipette ou avec un contraste calculé sur captures.
- `aria-prohibited-attr` (2 nœuds) : à identifier.
- Pages d'administration : `/admin` (8 éléments « à vérifier »).

## Ce que l'automatique ne couvre pas (≈ 30 à 40 % des critères)

| À contrôler à la main | Comment |
|---|---|
| Lecteur d'écran (NVDA/VoiceOver) : annonces des boutons, ordre de lecture, `aria-live` des toasts | Parcours accueil → encyclopédie → fiche → STRATEGY → banque |
| Navigation clavier réelle : ordre de tabulation, piège de focus, Échap | Recherche rapide Ctrl+K (boîte de dialogue), feuille « Menu » mobile, onglets STRATEGY |
| Visibilité du focus (2.4.7) et taille des cibles (2.5.8, 24 px minimum ; le site vise 44 px) | Tab sur chaque page, capture du focus |
| Zoom 200 % / reflow 320 px (1.4.10), texte espacé (1.4.12) | Navigateur, 400 % de zoom |
| Compréhension (langage clair, erreurs de formulaire 3.3.x) | Relecture UX |

## Garde-fous

- `node a11y-axe.mjs` n'écrit que dans `tools/reports/` ; l'exclusion unique est le portail de développement Next (`nextjs-portal`), absent de la production.
- Résultat « 0 violation » = « aucune violation détectable automatiquement », jamais « conforme WCAG ».
