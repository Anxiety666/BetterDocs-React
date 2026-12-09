# Rapport — Phase 10 « Centre de renseignement ROB RUN »

## Contrôle de la phase 9
- Moteur d'automatisation rejoué sous le **vrai rôle PostgreSQL `robrun_bot`** : 32/32 tests (puis 39/39 pour la phase 10) ; le rôle bot a bien accès à `RateLimitBucket`.
- Essai navigateur ordinateur + téléphone (`test-support/browser-trial-phase10.cjs`, faux Discord, données fictives, captures `docs/captures-phase-10/`) : 11/11 étapes, aucune erreur console. Défaut trouvé et corrigé : un filtre de l'historique du centre d'automatisation débordait de 12 px sur téléphone (`automation-center.tsx`).

## Fournisseurs (APIs publiques réellement atteintes)
| Fournisseur | Endpoint | Usage |
| --- | --- | --- |
| MetaForge | `GET https://metaforge.app/api/rob-run/servers` (+ `/servers/history`) | liste, régions, types, ouverture, affluence, serveurs fermés, historique |
| MetaForge | `/api/rob-run/items`, `/weapons`, `/heists` | base de connaissances, comparateur d'armes, braquages |
| Steam | `ISteamUserStats/GetNumberOfCurrentPlayers/v1` et `ISteamNews/GetNewsForApp/v2` (AppID 4262460) | joueurs connectés, actualités et mises à jour avec lien vers la publication |

Non utilisés (atteignables mais hors besoin) : `/api/rob-run/players`, `/realm`, `/shipments`. Aucun endpoint inventé : les formes ont été relevées en direct puis validées par Zod.

## Architecture
- `packages/core/src/intel` : client HTTP restreint (https, hôtes exacts `metaforge.app` et `api.steampowered.com`, ni port ni identifiants, pas de redirection, 8 s, 2 Mo, JSON exigé, en-têtes génériques), schémas Zod bornés, cache **partagé site/bot** en base (`IntelCache` : TTL, réservation atomique 15 s anti-rafale, recul exponentiel, `Retry-After` sur 429, quota par fournisseur 12/min MetaForge et 30/min Steam via `RateLimitBucket`), états `fresh | stale | unavailable` toujours affichés avec source et date.
- Tables : `IntelCache`, `IntelSample` (fréquentation, relevé toutes les 10 min), `IntelServer` (serveurs vus par le bot), `ClanServer` (une ligne, FK vers la session ACTIVE, aucune identité de membre). `GameSession` non modifiée. Migration additive `20261221090000_phase10_intel`, droits explicites par rôle (migration + `01-app-role.sh`).
- Aucune donnée de membre n'est envoyée aux fournisseurs (testé).

## Fonctionnalités
- Page `/renseignements` (permission `intel.view`) : aperçu, explorateur de serveurs (recherche, région, type, état, affluence, pagination), actualités, base de connaissances (objets, armes + comparateur, braquages), courbes (joueurs Steam, historique d'un serveur), attribution MetaForge/Steam. Résumé sur le tableau de bord (cache seul).
- **Wipe estimé** : début du serveur + médiane de durée de vie des ≤60 derniers serveurs fermés de la même région (≥5 requis, fourchette p10–p90), toujours étiqueté « estimation ».
- Serveur du clan : choix par `intel.manage` (sensible, jamais accordée automatiquement) avec confirmation ; associé à la session ACTIVE ; audit individuel. La détection de fermeture ou de changement de session **avertit seulement** ; aucun Wipe ni écriture financière automatique ; le Wipe manuel sécurisé est inchangé.
- Automatisations (groupe « Renseignements sur le jeu », toutes désactivées) : nouveau serveur ouvert, alerte avant le Wipe estimé, fermeture du serveur du clan, nouvelles mises à jour, récapitulatif quotidien, fournisseurs indisponibles. Salon choisi par nom, audience revérifiée à chaque envoi, anti-doublon.
- Commandes `/serveurs`, `/wipe`, `/joueurs`, `/actualites` (lecture seule, `intel.view`), les 11 commandes existantes intactes (leurs tests de comptage ont été mis à jour : 15 commandes).

## Revue de sécurité (security-reviewer) : 0 faille confirmée, 4 risques traités
1. Quota débité avant la réservation → réservation d'abord, quota ensuite (clé libérée si refus).
2. Lien Markdown des actualités → parenthèses, chevrons et espaces encodés.
3. Course avec un Wipe pendant le choix du serveur → session relue dans la transaction.
4. Caractères bidirectionnels dans les noms externes → retirés par le schéma.

## Limites
- MetaForge n'a pas de paramètre de recherche documenté : la recherche porte sur les serveurs déjà relevés par le bot (exploration progressive, 3 requêtes/min max).
- `affluence`, `planifié` et prochaine ouverture sont les valeurs de MetaForge, affichées « selon MetaForge ».
- Le Wipe estimé est statistique. Steam ne publie pas d'historique : la courbe se construit par nos relevés. Courbe d'un serveur disponible seulement s'il est suivi par MetaForge.
- Palier gratuit MetaForge : usage personnel/communautaire (20 req/min) ; un usage commercial exige leur offre dédiée.
- Ni Discord réel ni Railway validés ici ; l'explorateur dépend du bot.

## Configuration Railway
Autoriser les sorties HTTPS vers `metaforge.app` et `api.steampowered.com` ; le service `bot` doit tourner (relevés) avec `BOT_DATABASE_URL`/`POSTGRES_BOT_PASSWORD` (rôle `robrun_bot`). Aucune nouvelle variable. Appliquer ensuite la migration (service `migrate`), puis accorder `intel.view`/`intel.manage` aux rôles voulus depuis « Permissions ».

## Phase 10.1 — Alerte d'ouverture imminente
- Automatisation `game_opening_soon` (désactivée par défaut, groupe « Renseignements sur le jeu ») : prévient `leadMinutes` (5 par défaut, 1–30) avant l'ouverture planifiée d'une région, d'après `nextScheduledTs` de MetaForge (relevé partagé de la page 1). Salon choisi sur le site (audience `intel.view` revérifiée à chaque envoi), régions cochées (Europe, Amérique du Nord), un rôle à mentionner (facultatif, jamais @everyone).
- Embed aux couleurs du clan : région, heure prévue (Paris + horodatage local Discord), compte à rebours dynamique, source et date du relevé.
- Aucune heure inventée : région sans horaire publié, horaire passé ou hors fenêtre, relevé de plus de 5 min ou absent = aucune alerte. Un horaire déplacé produit une nouvelle alerte avec la nouvelle heure ; un même horaire n'est annoncé qu'une fois (repère en base, `runKey` unique : aucun doublon après redémarrage).
- Fréquence : vérification chaque minute (réglable 1–5), sans appel réseau ; le bot ne rafraîchit la page 1 chaque minute (au lieu de 3 min) que lorsqu'une ouverture a lieu dans les 20 prochaines minutes : au plus 1 requête/min, sous le quota MetaForge (12/min). L'annonce des serveurs déjà ouverts (`game_server_opened`) est inchangée.
- Limite : le rôle doit être mentionnable (ou le bot autorisé à le mentionner) ; l'horaire reste celui de MetaForge et peut changer.

## Correctif 10.2 — visibilité des automatisations publiques
- Nouveau drapeau `audience.public` sur quatre automatisations qui ne diffusent que des données publiques du jeu : ouverture imminente, nouveau serveur ouvert, actualités et mises à jour, récapitulatif (statistiques publiques). Pour celles-ci, tout salon convient dès que le bot peut y voir, écrire et intégrer des liens (public, privé ou salon d'annonces) ; le contrôle reste refait à chaque envoi.
- Le récapitulatif ne mentionne plus le serveur du clan (information interne), puisqu'il peut maintenant partir dans un salon public.
- Restent restreintes aux rôles autorisés, et refusent toujours un salon public ou d'annonces : finances, membres, opérations, alerte avant Wipe estimé, fermeture du serveur du clan, alertes techniques et fournisseurs.
- Salons d'annonces : le bot publie un message ordinaire ; il n'appelle jamais la publication vers les serveurs abonnés. Diffuser reste une action manuelle d'un modérateur Discord.

## Phase 10.3 — Liberté de configuration des automatisations
- **Salon libre** : tout salon où le bot peut voir, écrire et joindre des embeds est sélectionnable pour toutes les automatisations. Le blocage « ne convient pas (visibilité) » devient des **avertissements explicites** (salon visible de rôles non autorisés, salon d'annonces diffusable, rôles concernés qui ne voient pas le salon). Restent absolus : salon choisi et existant, droits du bot.
- **Contenu sensible dans un salon non réservé** : deux voies. (1) Mode **anonymisé** : aucun champ, nom, montant ni mention de membre, simple invitation à consulter le site. (2) **Dérogation** pour le message complet (simplifiée en 10.4, voir ci-dessous). Revérifiée à chaque envoi et à l'enregistrement. Les données publiques du jeu (10.2) n'en ont pas besoin.
- **Personnalisation** (tout facultatif, défaut = comportement d'origine) : salon, rôles concernés, rôles mentionnés (5 au plus, jamais @everyone), fréquence, jours et plage horaire (heure de Paris, plage passant minuit permise), seuils (existants), titre, texte d'introduction avec variables sûres (`{site}`, `{automatisation}`, `{date}`, `{heure}`, `{nombre}`), couleur, activation. Secrets, variables inconnues et caractères de contrôle refusés ; mentions neutralisées.
- **Interface** : mode simple / avancé, aperçu complet avant enregistrement (obligatoire si le contenu change), test d'envoi (valeurs fictives, aucune mention, mêmes contrôles qu'un envoi réel), restauration des valeurs par défaut (confirmée ; état et salon conservés), panneau de dérogation, explication des restrictions restantes.
- **Sécurité** : réglages avancés réservés à la permission `automation.advanced` (sensible, jamais accordée automatiquement ; 40 permissions) ; dérogations réservées aux administrateurs principaux ; audit `automation.config` (noms de champs seulement), `automation.waiver_proposed|confirmed|revoked` (identifiants seulement). Migration additive `phase103_automation_custom` ; aucune configuration existante modifiée ; RGPD : `AutomationWaiver` couvert par la chaîne `robrun_privacy_anonymize` (`_p9`). Finances et RGPD inchangés.
- Tests : `apps/web/test/phase103-automation-custom.test.ts` (18).

## Phase 10.4 — Accessibilité et liberté administrative
- **Navigation** : le groupe « help » manquait dans le menu (Renseignements n'apparaissait que par son URL). Les catégories sont désormais une table unique `NAV_GROUPS` (`lib/routes.ts`) ; un test impose que chaque `group` de `ROUTES` y figure et que toutes les pages autorisées soient visibles. Menu mobile : panneau défilant (`max-h`, `overflow-y-auto`). Centre d'administration : Automatisations et Wipe ajoutés, et une section « Autres outils » reprend tout outil autorisé non rangé.
- **Autorisation d'envoi complet** : un seul administrateur principal suffit ; plus de second validateur, plus de saisie d'empreinte (l'aperçu consulté est transmis par l'interface et doit correspondre aux réglages courants, sinon 409), plus d'expiration ; révocable à tout moment ; interface = aperçu du contenu et des destinataires, avertissement de confidentialité, un bouton. Migration `phase104_waiver_single_admin` : retire la contrainte « deux personnes » et la colonne d'échéance obligatoire, conserve les autorisations actives (désormais sans échéance), clôture les propositions jamais confirmées ; l'auteur et la date restent obligatoires. Audit `automation.waiver_granted|revoked` (identifiants seulement). Wipe, effacement RGPD et purges : doubles validations inchangées.
- Essai navigateur réel (faux Discord) : `test-support/browser-trial-phase104.cjs`, 8/8 étapes, captures `docs/captures-phase-10-4/`. Tests : `phase103-automation-custom.test.ts`, `phase104-navigation.test.ts`.

- **Revue de sécurité (10.4)** : aucune faille confirmée. Durcissements appliqués : l'identifiant du serveur (@everyone) et les rôles inconnus sont refusés comme rôles mentionnés (422) et filtrés à l'envoi ; la migration révoque les autorisations en attente et celles déjà expirées (aucune n'est ressuscitée sans échéance) ; un déclencheur PostgreSQL (`AutomationWaiver_guard`) rend salon, mode, empreinte et automatisation immuables et n'autorise que ACTIVE→REVOKED (le rôle d'effacement RGPD ne change que les identités) ; l'aperçu consulté est comparé à l'empreinte DANS la transaction d'octroi (`stale_preview`, 409). Non fait (facultatif) : audit d'une tentative refusée, révocation automatique des autorisations d'un administrateur parti.
- Validation : 67 fichiers / 1152 tests (propriétaire), 752 tests web sous le rôle restreint, format, lint, typecheck, build et audit OK.

## Correctif 10.5 — Contrôle administratif intégral
- **Diagnostic du 404** : l'autorisation passait par des appels séparés (`POST …/waiver`, puis `…/waiver/{id}`) qui relisent l'état ENREGISTRÉ : sur une carte non encore enregistrée ou modifiée dans un autre onglet, ils répondaient « Automatisation / Dérogation introuvable ». Les routes elles-mêmes existent (200 reproduit en navigateur) : l'origine réelle est le parcours en deux temps (enregistrer désactivé → autoriser → activer) dont l'enregistrement direct était bloqué (409) tant que l'autorisation n'existait pas. Le parcours en deux temps est supprimé (et non contourné).
- **Une seule opération** : sur la carte, salon (tout salon compatible avec le bot), mode complet/anonymisé (plus besoin d'ouvrir « Avancé »), activation. À l'enregistrement d'un message complet vers un salon non réservé, une confirmation unique (avertissement, destinataires, aperçu) enregistre configuration + autorisation + activation dans UNE transaction (`PUT … authorizeFull`, administrateur principal seulement, 403 sinon). Plus de désactivation préalable, de second administrateur, de code ou d'empreinte à saisir ; plus d'aperçu obligatoire avant enregistrement (il reste disponible).
- Mode anonymisé, autre salon ou contenu modifié : l'autorisation devenue caduque est retirée dans la même transaction ; une identique n'est pas dupliquée. Retrait manuel conservé (« Retirer l'autorisation »). Test d'envoi : permis dans un salon non réservé (valeurs fictives) ; salon introuvable et droits du bot restent absolus.
- Inchangé : audit (`automation.config`, `automation.waiver_granted|revoked`), prévention des doublons, revérification à chaque envoi, secrets, Wipe/finances/RGPD.
- Essai navigateur réel (faux Discord) : `test-support/browser-trial-phase105.cjs`, 7/7, captures `docs/captures-phase-10-5/` (ordinateur + téléphone, salon public, « Membres qui n'ont jamais utilisé le site »).
- **Revue de sécurité (10.5)** : aucune faille confirmée. Durcissements appliqués : le test d'un contenu avancé exige `automation.advanced` (comme l'enregistrement) ; l'empreinte vérifiée par l'administrateur est comparée aux réglages relus DANS la transaction (409 `modification_concurrente` sinon) ; verrou transactionnel par automatisation (deux enregistrements simultanés ne dupliquent pas la dérogation). Non fait (facultatif) : audit d'un refus 403 de confirmation par un non-principal. Validation : 67 fichiers / 1154 tests (propriétaire), 754 tests web sous le rôle restreint, format, lint, typecheck, build et audit OK.
