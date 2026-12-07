# Rapport — Phase 6.3 : stabilisation RGPD

## Résumé

La phase 6.3 ferme les limites restantes de la 6.2 : un accès SQL complet au rôle applicatif ne permet plus de forger une validation d'effacement ni une confirmation de réglage ; le bot et le site n'ont plus les mêmes privilèges ; les purges d'audit sont différenciées par catégorie ; l'activation d'une purge exige une simulation reconnue. Aucune donnée réelle n'a été touchée ; **toutes les purges restent désactivées**.

## Ce qui a changé

| Sujet | Solution |
| --- | --- |
| Falsification SQL des validations | Chaque approbation et chaque confirmation de réglage porte une **attestation HMAC-SHA256** calculée par le site avec `PRIVACY_ATTEST_KEY`. La base la vérifie avec la clé stockée dans `PrivacyKey` (aucun droit pour `robrun_app` / `robrun_bot`). Sans clé : échec sûr. |
| Privilèges web / bot / RGPD | `robrun_app` (site : effacement gardé, simulation, validations signées, **pas de purge**), `robrun_bot` facultatif (**purges uniquement**), `robrun_privacy` (NOLOGIN, propriétaire des fonctions). |
| `RolePermission.grantedById` | Pseudonymisé à l'effacement ; `PrivacyRequest.resolutionNote` vidée. |
| Purge d'audit | Liste d'autorisation : catégorie SYNC et SYSTEM (annonces, commandes, profil, réglages, membres, réconciliation, rôles). **Permissions, finances et RGPD ne sont jamais purgés.** |
| Activation des purges | Proposition (admin A) → simulation SQL → confirmation (admin B) avec accusé explicite des nombres (HTTP 409 sinon). Raccourcir le délai de rétractation exige aussi deux administrateurs. |

Migration additive : `20261214090000_phase63_privacy_hardening` (aucune migration commitée modifiée, aucune dérive de schéma).

## Compatibilité Railway / Contabo

- Aucune extension PostgreSQL ; HMAC construit sur `sha256` natif (PostgreSQL ≥ 11). Migration vérifiée sous un propriétaire **non superutilisateur** disposant de `CREATEROLE` (PostgreSQL 16).
- Railway : variables `POSTGRES_BOT_PASSWORD` (facultative) et `PRIVACY_ATTEST_KEY` dans `migrate`, la clé aussi dans `web`, `BOT_DATABASE_URL` dans `bot` ; `railway/migrate.sh` les valide. Contabo/Compose : mêmes variables (`docker-compose.yml` déduit l'URL du bot). Détail : `docs/GUIDE-RAILWAY.md`.
- Non testé sur une vraie instance Railway ni Contabo (pas d'accès) ; validé en local sur PostgreSQL 16.

## Vérifications

- Suite complète : **911 tests** passés (propriétaire **et** rôle restreint `robrun_app`), build, ESLint, Prettier, typecheck, `npm audit --omit=dev` : 0 vulnérabilité, `prisma migrate diff` : aucune dérive.
- Aucune régression : finances, permissions, synchronisation et annonces Discord couvertes par la suite complète (inchangée, sans test supprimé ni affaibli).
- **Parcours réel sur base de démonstration** (`test-support/e2e-privacy.cjs`, base « test », membres fictifs, faux Discord, rôle restreint) : **27/27 contrôles**, 0 erreur console — export isolé, délai de rétractation imposé par la base, deux approbations signées, simulation sans effet, effacement, totaux financiers intacts (contributions 337 778 / 36, trésorerie 3 355 000 / 12), exclusion, reconnexion refusée, proposition de purge, refus du proposant, simulation + accusé obligatoire, confirmation par un second administrateur, aucun défilement horizontal sur téléphone.
- Captures bureau et téléphone : `docs/captures-phase-6-3/`.

## Revue de sécurité indépendante (sous-agent, lecture seule)

Faille confirmée et corrigée : sur un volume Compose neuf, `robrun_bot` héritait par défaut de droits d'écriture sur les tables RGPD (le script d'initialisation précède les migrations). La migration 6.3 révoque désormais ces droits au bot, `migrate.sh` contrôle les privilèges réels du bot (effacement, clé, écritures RGPD, signature), un test couvre le rôle bot, et un refus d'attestation n'est plus présenté comme un doublon. Aucune faille de falsification SQL par `robrun_app` n'a été trouvée (HMAC conforme, clé illisible, `set_key` réservée à l'opérateur).

## Limites restantes

- Sans rôle `robrun_bot`, aucune purge ne s'exécute (comportement voulu, documenté).
- La clé d'attestation est connue du site : un attaquant qui prend le contrôle du processus web (pas seulement du SQL) pourrait signer. Le propriétaire de la base garde tous les droits.
- Le conteneur du bot reçoit encore `DATABASE_URL` (rôle `robrun_app`) en plus de `BOT_DATABASE_URL` : une compromission du bot donnerait les droits du site. À traiter dans une phase dédiée (rendre `DATABASE_URL` facultatif pour le bot).
- La création d'une demande et la proposition de réglage ne sont pas elles-mêmes signées (seules l'approbation et la confirmation le sont) ; l'accusé de simulation garantit un calcul à jour, pas une lecture humaine.
- La clé d'attestation est stockée en clair dans la base (et donc dans ses sauvegardes) ; vérifier la journalisation PostgreSQL en production.
- Ré-identification possible dans un petit clan ; sauvegardes hors périmètre ; le faux Discord ne remplace pas un test réel.
