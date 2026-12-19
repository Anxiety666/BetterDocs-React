# Rapport — Phase 13.5 : EL ZOBIUM IDENTITY

Branche `claude/robrun-phase1-infra-auth-ex6u8m`. Aucune dépense, aucune génération, aucun appel LLM, aucune action sur le vrai Discord, aucun déploiement, aucun changement de nom.

## 0. Vérifications de la phase précédente

| Point | Résultat |
| --- | --- |
| CI du dernier commit 13.4.2 (`afdccbe`) | verte |
| 26 tests ignorés | expliqués : blocs `runIf` conditionnés par `TEST_APP_DATABASE_URL` / `TEST_BOT_DATABASE_URL` ; ils s'exécutent et passent dans la suite en rôles restreints (0 ignoré) |
| Comparaison des résultats | suite complète 13.4.2 : 2126 passés / 26 ignorés → 13.5 : **2153 passés / 26 ignorés** (172 fichiers) ; rôles restreints 1260 → **1267 passés, 0 ignoré** ; `npm audit` : 0 vulnérabilité |
| Risque `titlesFor` / fuite financière indirecte | analysé : `titlesFor`/`getTitles`/`getOverview` ne servent qu'à la vue du membre lui-même ; le chemin visible par les autres (`getPlayerCard`) applique déjà `titleUnlocked(…, !full)` et exclut les titres financiers ou dérivés de l'expérience complète. Aucune fuite. Le module d'identité applique la même règle (testée) |
| Lighthouse de l'encyclopédie | l'absence de ligne en 13.4.2 venait de la liste d'échantillon de `tools/lighthouse.mjs` (page absente) : corrigé. Production locale : ordinateur 100 / 100 / 96, LCP 258 ms ; téléphone 100 / 100 / 96, LCP 1363 ms |
| Deux passages visuels | passage 1 (pc, iPhone SE, Pixel 7) : deux défauts trouvés (onglets sans style, barre d'actions de l'atelier coupée sous la barre d'onglets du téléphone) ; passage 2 après correction : conforme |
| Résidus de détourage des icônes | **non traité** dans cette phase : aucun changement n'a été fait sur les icônes (originaux intacts, C2PA conservé) |
| Conditions de publication des illustrations | inchangées : illustrations ORIGINALES générées par IA, droits non confirmés par écrit par le fournisseur ; provenance conservée dans `assets/illustrations/premium-13-4-2/provenance.json` ; jamais présentées comme des images ROB RUN |

## 1. Inventaire de l'existant et réutilisation

Rien de nouveau côté progression : les déblocages sont **dérivés à la lecture** de `packages/core/src/progression` (niveau, trophées, titres, saisons, métriques). Réutilisés : `ProgressionProfile` (titre équipé, vitrine, visibilité), `TrophyAward`, courbe de niveaux et emblèmes par palier, `GameIcon` / `premium-art.ts` (46 icônes), scènes d'univers pour les bannières, `nav-prefs` pour les raccourcis, `AuditLog`, la chaîne RGPD, `guardApi`. Nouveau : deux tables (`IdentityProfile`, `IdentityCosmeticOverride`), un module `identity`, une carte de joueur et un atelier.

## 2 à 5. Profil, atelier, collection, déblocage

- Profil `/membres/[id]` : carte de joueur (avatar cadré, bannière, accent, titre, emblème de niveau, devise, ancienneté, spécialités, vitrine) ; les données administratives et financières restent séparées et sous leurs permissions.
- Atelier `/profil/atelier` : aperçu en direct, enregistrer / annuler / « Apparence par défaut », aucun changement enregistré avant validation, avertissement avant de quitter, conflit de version (409) expliqué, ordinateur et téléphone.
- Collection : 9 catégories, 72 éléments, rareté, condition réelle, progression, état verrouillé / débloqué / équipé, date d'obtention, filtres, recherche, tri (rareté, obtention, progression). **Les récompenses secrètes verrouillées ne montrent ni nom, ni condition, ni progression, ni icône.**
- Déblocage : dérivé, donc **rétroactif et automatique pour les anciens membres, sans aucune écriture d'expérience** (testé : le nombre d'événements d'XP est inchangé). Aucun achat, aucune boîte à butin, aucun avantage compétitif. Vérifié côté serveur à chaque enregistrement et re-validé à l'affichage (repli sur le défaut).

## 6. Icônes et bannières

Les 9 icônes d'identité sont au manifeste et référencées par `premium-art.ts` (test existant étendu). Les 8 bannières réutilisent les scènes existantes. Aucune génération.

## 7. Carte de joueur réutilisable

`PlayerCard` (variantes ligne / compacte / pleine) utilisée dans la fiche de membre ; annuaire : avatar cadré + niveau + titre via `miniCardsFor` (lecture groupée, fiches visibles seulement). **Non fait** : carte dans le classement, les escouades et les opérations ; export PNG.

## 8. Discord

La couleur d'accent choisie colore l'embed `/niveau` (lecture seule, revalidée) ; le titre équipé et l'emblème y figuraient déjà. Le bot ne prétend jamais modifier l'avatar, le cadre ni la bannière du vrai compte. Galerie locale régénérée avec les vrais constructeurs (`docs/captures-zobbot`). **Non fait** : accent/emblème dans `/succes`, `/titres`, `/defis`, `/objectifs`, classements, opérations, escouades.

## 9. Préférences

Raccourcis favoris (jusqu'à 12), univers favoris (4), densité compacte / détaillée, réduction des animations : conservés côté serveur entre appareils, sans effet sur les permissions. Les raccourcis locaux existants sont migrés vers le serveur la première fois.

## 10. Administration `/admin/identite`

Catalogue, conditions, usage anonymisé (décomptes seulement), incohérences, retrait / rétablissement avec confirmation en deux temps, audité (`identity.cosmetic_disabled|enabled`, identifiant de cosmétique et acteur seulement). Les éléments par défaut ne sont pas retirables. **Aucune permission nouvelle** (catalogue = 45) : lecture `settings.view`, écriture `settings.manage` en direct.

## 11. Sécurité

Revue indépendante par l'agent `security-reviewer` (lecture seule). Findings et traitement :

| Finding | Gravité | Traitement |
| --- | --- | --- |
| Un titre retiré par l'administration pouvait encore être équipé par l'ancienne route `/api/progression/title` | faible | **corrigé** (`isCosmeticDisabled` appelé dans le handler) |
| `IdentityProfile` absent de l'export et de l'inspection RGPD | faible | **corrigé** (export + décompte d'inspection) |
| `decodeURIComponent` non protégé sur la route admin | recommandation | **corrigé** (404 au lieu de 500) |
| Caractères invisibles dans la devise | recommandation | **corrigé** partiellement (U+061C, U+2060-2064) ; sélecteurs de variation non filtrés (règle ESLint de caractères combinés) |
| Alphabet des raccourcis client ≠ serveur (majuscules) | risque fonctionnel | **corrigé** |
| Conditions de type métrique / rareté non recalculées dans les listes | risque potentiel | **accepté et documenté** : validées à l'enregistrement, re-validées à l'ouverture de la collection ; limite connue |
| Vue admin : titres/trophées financiers visibles sans `contributions.view` | risque potentiel | **non corrigé** : à décider (filtrer comme PROGRESSION ou documenter la dérogation) |
| Le bot peut lire toute la table `IdentityProfile` | recommandation | non corrigé (SELECT par colonne possible plus tard) |
| Pas de clé étrangère `IdentityProfile.userId` → `User` | recommandation | non corrigé |
| Devise visible dès que la fiche passe en « Clan » | à confirmer | comportement voulu, signalé dans l'atelier |

Points vérifiés sans anomalie : équipement validé côté serveur, aucun IDOR (identifiant toujours issu de la session), `guardApi` partout (216 → 223 handlers, 0 sans garde), CSRF / origine / limitation de débit, schémas stricts, aucun HTML injecté, droits PostgreSQL explicites (app : SELECT/INSERT/UPDATE ; bot : SELECT).

## 12. UX

Interface proche d'un jeu (cadres, bannières, raretés), mobile d'abord pour la barre d'actions, `prefers-reduced-motion` et préférence « réduire les animations » respectées, cibles tactiles conformes, onglets accessibles au clavier (flèches). Les compétences `frontend-design`, `ui-ux-pro-max` et `unslop` ont servi de cadre de revue (direction EL ZOBIUM inchangée).

## 13. Validation

| Contrôle | Résultat |
| --- | --- |
| Tests de la phase | 19 (cœur) + 7 (API web) |
| Suite complète | 172 fichiers, 2153 passés, 26 ignorés |
| Rôles PostgreSQL restreints | 100 fichiers, 1267 passés, 0 ignoré ; `npm audit` 0 vulnérabilité |
| Prettier, ESLint, tsc (core, web, bot), `check-guards`, build | verts |
| axe (6 pages × 2 appareils) | 0 violation |
| Lighthouse production locale | 100 / 100 en performance et accessibilité sur 5 pages × 2 appareils (mesure de cette machine, pas de Railway) |
| Charge 45 / 100 / 250 membres | collection ≈ 10 ms, annuaire 25 cartes ≈ 6 ms, 250 cartes ≈ 12 ms (`docs/PERFORMANCE-IDENTITE-13-5.md`) |
| Membres fictifs | `npm run progression:demo` (6 profils : recrue, régulier, vétéran, haut niveau, spécialiste Académie, vitrine complète) équipe désormais des identités |
| CI GitHub | un échec ESLint sur `e90c0b2` (page de l'atelier) a été corrigé au commit suivant ; la CI du dernier commit est à relire (voir le message final) |

## Limites honnêtes

- Pas de vrai Discord : les aperçus viennent du faux Discord et des constructeurs réels.
- Pas d'export PNG de la carte, pas de carte dans classement / escouades / opérations, enrichissement Discord limité à `/niveau`.
- « Membre légendaire » et « spécialiste des opérations » sont couverts par les profils de démonstration existants (haut niveau, spécialiste Académie), pas par des profils dédiés.
- Les captures « avant » sont celles de la phase 13.4.2 ; l'atelier et l'admin n'existaient pas avant.
