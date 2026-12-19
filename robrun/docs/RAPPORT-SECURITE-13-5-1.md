# Rapport de sécurité — phase 13.5.1 (EL ZOBIUM IDENTITY COMPLETE)

Revue **indépendante en lecture seule** (agent `security-reviewer`, aucun code exécuté, aucun fichier d'environnement ouvert) du périmètre : cartes de joueur partout, export PNG, migration `20270410090000_phase1351_identity_hardening`, `reconcileEquipped` / `setCosmeticDisabled` / `sanitizeBio`, administration, Discord. Les corrections ci-dessous ont été appliquées par l'auteur ; la revue n'a pas été rejouée après correction (limite).

## Faille confirmée (corrigée)
| Gravité | Constat | Correction |
| --- | --- | --- |
| Faible | La couleur d'accent d'une **annonce de niveau Discord** était calculée avec le membre comme lecteur de lui-même, donc sur son expérience **complète** : un accent conditionné par un niveau financier (ex. « Or ancien », niveau 50) pouvait trahir, par la couleur de l'embed, un niveau supérieur au niveau public annoncé. | `packages/core/src/progression/notify.ts` : le lecteur est volontairement un identifiant différent de la cible (vue publique stricte). Test de non-régression `phase1351-discord-complete` (« annonce de niveau : un accent conditionné par le niveau FINANCIER ne colore jamais l'embed ») : **échoue sans la correction, passe avec**. |

## Risques potentiels (acceptés ou documentés)
- **Recalcul des mesures dans les listes** (`loadBatch`, ≤ 150 membres portant un cosmétique conditionné par une mesure) : mesuré à 4–8 ms pour 45/100/250 membres (`docs/PERFORMANCE-IDENTITE-13-5-1.md`) ; plafond conservé. Passer `readOnly` pour les autres membres est une amélioration possible.
- **Course enregistrement / réconciliation** (`reconcileEquipped` ignore le `count` de l'`updateMany` gardé par `version` ; `saveIdentity` lit `off` avant la transaction) : l'affichage retombe toujours sur le défaut (`effective`, `allowed`), impact cosmétique seulement ; non corrigé, à reprendre si l'on veut un stockage strictement à jour.
- **Bot sous le rôle du site** : les droits colonne ne restreignent que `robrun_bot`. Si un déploiement fait tourner le bot avec `robrun_app`, il conserve `SELECT` sur `bio` et `prefs` (les chemins du bot utilisent des colonnes explicites). Configuration réelle des rôles non vérifiée ici.
- `pick` évalue avec l'expérience complète pour tout membre : l'exposition se limite à lui-même (le cas de l'annonce est corrigé).

## Recommandations restantes
Lecture bornée du corps de l'avatar en flux ; plafond de concurrence global sur le rendu PNG (limite actuelle 12/min/utilisateur) ; rejet des domaines nus dans la devise (texte brut, sans lien cliquable) ; journaliser le nombre de lignes supprimées par la migration ; test « bot sous rôle restreint appelle `cardsFor` ».

## Points vérifiés sans anomalie
Cartes de liste (visibilité « Clan », membres partis/privés absents, avatar seulement avec `members.view`, expérience publique sans `contributions.view`, bio jamais dans les listes) ; handlers enrichis ; export PNG (vue publique forcée, paramètres inconnus refusés, `Cache-Control: private, no-store`, identifiant pris dans la session) ; **SSRF** (hôte exact `cdn.discordapp.com`, https, `redirect:'error'`, 3 s, ≤ 1 Mo, type vérifié) ; migration (droit colonne du bot, FK en cascade, RGPD) ; `sanitizeBio`/`stripInvisible` ; administration (titres financiers et secrets masqués) ; Discord (échappement, aucune mention, miniatures https).

## Non vérifié
Vrai Discord et vrai CDN (faux Discord seulement) ; migration sur une base de production ; rôles PostgreSQL de déploiement ; rendu `sharp`/`ImageResponse` dans l'image Docker (CI).
