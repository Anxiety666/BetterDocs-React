# Rapport — phase 13.5.1 : EL ZOBIUM IDENTITY COMPLETE

Reprise depuis `cc6c97c` (phase 13.5, CI verte). Aucune dépense, aucune génération, aucun appel LLM réel, aucune action sur le vrai Discord, aucun déploiement, aucun renommage. Phase 13.6 non commencée.

## 1. Sécurité et confidentialité
Migration additive `20270410090000_phase1351_identity_hardening` : droits colonne du bot (jamais `bio`/`prefs`), FK en cascade, `reconcileEquipped`, `sanitizeBio`/`stripInvisible`, vue d'administration masquant titres financiers et secrets pour `settings.view` sans `contributions.view` (validé explicitement). Revue indépendante (`security-reviewer`) : 1 faille confirmée et corrigée (accent d'annonce de niveau trahissant le niveau financier ; test de non-régression), 5 risques potentiels, 6 recommandations : `docs/RAPPORT-SECURITE-13-5-1.md`. Revue non rejouée après correction.

## 2. Cartes de joueur sur tout le site
`cardsFor`/`cardsOf` : annuaire, classements, fiches, listes ; vue publique sans droit financier ; aucun membre privé ou parti.

## 3. Carte PNG exportable
`/api/identity/card` : rendu local gratuit, vue publique forcée, `no-store`, avatar via liste blanche SSRF (repli sur l'initiale si le CDN est inaccessible, ce qui est le cas dans le bac à sable). Chevauchements corrigés (mise en page absolue), vérifiés sur six cartes.

## 4. Collection et personnalisation
Audit de chaque cosmétique (`docs/AUDIT-COSMETIQUES-13-5-1.md`). Désactiver un cosmétique retire l'équipement des détenteurs.

## 5. Discord
Accent, emblème, titre, miniatures d'annonces, boutons vers collection/atelier ; galerie locale de 13 planches × 2 formats (`docs/captures-zobbot/`, dont « identité »). Faux Discord uniquement.

## 6. Finition graphique gratuite
46 icônes retraitées localement : 9 retouchées (franges roses supprimées : academie-cible, cc-wipe, clan-objectif, medaille-legendaire, niveau-5, profil-cadre-legendaire, recompense-cle, titre-legendaire, trophee-couronne), 37 laissées telles quelles. Originaux intacts ; avant/après : `docs/ICONES-AVANT-APRES-13-5-1.png`.

## 7. Ergonomie
Skills `frontend-design`, `ui-ux-pro-max`, `unslop` invoqués. Indicateur de modifications non enregistrées (barre compacte à l'état propre), univers favoris appliqués à l'accueil, densité compacte effective, essais iPhone SE et Pixel 7.

## 8. Démonstration — six profils fictifs
Nouvelle recrue « Hybride », Joueur occasionnel « Faucon », Joueur actif « Vipère », Vétéran « Milan », Spécialiste des opérations « Corbeau », Membre légendaire « Ombre » ; Ombre vu avec et sans droit financier. « Avant » = captures authentiques de la phase 13.5 (cc6c97c) ; « après » = captures 13.5.1 (`tools/reports/identity/passe2`). Aucune capture reconstituée présentée comme historique.

## 9. Validation
- Vitest complet : 177 fichiers, 2187 tests réussis (28 ignorés) ; après correctif : `phase1351-discord-complete` 4/4.
- Rôles PostgreSQL restreints : 103 fichiers, 1277 tests ; `npm audit` : 0 vulnérabilité.
- ESLint `apps packages scripts` : 0 erreur ; TypeScript core/web/bot : propre ; Prettier : propre ; `npm run build` : OK.
- axe (51 lignes, 3 formats) : 0 violation.
- Lighthouse production locale : atelier, collection et administration (session autorisée) : performance 100 / accessibilité 100 / bonnes pratiques 96 ; LCP 0,2–0,3 s bureau, 0,8–1,0 s mobile ; CLS 0.
- Performance 45/100/250 membres : collection 9/8/7 ms, annuaire 4 ms, administration 2–3 ms.
- Deux passages visuels (82 captures sans échec). CI GitHub : voir le fil de livraison.

## Limites restantes
Plafond de recalcul de 150 membres ; secrets verrouillés exclus des totaux ; la carte exportée montre la dernière apparence ENREGISTRÉE, en Noto Sans ; avatar dépendant de `cdn.discordapp.com` ; Lighthouse mesuré en local et non sur Railway ; axe ne couvre que ~30–40 % des critères ; rendu Docker/`sharp` validé par la CI seulement ; vrai Discord non testé ; 37 icônes non retouchées par choix ; courses réconciliation/enregistrement purement cosmétiques ; revue de sécurité non rejouée après correctif.
