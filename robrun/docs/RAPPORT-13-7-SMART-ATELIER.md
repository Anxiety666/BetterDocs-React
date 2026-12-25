# Phase 13.7 — Atelier SMART et atelier Discord (rapport fonctionnel)

## Ce qui a été livré
- **Page `/admin/automatisation/studio`** (permission `automation.view`, aucune permission nouvelle) : tableau de supervision des 26 automatisations (active, à surveiller, arrêtée automatiquement, désactivée, archivée ; prochaine et dernière exécution ; échecs d'affilée) et éditeur à sept onglets : **QUAND** (nom, priorité, plafond d'envois, heures silencieuses), **SI** (conditions ET/OU : jour, plage horaire, jour du mois, nombre minimal d'éléments), **ALORS**, **APERÇU** (simulation sans écriture, contrôles, prochaines exécutions telles que le moteur les traiterait), **Atelier du message**, **Historique** (causes d'échec expliquées avec conseil), **Transfert** (export/import sans secret, duplication de présentation, archivage/restauration).
- **Atelier Discord** : titre, description, couleur, bannière (15 bannières du catalogue), vignette (icône du manifeste), jusqu'à 5 champs, phrase de clôture, jusqu'à 2 boutons « lien vers le site » (liste fermée de 9 pages), variables validées (`{site} {automatisation} {date} {heure} {nombre}`), modèles réutilisables (≤ 100), aperçu immédiat ordinateur/téléphone construit par les VRAIS constructeurs (valeurs fictives, aucune mention, rien d'envoyé).
- **Moteur** : `smart.ts`, `smart-ops.ts`, `workshop.ts` ; le runner applique l'atelier avant le repère anti-doublon (le pied de page n'est jamais modifié) et jamais en mode anonymisé. Arrêt automatique après 5 échecs consécutifs ; alerte de notification dédoublonnée créée côté site pour l'administrateur qui consulte la supervision.
- Migrations additives : `20270504090000_phase137_smart_automation`, `20270504100000_phase137_workshop_templates`.

## Sécurité
- Lecture : `admin.access` + `automation.view`. Écriture : `automation.manage` ; atelier, modèles et textes : en plus `automation.advanced`. CSRF + origine + limitation de débit sur toutes les écritures.
- Importer n'active jamais, ne choisit aucun salon ni rôle ; une configuration qui ne pourrait jamais s'exécuter est refusée avant écriture. Dupliquer ne copie ni programmation, ni salon, ni rôles, ni état.
- Atelier strict : clés inconnues refusées, boutons vers des chemins du site seulement, vignette seulement parmi les icônes du manifeste, bannière parmi la liste fermée, limites Discord vérifiées (6000 caractères, 25 champs).
- Le bot n'a aucun droit sur les modèles ; ses droits sur `AutomationSmart` se limitent aux compteurs.

## Tests
`phase137-smart-automation` (14), `phase137-smart-studio-api` (12) : accès 401/403, CSRF, validation, atelier, modèles, import/export, aperçu sans envoi, envoi réel avec atelier. Captures : `docs/captures-13-7-smart/` (PC, iPhone SE, Pixel 7 ; 0 débordement horizontal).

## Limites
Aucune validation avec un vrai Discord. Le pied de page des messages reste le repère anti-doublon : un pied personnalisé n'est pas proposé (remplacé par la phrase de clôture).

## Revue de sécurité indépendante (25/12/2026) — corrections

Trois failles confirmées, corrigées : (1) `docker/postgres-init/01-app-role.sh` réaffirme désormais les droits de `AutomationSmart` (bot : SELECT + écriture des seuls compteurs, par colonne) et de `AutomationWorkshopTemplate` (aucun droit pour le bot), car `railway/migrate.sh` rejoue ce script après les migrations et les avait élargis ; (2) `updatedBy` (identifiant Discord du dernier modificateur) n'est plus renvoyé par `GET /api/admin/automation/{clé}/smart` ; (3) `duplicate` exige `automation.advanced` aussi quand la cible porte des réglages avancés qui seraient effacés. Restent des recommandations non traitées : import/duplication en deux transactions, `delivery` absent d'un import = `full`, `maxRuns` compté sur la fenêtre de rétention, `quietEndsAt` par pas d'une minute, caractères invisibles dans les valeurs d'atelier, vue SMART qui écrit des notifications, `resume` qui désactive toujours la programmation.

## Recette générale (25/12/2026) — recommandations de sécurité restantes

Corrigées dans cette phase (avec test `phase137-smart-automation`) :

| Recommandation | Décision | Preuve |
| --- | --- | --- |
| **Atomicité de l'import et de la duplication** : réglage et réglages SMART étaient écrits en deux transactions ; un échec tardif laissait un état à moitié importé. | **Corrigé.** `importConfiguration` et `duplicatePresentation` lisent (verrou advisory par automatisation, configuration courante, contrôle `automation.advanced`) puis écrivent (`saveAutomationConfig` + `saveSmart`) dans **une seule transaction** (`inTransaction` : réutilise la transaction appelante, sinon en ouvre une). Un refus renvoie `TransferAbort` : retour arrière complet. Dupliquer une automatisation sur elle-même est refusé. | Test « import et duplication sont atomiques » : import valide en titre mais avec priorité invalide → `ok:false`, titre inchangé, **aucune ligne d'audit** ajoutée. |
| **Diffusion par défaut à l'import** : un fichier sans champ `delivery` était lu « complet ». | **Corrigé** : absent ou invalide = **anonymisé** (échec sûr). L'envoi complet reste une décision explicite d'un administrateur principal. | Test « revue de sécurité : … import sans mode de diffusion = anonymisé ». |
| **Caractères invisibles / de direction** (RLO, ZWSP, BOM…) dans les textes de modèle. | **Corrigé** : `neutralize` les retire **avant** d'insérer l'espace de largeur nulle qui neutralise `@`, de sorte qu'un `@` + caractère invisible + `everyone` ne reforme pas une mention. | Même test. |

Évaluées, **non corrigées** (risque faible, compensé ; à reprendre en phase dédiée si vous le décidez) :

| Point | Pourquoi ce n'est pas bloquant |
| --- | --- |
| `maxRuns` compté sur la fenêtre de rétention des exécutions | Plafond atteint plus tard que prévu au pire ; ne contourne ni l'arrêt automatique ni l'anti-spam (10 messages/salon/heure). |
| `upcomingRuns` avance minute par minute (`quietEndsAt`) | Borné (horizon fixe) ; coût négligeable pour 26 automatisations. |
| `superviseAutomations` sans `take` | La lecture des dernières exécutions utilise `DISTINCT ON` natif (au plus une ligne par automatisation, 26 lignes) ; la boucle est sur le catalogue fixe. |
| La lecture de la vue SMART écrit des notifications | Idempotent (clé unique), réservé à `automation.view` ; à sortir d'un GET lors d'une phase dédiée. |
| `resume` désactive toujours la programmation | Sûr par construction (jamais d'activation implicite) ; peut surprendre, documenté dans l'interface. |
| Liens bruts dans les valeurs d'atelier | Réservé à `automation.advanced` (sensible, jamais accordée d'office) ; aucun HTML ni mention n'est produit. |
| L'exécution manuelle ignore archivage, arrêt automatique, `maxRuns`, heures silencieuses | Choix produit : « Exécuter maintenant » est une action humaine confirmée ; mêmes contrôles de salon, de droits du bot et d'anti-spam qu'un envoi planifié. |
| L'atelier n'est pas dans l'empreinte de la dérogation d'envoi complet | L'atelier n'agit jamais en mode anonymisé ; en mode complet, un changement d'atelier ne re-demande pas l'accord. À intégrer à l'empreinte lors d'une prochaine migration. |

Rejouable : `npx vitest run apps/web/test/phase137-smart-automation.test.ts`.
