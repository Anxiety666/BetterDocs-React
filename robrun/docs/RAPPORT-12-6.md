# Rapport phase 12.6 — Automatisations clés en main et identité d'El Zobbot

## 1. Ce qui a été livré

| Demande | Livré |
| --- | --- |
| Préconfiguration de chaque automatisation | `packages/core/src/automation/presets.ts` : pour **chacune des 26 automatisations** du catalogue — titre, introduction, couleur par importance, emoji, fréquence recommandée, horaire, seuils, conseil de mention, bouton de lien. Seules les variables du moteur sont utilisées (`{site}`, `{automatisation}`, `{date}`, `{heure}`, `{nombre}`). |
| Cinq modèles | Professionnel, Détaillé, Synthétique, Alerte urgente, Communication communautaire (`PRESET_STYLES`). Le style recommandé est « Alerte urgente » pour les automatisations d'alerte, « Professionnel » sinon. |
| Ne rien écraser, ne rien activer seul | Un modèle ne choisit jamais le salon, ne mentionne personne, n'active rien. Une configuration déjà personnalisée (`isCustomised`) n'est remplacée qu'avec la case « Remplacer… » ; l'activation exige une case explicite ET un salon (le serveur refuse sinon). |
| Assistant « Configuration recommandée » | `automation-wizard.tsx`, bouton dans le centre d'automatisation. 6 étapes : salon, rôles, automatisations, modèles et horaires, aperçu (valeurs fictives), confirmation. Il appelle la route d'écriture existante (`PUT /api/admin/automation/{clé}`) : mêmes droits, mêmes contrôles de salon et de confidentialité ; les textes/mentions exigent `automation.advanced`. |
| Route de catalogue | `GET /api/admin/automation/presets` (`admin.access` + `automation.view`), sans donnée de membre. |
| Boutons utiles | Chaque message d'automatisation porte un bouton de lien vers la page du site concernée (`withSiteButton`, adresse http(s) du site seulement, jamais en diffusion anonymisée). Le repère de reprise après plantage (pied « Automatisation n° … ») est inchangé : la marque EL ZOBIUM figure dans la ligne d'auteur de l'embed. |
| Identité visuelle du bot | `apps/bot/src/commands/design.ts` : couleurs (rouge profond EL ZOBIUM + sémantiques), pied de page commun `EL ZOBIUM · argent virtuel du jeu` (tous les messages du bot), icône par type de message, séparateur, ligne de chiffre, bouton de lien. |
| `/aide` interactive | Menu déroulant par catégorie, boutons de navigation, vue « Premiers pas », exemple de commande par catégorie, liens Académie / Encyclopédie / outils du site, affichage selon les droits (revérifiés à chaque clic, boutons réservés à l'auteur). |

## 2. Les 26 automatisations préconfigurées
Tableau complet (clé, modèle, titre, couleur, fréquence, horaire, seuils, mention, bouton) : `docs/captures-phase-12-6/automatisations.md`.
Aperçu visuel de chaque message avec son modèle recommandé : `docs/captures-phase-12-6/apercu-messages.png` (généré hors ligne par `npx tsx scripts/preview-phase126.ts --md`, valeurs fictives, **aucun message envoyé**).

## 3. Tests
- `packages/core/test/phase126-presets.test.ts` (11) : complétude, acceptation par le moteur de chaque automatisation × style, aucun lien/mention brut, variables connues, limites Discord.
- `apps/web/test/phase126-presets-web.test.ts` (7) : 401/403, catalogue, application d'un modèle par la route existante, refus d'activation sans salon, 403 sans droit d'écriture, bouton de lien.
- `apps/web/test/phase126-help-menu.test.ts` (6) : menu, premiers pas, exemples, liens, clic de l'auteur / d'un tiers / valeur inconnue.

## 4. Recherche et régressions du benchmark — limites
- Les hôtes `www.reddit.com` et `www.youtube.com` n'ont **pas pu être ajoutés** à l'environnement (le service d'environnements a rejeté la demande, rien n'a changé) : aucune lecture de ces sites. `steamcommunity.com` figurait déjà dans la liste ; aucune nouvelle fiche n'a été ajoutée dans cette passe.
- Régressions identifiées auparavant (c02 banque vs Grand Hôtel, h20 « braquage sans clé », x35 « par ville », x44 « prochain patch exact ») **non corrigées** : les précédents réglages du moteur n'avaient apporté aucun gain et risquaient le surajustement. Benchmark inchangé : 93,5 % global (274/293), validation 5 : 79,2 % au premier passage.

## 5. Limites
- Aucun essai avec un vrai Discord ; le menu déroulant et les boutons sont validés avec le faux Discord.
- La restauration d'un modèle recommandé se fait par l'assistant (case « Remplacer ») ou, comme avant, par « restaurer les défauts » de la carte ; pas de bouton dédié sur chaque carte.
- Les messages du bot hors automatisations (finances, rankings…) reprennent le pied de page et les couleurs communs ; leur mise en page détaillée n'a pas été refondue embed par embed.
