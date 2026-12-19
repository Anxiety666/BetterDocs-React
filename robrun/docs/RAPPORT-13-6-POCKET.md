# Rapport — phase 13.6 EL ZOBIUM POCKET

Aucun cahier des charges écrit de la phase 13.6 n'existe dans le dépôt : la liste de priorités du message de lancement a servi de cahier des charges.

## 1. Les cinq risques de sécurité restants
| Risque | Décision |
| --- | --- |
| Avatar volumineux / rendu PNG coûteux | **Corrigé** : lecture en flux plafonnée à 1 Mo ; 3 rendus simultanés maximum (503 + `Retry-After`). |
| Course entre `reconcileEquipped` et une sauvegarde | **Corrigé** : reprise (≤ 3) quand la mise à jour gardée par la version ne touche aucune ligne. |
| Équipement d'un élément dérivé du niveau complet (inférence : équiper « Or ancien » laisse déduire que l'expérience complète dépasse la publique) | **Corrigé puis rétabli, risque ACCEPTÉ (faible)** : une première correction (évaluation sur l'expérience publique) contredisait le comportement validé en 13.5 que verrouillent 6 tests du cœur ; elle a été annulée plutôt que d'affaiblir ces tests. Fuite limitée à un seuil bas de l'expérience complète, déjà accepté pour la propre collection du membre. Décision à reprendre si le propriétaire veut un cloisonnement strict (changement de règle + tests à réécrire). |
| Rôle bot PostgreSQL non configuré (purges) | **Accepté, documenté** : sans `BOT_DATABASE_URL` aucune purge ne s'exécute (échec sûr). |
| Plafond de recalcul (150) et texte de devise nu | **Acceptés** : borne volontaire ; texte brut sans lien ni mention. |
Tests : `phase136-risks` (reprise de `reconcileEquipped`). Leçon : les tests `packages/core/test/phase135*` n'avaient pas été relancés après la première correction ; la suite complète l'a détecté.

## 2. PWA installable
Manifeste dynamique, icônes (192, 512, maskable, Apple touch), service worker privé, page hors ligne générique, bouton « Installer » (Android) et consigne iOS. Confidentialité : cache limité aux fichiers statiques publics, purge à la déconnexion (`Clear-Site-Data` + purge client). Tests : `phase136-pwa` (6).

## 3. Mode En partie
Page `/en-partie` : heure du clan, comptes à rebours, minuteurs, aide-mémoire local, écran maintenu allumé, accès rapides issus des préférences personnelles, question rapide, installation. Cibles tactiles ≥ 48 px ; densité et réduction des animations respectées.

## 4. Recherche universelle
`GET /api/search` : encyclopédie, opérations et membres, chacun selon son droit recalculé ; branchée sur Ctrl/⌘ K et le bouton de recherche du téléphone. Tests : `phase136-search` (4).

## 5. Téléphone
Captures iPhone SE / Pixel 7 de En partie et COMMAND CENTER relues (aucun débordement). La capture de STRATEGY avec le profil de démonstration « membre » renvoie 403 (ce profil n'a pas `wiki.view`) : le rendu de STRATEGY et de l'encyclopédie sur téléphone avait été validé en 13.4.2/13.5.1 et n'a pas été modifié.

## 6. Notifications
Étude seule : `docs/ETUDE-NOTIFICATIONS-MOBILES-13-6.md` (MP Discord existants recommandés ; Web Push possible plus tard avec accord).

## 7. Limites
Aucune validation sur un vrai téléphone ni vrai Discord ; installation PWA non testée sur appareil réel (production en HTTPS requise) ; Lighthouse local seulement.

## 8. Revue de sécurité indépendante (sous-agent `security-reviewer`, lecture seule)
Résultat : 0 faille confirmée, 4 risques potentiels, 6 recommandations.
- **Appliqué** : purge locale élargie à `robrun.nav.v1.*` ; le service worker n'enregistre jamais une réponse redirigée ; `limitInputPixels` (4 Mpx) sur le décodage de l'avatar ; la recherche retire `events.update` comme le tableau de bord.
- **Accepté** : les notes de En partie restent dans `localStorage` si la session expire sans déconnexion volontaire (l'écran le dit : « effacé à la déconnexion », notes locales à l'appareil) ; `reconcileEquipped` n'a pas de garde de version sur titre/vitrine (effet cosmétique, fenêtre très courte, l'affichage retombe déjà sur le défaut) ; plafond de rendus PNG par processus (3 par instance) ; incrémenter `VERSION` de `sw.js` lors d'un changement d'illustration.
- Non vérifié : comportement réel sur Safari/iOS et Android, vrai Discord, Railway.
