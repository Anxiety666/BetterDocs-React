# Phase 13.7.4 — bilan de livraison (27/12/2026)

## Résultats mesurés

| Contrôle | Résultat |
| --- | --- |
| Suite web (`vitest run apps/web`, base PostgreSQL réelle) | 112 fichiers réussis, 4 ignorés ; 1 388 tests réussis, 26 ignorés, 0 échec |
| Suite core | 83 fichiers, 958 tests réussis, 3 ignorés |
| Suite bot | 7 fichiers, 36 tests réussis |
| ESLint, TypeScript, Prettier | 0 erreur |
| Build de production (`npm run build`) | réussi |
| axe-core (WCAG 2.0 à 2.2 A/AA, PC, iPhone SE, Pixel 7) sur `/admin/discord` et `/admin/moderation` | 0 violation |
| Lighthouse (serveur de DÉVELOPPEMENT, indicatif) sur les mêmes pages | accessibilité 100, bonnes pratiques 96, performance 69-75 (JS non minifié) |
| CI GitHub sur `fd1488f` | `verifier` et `docker` : succès |
| Dépense graphique | 0,496 Quest sur 0,55 autorisés ; solde payant inchangé (0,18625) |

## Limites restantes (à connaître)
- **Jamais testé avec un vrai serveur Discord** : tout repose sur le faux Discord et sur les tests.
- **Lighthouse en production locale impossible pour ces pages** : elles exigent une permission sensible (vérification en direct auprès de Discord) ; la mesure « production » du dépôt ne couvre que les pages de membre. Les chiffres ci-dessus sont ceux du serveur de développement, donc sévères pour la performance.
- **Matrice des permissions** : non régénérée pour ce commit ; elle est relancée une seule fois à la fin de la phase 13.7.5 (les nouvelles permissions la modifient).
- Détourage : 2 objets conservent l'ancienne illustration ; quelques objets ajourés (clôtures, grillages) restent perfectibles.
- Revue de sécurité : limites documentées dans `docs/RAPPORT-SECURITE-13-7-4.md`.
- Illustrations originales générées par IA, droits non confirmés par écrit : site privé uniquement, jamais présentées comme des images du jeu.
