# Rapport — Phase 4 : intégration des commandes Discord

> **À lire en premier — ce qui a été vérifié et ce qui ne l'a pas été.**
>
> | Vérification | Statut |
> | --- | --- |
> | Logique des commandes, permissions, hiérarchie, audit, confirmation, anti-doublon, enregistrement, administration (97 tests dédiés, 626 au total) avec un **faux Discord** et de **fausses interactions** | ✔ exécutée, 626/626 réussis |
> | Les 97 tests dédiés + les 528 existants avec le **rôle PostgreSQL restreint** `robrun_app` (web + audit : 384/384) | ✔ exécutée |
> | Tests de mutation (16 gardes désactivées une à une) | ✔ exécutés, 16/16 détectées (voir §6) |
> | `prettier`, `eslint`, `tsc`, `next build`, `npm audit` (0 vulnérabilité) | ✔ exécutés |
> | **Les commandes sur un vrai serveur Discord** (enregistrement réel, affichage des embeds, boutons, réponses privées) | ✘ **jamais exécuté** — recette manuelle au §9 |
> | Essai navigateur de la nouvelle section d'administration (ordinateur + téléphone) | ✘ **non réalisé** dans cette phase |
>
> Le faux Discord reproduit les contrats de l'API que nous utilisons ; il ne prouve **ni** le comportement réel de Discord
> (limites, formats d'embed, délais, cache des commandes), **ni** la conformité visuelle des embeds. Ne vous fiez pas aux
> commandes avant d'avoir fait la recette du §9 sur votre serveur.

## 1. Résumé

Huit commandes slash sont disponibles : `/profil`, `/rapporte`, `/depense`, `/classement`, `/finances`, `/historique`,
`/site`, `/aide`. Elles n'embarquent **aucune règle métier** : elles appellent les services de la phase 3 (mêmes
transactions, mêmes calculs, même base, même audit) et recalculent les droits **à chaque utilisation**.

Principes tenus :

- une seule base de données, celle du site ;
- permissions, hiérarchie et audit **identiques** au site (même code, déplacé dans `@robrun/core` et partagé, pas copié) ;
- réponses **privées** (éphémères) par défaut, y compris pour toutes les erreurs ;
- **confirmation** obligatoire avant toute écriture financière, avec anti-doublon ;
- configuration depuis le panneau d'administration du site ;
- bot **sans** permission « Administrateur » (lien d'invitation `permissions=0`).

## 2. Architecture

```
catalogue (source unique) ─► réglages (base) ─► enregistrement (PUT sur le serveur configuré)
        │                                              ▲
        ▼                                              │ demande de réinstallation / empreinte
 autorisation (droits recalculés, hiérarchie) ─► vues / transactions (core) ─► bot (adaptateur discord.js) ─► embeds
```

| Couche | Fichiers | Rôle |
| --- | --- | --- |
| Catalogue | `packages/core/src/discord-commands/catalog.ts` | Source unique : nom, description, options, permissions exigées, écriture ou non, publiable ou non. Sert à l'enregistrement, aux contrôles, à `/aide` et au panneau. |
| Réglages | `…/settings.ts` | Activée / publication autorisée par commande (table `DiscordCommandSetting`, version optimiste, audit). Défaut : activée, jamais publique. |
| Enregistrement | `…/registration.ts` | Remplacement en bloc des commandes du **serveur configuré**, idempotent par empreinte, statut et dernière erreur (sans jeton) stockés en base. |
| Autorisation | `…/authorize.ts` | `resolveAccess` + `policyFor` (mêmes que le site) : consultation sensible ≤ 10 s, écriture **en direct** ; Discord injoignable ⇒ refus. |
| Vues | `…/views.ts` | Lecture seule : appelle les services de la phase 3 et filtre selon les droits. |
| Écritures | `…/transactions.ts` | Aperçu → confirmation → enregistrement via `createContribution` du service existant. |
| Décision d'autorité | `packages/core/src/contributions/authority.ts` | La décision « le responsable peut-il enregistrer pour cette cible ? » (hiérarchie, propriétaire, soi-même) **déplacée** du site vers core ; le site et le bot l'appellent. |
| Formats | `…/contributions/format.ts` | Formatage des montants partagé (parité vérifiée par un test). |
| Bot | `apps/bot/src/commands/*` | Gestionnaire indépendant de discord.js (interfaces), adaptateur discord.js, embeds, boucle d'enregistrement. |
| Site | `apps/web/src/server/handlers/discord-commands.ts`, `api/admin/discord-commands/*`, `components/discord-commands-admin.tsx` | API et panneau d'administration. |

Le déplacement de la décision d'autorité vers core est le seul changement de code existant de portée métier : le gestionnaire
du site (`handlers/contributions.ts`) délègue désormais à core avec **les mêmes** messages et le même audit des refus. Les
528 tests existants passent inchangés (voir §6 pour la seule assertion adaptée, côté doctor).

## 3. Commandes et droits

Les droits sont ceux du **site** (aucune nouvelle permission : le catalogue reste à 20). Ils sont **additifs** et l'ordre des
rôles n'est jamais un refus.

| Commande | Droit(s) du site exigé(s) | Écriture | Publiable | Capitaine | Officier | Recrue |
| --- | --- | :-: | :-: | :-: | :-: | :-: |
| `/profil [joueur]` | `contributions.view` | non | oui\* | ✔ | ✔ | ✔ (lecture) |
| `/rapporte joueur montant [commentaire]` | `contributions.create` | **oui** | non | ✔ | ✔ | ✘ |
| `/depense joueur montant [commentaire]` | `contributions.create` | **oui** | non | ✔ | ✔ | ✘ |
| `/classement [periode] [tri] [page]` | `contributions.leaderboard.view` | non | oui\* | ✔ | ✔ | ✔ |
| `/finances [periode]` | `contributions.view` (+ classement si autorisé) | non | oui\* | ✔ | ✔ | ✔ |
| `/historique [joueur] [type] [page]` | `contributions.history.view` | non | **jamais** | ✔ | ✔ | ✘ |
| `/site` | aucun (lien ; contenu filtré par `dashboard.view`) | non | oui\* | ✔ | ✔ | ✔ |
| `/aide` | aucun (liste filtrée selon vos droits réels) | non | jamais | ✔ | ✔ | ✔ |

\* uniquement si l'administrateur a autorisé la publication **et** que l'utilisateur passe `publier: oui` (§4).

La Recrue conserve donc exactement la lecture seule de la phase 3.1 : aucune écriture, jamais d'historique détaillé.
Un membre sans aucun droit financier reçoit un refus privé explicite. Les droits sont ceux **effectivement attribués sur le
site** (le fondateur peut les modifier) : la commande n'invente aucun droit par rôle.

### Écritures : hiérarchie

Identique au site (`decideContributionAuthority`) : un responsable ne peut enregistrer que pour un membre **strictement plus
bas** dans la hiérarchie Discord, jamais pour lui-même ; le propriétaire (`ADMIN_DISCORD_USER_ID`) est exempté. Les commandes
refusent un compte bot comme joueur cible (« Joueur introuvable »). Le refus est **audité** comme sur le site (`recordContributionDenial`).

## 4. Réponses privées, publication et erreurs

- Toute réponse est **éphémère** par défaut ; **toute erreur est toujours privée**.
- Publication dans le salon possible seulement pour `/profil`, `/classement`, `/finances`, `/site`, et seulement si
  **les deux** conditions sont réunies : l'administrateur a coché « Autoriser la publication » pour cette commande **et**
  l'utilisateur a passé `publier: oui`. Sinon la réponse reste privée.
- `/rapporte`, `/depense`, `/historique`, `/aide` ne sont **jamais** publiables (écritures, motifs/commentaires/auteurs).
- Mentions neutralisées (`allowedMentions: { parse: [] }`) : un commentaire contenant `@everyone` ne notifie personne.
- Les messages d'erreur d'enregistrement stockés en base ne contiennent **jamais** le jeton (test dédié).

## 5. Écritures : confirmation et anti-doublon

1. `/rapporte` ou `/depense` : contrôle des droits (**en direct**) et de la hiérarchie, **aperçu privé** (joueur, montant
   formaté, commentaire) avec boutons **Confirmer / Annuler**. Rien n'est écrit.
2. L'intention est stockée en base (`DiscordPendingAction`, identifiant = identifiant de l'interaction), valable **2 minutes**.
3. Au clic : seul l'**auteur** peut confirmer ; l'intention passe de *pending* à *confirmed* par une **réclamation atomique** ;
   les droits (en direct), l'activation de la commande, la hiérarchie et la présence du membre sont **revérifiés** ; puis
   l'écriture passe par `createContribution` avec la clé d'idempotence `dc-<id>`.
4. Double clic, deux onglets, rejeu du bouton, redémarrage du bot : une seule contribution (tests de concurrence).
   Expiration, annulation, révocation des droits entre l'aperçu et la confirmation : aucune écriture, réponse privée claire.
5. L'audit de la contribution porte `via: discord` ; toutes les étapes (aperçu refusé, confirmation, refus) sont tracées dans
   le journal append-only existant.

Une indisponibilité transitoire de la vérification (Discord injoignable) **ne ferme pas** l'intention définitivement : l'auteur
peut réessayer tant qu'elle n'a pas expiré.

## 6. Tests

| Fichier | Tests | Contenu |
| --- | ---: | --- |
| `apps/web/test/phase4-commands-read.test.ts` | 24 | Commandes de lecture : droits par rôle, fraîcheur, filtrage, éphémère/public, erreurs privées, mentions |
| `apps/web/test/phase4-commands-write.test.ts` | 43 | `/rapporte` et `/depense` : aperçu, confirmation, anti-doublon, concurrence, expiration, révocation, hiérarchie, audit |
| `apps/web/test/phase4-registration-admin.test.ts` | 31 | Enregistrement (empreinte, désactivées, réinstallation, erreurs sans jeton), API d'administration (droits, CSRF, version optimiste, audit), parité des formats |
| `apps/web/test/phase4-helpers.ts` | — | Faux serveur, personnes (Capitaine / Officier / Recrue / sans droit), fausses interactions et boutons |
| **Nouveaux** | **97** | |
| Existants (phases 1 à 3.1) | 528 | **conservés** |
| **Total** | **626** | 626/626 (propriétaire) ; web + audit 384/384 avec le rôle restreint |

Faux Discord : `test-support/fake-discord.ts` étendu (route `PUT /applications/{app}/guilds/{guild}/commands`, liste des
commandes enregistrées, simulation d'échec). `test-support/db.ts` : la liste du `TRUNCATE` inclut les 3 nouvelles tables.

### Changements aux tests/outillage existants (à connaître)

1. `packages/core/test/doctor.test.ts` : **une seule assertion adaptée** — l'URL d'invitation attendue est désormais
   `…&scope=bot%20applications.commands&permissions=0` (au lieu de `scope=bot`), car le lien d'invitation autorise maintenant
   l'enregistrement des commandes. Aucun test n'a été supprimé ni affaibli.
2. `test-support/db.ts` : trois tables ajoutées au `TRUNCATE` (sinon les nouveaux tests ne repartent pas d'une base vide).

### Tests de mutation (garde désactivée ⇒ au moins un test doit échouer)

| # | Garde désactivée | Résultat |
| --- | --- | --- |
| M1 | Permissions ignorées | 7 échecs ✔ |
| M2 | Hiérarchie non revérifiée à la confirmation | 1 échec ✔ |
| M3 | Clé d'idempotence aléatoire (anti-doublon) | 4 échecs ✔ |
| M4 | Expiration ignorée | 1 échec ✔ |
| M5 | Publication sans demande de l'utilisateur | 1 échec ✔ |
| M6 | Hiérarchie non vérifiée à l'aperçu | 2 échecs ✔ |
| M7 | Auteur du clic non contrôlé | 2 échecs ✔ |
| M8 | Écriture sans vérification en direct | 1 échec ✔ |
| M9 | Commande désactivée toujours enregistrée | 2 échecs ✔ |
| M10 | Publication d'une commande non publiable | **non détectée au premier passage** (garde redondante), test ajouté (`getCommandSettings` : jamais publique si non publiable) ⇒ détectée ✔ |
| M11 | Refus de hiérarchie non audité | 3 échecs ✔ |
| M12 | Activation du bot : bot cible autorisé | 1 échec ✔ |
| M13 | Revérification des droits à la confirmation supprimée | **le premier essai de mutation était sans effet (mutation erronée)** ; mutation corrigée (M13b) ⇒ 2 échecs ✔ |
| M14 | Mentions autorisées | 2 échecs ✔ |
| M15 | Erreur d'enregistrement avec jeton | 2 échecs ✔ |
| M16 | La Recrue obtient l'historique (catalogue) | 3 échecs ✔ |

Les sources ont été restaurées après chaque mutation (vérifié : aucune mutation résiduelle).

## 7. Enregistrement et installation (sans « Administrateur »)

- **Lien d'invitation** (affiché par `npm run doctor`, le guide et le panneau) : `scope=bot applications.commands`,
  `permissions=0`. Le bot n'a besoin d'**aucune** permission de serveur ; la portée `applications.commands` sert
  uniquement à enregistrer les commandes. **Jamais** « Administrateur » (test dédié sur le lien).
- **Enregistrement automatique** : au démarrage, puis toutes les minutes (boucle du bot ; nouvel essai au plus toutes les 5 minutes après un échec), les commandes **actives** sont
  enregistrées sur le serveur configuré par remplacement en bloc (idempotent : empreinte inchangée ⇒ aucun appel). Le panneau
  permet de **forcer la réinstallation** ; le statut (jamais / ok / erreur + message nettoyé, nombre de commandes, date) y est affiché.
- Si le bot a été invité sans `applications.commands` : ouvrir de nouveau le lien (rien à retirer ni à recréer).
- Nouvelles variables facultatives du bot : `ADMIN_DISCORD_USER_ID`, `SITE_URL` (lien de `/site`), `DISCORD_REDIRECT_URI`
  (déduit de l'adresse du site si absent). Voir `.env.example`, `docker-compose.yml` et `docs/GUIDE-INSTALLATION.md` (§10 bis).
- **Aucun** rôle Discord créé, **aucun** privilège accordé automatiquement.
- Migration `20261210090000_phase4_discord_commands` : 3 tables (`DiscordCommandSetting`, `DiscordCommandRegistration`,
  `DiscordPendingAction`) avec contraintes `CHECK`. Le rôle restreint `robrun_app` les obtient par les privilèges par défaut
  du script d'initialisation existant (DML seul ; le journal d'audit reste en ajout seul).

## 8. Administration depuis le site

Page *Administration › Configuration du site*, section **Commandes Discord** (droits existants `admin.access` +
`settings.view` pour voir, `settings.manage` pour modifier — **aucune nouvelle permission**) :

- activer / désactiver chaque commande (une commande désactivée est retirée du serveur au prochain enregistrement et refusée
  si elle est invoquée avant) ;
- autoriser ou non la publication des commandes publiables ;
- voir le statut de l'enregistrement et lancer la réinstallation ;
- modifications protégées comme le reste du site (session, CSRF, origine, version optimiste, limiteur, audit).

## 9. Recette manuelle sur un vrai serveur Discord (non exécutée)

À faire avant de s'y fier, avec trois comptes (Capitaine, Officier, Recrue) et un compte sans droit :

1. Inviter le bot avec le lien du guide (`permissions=0`) ; vérifier qu'aucune permission de serveur n'est demandée.
2. Démarrer le bot : les 8 commandes apparaissent sur le serveur (dans la minute ; le cache client Discord peut demander
   un rafraîchissement). Panneau : statut « ok », 8 commandes.
3. `/aide` : la liste change selon le compte (la Recrue ne voit pas `/rapporte`, `/depense`, `/historique`).
4. `/profil`, `/finances`, `/classement` : réponses **visibles par vous seul** ; embeds lisibles sur ordinateur **et**
   téléphone (aucun champ coupé).
5. Activer « publication » sur `/classement` dans le panneau ; `/classement publier:oui` est publique, sans l'option elle reste privée.
6. `/rapporte` pour un membre de rang inférieur : aperçu → **Confirmer** → une seule contribution sur le site ; double clic
   ⇒ toujours une seule. Cible de rang supérieur ou soi-même : refus privé.
7. Retirer les droits du Capitaine sur le site puis cliquer **Confirmer** sur un ancien aperçu : refus, rien d'écrit.
8. Désactiver `/depense` dans le panneau + réinstaller : elle disparaît du serveur.
9. Couper l'accès Discord du site (ou le bot) : les écritures sont refusées, jamais exécutées « en confiance ».

## 10. Anomalie trouvée et corrigée pendant la vérification finale

`next build` a échoué : `site-theme.ts` (importé par un composant client) importait `textOn` depuis l'index de
`@robrun/core`, qui exporte désormais `settings.ts` des commandes, lequel utilise `node:crypto`. Les tests et `tsc` ne
détectent pas ce défaut. Corrigé en suivant la convention existante des composants client : import direct
`@robrun/core/src/settings/contrast`. Le build passe. Leçon : **toujours lancer `npm run build`** avant de conclure.

## 11. Limitations

- Jamais testé sur un vrai Discord (§9). Les contrats de l'API (PUT de commandes, interactions, boutons, éphémère) sont
  ceux de la documentation de discord.js 14.28.1 mais restent simulés.
- Pas d'essai navigateur de la nouvelle section d'administration dans cette phase (le composant suit les mêmes briques que
  les sections existantes ; typage, lint, build et tests d'API passent).
- Les droits sont ceux du site : un membre sans rôle financier ni droit explicite ne peut rien utiliser.
- Une confirmation expirée doit être refaite (2 minutes). Les **intentions de confirmation** (`DiscordPendingAction`, éphémères) de plus de 7 jours sont purgées par la boucle du bot (`purgePendingActions`) ; cette purge **ne touche jamais** une contribution ni le journal d'audit, qui restent permanents.
- Les commandes sont enregistrées sur **un seul** serveur (celui configuré), jamais globalement.
- Pas de sanctions automatiques, pas d'argent réel, pas d'API ROB RUN non officielle.

## 12. Fichiers

Nouveaux : `packages/core/src/discord-commands/*`, `packages/core/src/contributions/{authority,format}.ts`,
`apps/bot/src/commands/*`, `apps/web/src/server/handlers/discord-commands.ts`,
`apps/web/src/app/api/admin/discord-commands/**`, `apps/web/src/components/discord-commands-admin.tsx`,
`packages/db/prisma/migrations/20261210090000_phase4_discord_commands/`, `apps/web/test/phase4-*.ts`.

Modifiés : `schema.prisma`, `packages/core/src/{config,index}.ts`, `contributions/{index,service}.ts`, `discord/client.ts`,
`doctor/*`, `apps/bot/src/index.ts`, `apps/web/src/server/handlers/contributions.ts`, `apps/web/src/lib/site-theme.ts`,
page de configuration, `test-support/{db,fake-discord}.ts`, `docker-compose.yml`, `.env.example`, `README.md`,
`docs/GUIDE-INSTALLATION.md`, `docs/GUIDE-WINDOWS.md`, `CLAUDE.md`.
