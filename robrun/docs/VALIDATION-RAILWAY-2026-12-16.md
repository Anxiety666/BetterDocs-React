# Validation Railway du 16 décembre 2026 (lecture seule)

Cible : `https://web-production-78f14b4f.up.railway.app`. Uniquement des requêtes GET anonymes ; aucune donnée réelle lue ni modifiée, aucune session ouverte.

| Contrôle | Résultat |
| --- | --- |
| Version déployée = dernier commit validé `fc76edd` | **Oui (preuve indirecte)** : le bouton de connexion servi porte la classe de la correction du commit `fc76edd` (`min-w-0`, plus `whitespace-nowrap`) ; la feuille de style contient les classes des nouveautés 12.9.4 (`ac-jalons`, `live-new`, `da-bench`, `wiki-trail`, `ia-legend`, `--focus`) ; le site n'expose volontairement aucun numéro de commit (`/api/health` ne renvoie que `{"status":"ok"}`). Le numéro exact se lit dans Railway → Deployments. |
| `scripts/railway-smoke.ts` | **17/17** : santé, pages privées → 307 vers la connexion, API privées → 401, pages légales publiques, CSP sans `unsafe-inline` pour les scripts, `nosniff`, pas de `X-Powered-By` |
| Illustrations | Les 9 images testées (7 scènes + 2 versions téléphone) sont servies en 200 `image/webp` et **identiques octet pour octet** à celles du dépôt |
| Santé des services | Site : 200 en ≈ 0,25 s (3 mesures) ; en-têtes de sécurité complets (HSTS, CSP à nonce, frame DENY, COOP/CORP). Bot et base : non joignables de l'extérieur, leur état se lit dans le site connecté (Administration → Bot) |
| Lighthouse mobile `/connexion` (Railway, une mesure) | Performance 100, Accessibilité 100, Bonnes pratiques 96, SEO 54 (site privé : pas d'indexation voulue) ; FCP 0,9 s, LCP 1,7 s, CLS 0, TBT 60 ms |
| Erreurs de déploiement | Aucune constatée ; `/api/inexistant` → 404 propre |

Points d'amélioration (non bloquants) : `/scenes/*.webp` servis avec `Cache-Control: public, max-age=0` (un cache long accélérerait les visites suivantes) ; pas de favicon dédié (404) ; pages privées avec données non mesurées (session requise : non faite pour ne rien toucher).
