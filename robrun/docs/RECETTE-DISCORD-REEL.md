# Recette sur votre Discord et votre instance Railway

Ce que le faux Discord et les tests automatiques ne prouvent pas, c'est à vous de le vérifier. Cette liste est faite pour être suivie **dans l'ordre**, cases à cocher en main.

**Légende**
- 🟢 **Sans écriture** : lecture seule, aucun risque pour vos données ni pour votre serveur.
- 🟡 **Environnement isolé** : à faire sur un serveur Discord de test (ou un salon de test que seul vous voyez) et, si possible, avec une base de test. Cela écrit (messages, inscriptions), mais rien de financier réel.
- 🔴 **À ne jamais faire en recette** : un vrai Wipe, une vraie transaction, un envoi vers un salon réel de membres avant d'avoir vu l'aperçu.

**Règles** : aucun vrai Wipe ; aucun changement financier réel ; n'activez aucune automatisation sur un salon réel avant d'avoir vérifié l'aperçu et le test fictif.

Notez pour chaque ligne ✔ ou ✘ avec une capture. Un ✘ se signale avec l'heure et la commande.

---

## Étape 0 — Instance Railway (🟢, 10 minutes)

| # | À vérifier | Comment | Attendu |
| --- | --- | --- | --- |
| 0.1 | Services `web`, `bot`, `migrate` | Tableau de bord Railway | `web` et `bot` verts ; `migrate` terminé sans erreur |
| 0.2 | Santé du site | Ouvrir `https://<votre-site>/api/health` | `{"status":"ok"}` et rien d'autre |
| 0.3 | Journaux | Journaux des services `web` et `bot` | Aucun secret, aucune boucle d'erreurs |
| 0.4 | Bot connecté | Page **Administration → Bot** | « Connecté », dernier signal de vie récent |
| 0.5 | **Connaissances (voir ci-dessous)** | Rapport de santé des connaissances | État `OK`, fiches publiées > 600, passages indexés > 2 000, aucun « verdict » inquiétant |

### Vérifier les connaissances en production, sans rien modifier

Depuis un terminal relié au service `bot` ou `web` (ou en local avec la même variable `DATABASE_URL`, base **de lecture** uniquement) :

```bash
npm run wiki:diagnostic -- --rapport
npm run wiki:diagnostic -- --rapport --question "quel braquage rapporte le plus"
npm run wiki:diagnostic -- --rapport --json        # même rapport, lisible par un outil
```

Le rapport (🟢 lecture seule : il n'écrit rien, ne contient aucune donnée de membre ni de finance) dit :
- **ÉTAT** : `OK`, `EMPTY` (aucune fiche), `NO_INDEX` (fiches sans index de recherche), `NO_GAME_DATA` (objets/armes/braquages absents), `SEARCH_ERROR`.
- le nombre de fiches **publiées**, de **passages indexés**, de relations ; les **types** (objet, arme, braquage, guide…) et ceux **sans aucune fiche** ;
- la fiabilité (officielle, recoupée, à confirmer…), les **sources** (MetaForge, Kefir, sites de la communauté…), les fiches **sans source** ou **sans passage indexé** ;
- les **dernières importations** et leurs erreurs sur 30 jours ;
- l'état de ZOBIUM INTELLIGENCE (activée sur le site / Discord, réponses non fiables journalisées), de ZOBIUM LIVE (dernière actualisation, changements à valider) et de l'Académie (modules publiés par parcours) ;
- un **VERDICT** en français : les causes probables, de la plus grave à la moins grave.

Avec `--question "…"`, le script montre **pourquoi une question trouve ou non des passages** : fiches candidates, ou « aucun passage : la fiche n'existe pas ou les mots sont trop éloignés ».

Lire le résultat :
- `EMPTY` ou `NO_GAME_DATA` : l'encyclopédie n'a pas été initialisée ou l'import MetaForge n'a pas abouti. Lancer **Administration → Encyclopédie → Importer** (ou `npm run wiki:import`, idempotent, ne supprime rien et ne remplace jamais une correction manuelle).
- `NO_INDEX` / `SEARCH_ERROR` : relancer l'import ; vérifier que l'extension `pg_trgm` est présente.
- « Types sans aucune fiche : LOCATION » est **normal** : aucune coordonnée n'est inventée.

---

## Étape 1 — Connexion et droits (🟢 puis 🟡)

| # | Test | Type | Attendu |
| --- | --- | --- | --- |
| 1.1 | Connexion au site avec Discord | 🟢 | Retour sur le tableau de bord, pseudo affiché |
| 1.2 | Changer un rôle d'un compte de test, rouvrir le site | 🟡 | Permissions à jour en moins d'une minute |
| 1.3 | Compte sans rôle | 🟢 | Message clair, aucune donnée du clan |
| 1.4 | Téléphone : tableau de bord, finances, ZOBIUM, menu | 🟢 | Rien ne déborde, boutons faciles à toucher |

## Étape 2 — Commandes du bot (🟢)

| # | Test | Attendu |
| --- | --- | --- |
| 2.1 | `/aide`, menu déroulant, fiche d'une commande, « Premiers pas » | Embed lisible sur téléphone, liens vers le site |
| 2.2 | `/profil`, `/finances`, `/classement`, `/banque`, `/serveurs`, `/wipe infos`, `/joueurs`, `/actualites` | Réponse privée, sans erreur ; données indisponibles = message « problème / que faire » |
| 2.3 | Saisie semi-automatique : `/arme`, `/vehicule`, `/loot`, `/comparer` | Suggestions pertinentes en moins de 3 s |
| 2.4 | `/question quel braquage rapporte le plus` puis boutons (page suivante, approfondir) | Seul l'auteur peut cliquer ; refus clair sinon |
| 2.5 | Question sans réponse : `/question bonus des postes de contrôle` | « Pas de réponse fiable » + piste pour reformuler, jamais une réponse inventée |
| 2.6 | Commande désactivée / sans permission | Message qui dit pourquoi, sans détail technique |
| 2.7 | Si la publication est autorisée : bouton « Partager », puis **second clic** | Un seul message public ; le second clic dit « déjà publiée » |

## Étape 3 — Écritures avec confirmation (🟡, jamais sur le vrai clan)

| # | Test | Attendu |
| --- | --- | --- |
| 3.1 | `/rapporte` avec confirmation, puis double clic sur « Confirmer » | Une seule écriture, second clic refusé |
| 3.2 | Interaction expirée (attendre 15 min puis cliquer) | « Expirée, relancez la commande » |
| 3.3 | Redémarrer le bot puis cliquer un ancien bouton | Message clair, aucune action fantôme |
| 3.4 | Notifications financières : salon de test réservé, saisir une contribution de test | Message avec phrase de synthèse (📥 / 📤 / ✏️ / ↩️), sans motif si l'option est désactivée |

## Étape 4 — Les 26 automatisations (🟡)

Pour **chaque** automatisation que vous voulez utiliser (Administration → Automatisation) :

1. Ouvrir la carte, **vue essentielle** : salon, rôle (seulement si demandé), fréquence/horaire, aperçu.
2. Choisir un **salon de test**. Si le salon n'est pas réservé aux rôles autorisés, choisir « Anonymisé » (aucune donnée) — ou, en tant qu'administrateur principal, confirmer l'envoi complet une seule fois.
3. Cliquer **Tester** : message conforme à l'aperçu, valeurs fictives, **aucune mention**.
4. Cliquer **Exécuter maintenant** (si elle est en lecture seule) : message avec les vraies données du jeu ; programmation inchangée. « Rien à annoncer » est une réponse normale quand il n'y a aucun événement réel.
5. Seulement ensuite : **activer** sur le salon réel.

Points de contrôle propres à certaines automatisations :
- `goals_reminders`, `events_signup_reminder` : un **rôle est obligatoire**, mentions explicites uniquement.
- `game_opening_soon` : le rôle mentionné est choisi par vous ; l'identifiant du serveur (@everyone) est refusé.
- `finance_alerts` : profil de seuils (Vigilant / Équilibré / Discret) à choisir selon la taille du clan.
- Le champ de recherche trouve aussi par catégorie (« technique », « finances »…).

## Étape 5 — Rappels privés, départ collectif, encyclopédie

| # | Test | Type | Attendu |
| --- | --- | --- | --- |
| 5.1 | Rappels privés : **un seul** compte de test, MP ouverts puis fermés | 🟡 | MP reçu ; MP fermé = « MP fermé », pas de relance |
| 5.2 | Bouton « Ne plus recevoir » dans le MP | 🟡 | Plus aucun rappel pour ce compte |
| 5.3 | Départ collectif : planifier, annoncer dans un salon de test, s'inscrire, annuler | 🟡 | Message publié une fois, rôle notifié une fois |
| 5.4 | Encyclopédie : une fiche « à confirmer » | 🟢 | Fiabilité et source visibles |
| 5.5 | Académie : un module, un quiz | 🟢 | Corrigé avec explications ; aucun rôle Discord attribué |

## Étape 6 — Pannes (🟡)

| # | Test | Attendu |
| --- | --- | --- |
| 6.1 | Couper le réseau du bot 1 minute puis rétablir | Aucun doublon à la reprise |
| 6.2 | Supprimer un salon de test utilisé par une automatisation | Erreur expliquée dans l'historique, pas de boucle d'envoi |
| 6.3 | Retirer au bot le droit d'écrire dans un salon de test | Diagnostic clair (« Que faire »), pas de répétition |

## 🔴 Ne jamais faire en recette
- Lancer un Wipe financier réel (`/admin/wipe`).
- Saisir une vraie transaction du clan pour « tester ».
- Activer une automatisation vers un salon de membres avant d'avoir vu l'aperçu.
- Envoyer des rappels privés à plus d'un compte de test.

> Le faux Discord de la suite de tests **ne remplace pas** cette recette : le comportement des mentions, des liens, des limites réelles et des codes d'erreur ne se prouve qu'avec le vrai Discord.
