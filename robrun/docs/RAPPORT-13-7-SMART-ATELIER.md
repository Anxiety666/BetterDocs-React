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
