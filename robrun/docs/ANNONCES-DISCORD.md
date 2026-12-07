# Annonces publiées sur Discord (phase 6)

Une annonce peut rester **sur le site uniquement** (comportement historique) ou être **aussi publiée sur Discord** par le bot existant — aucun webhook externe. Le site ne parle jamais à Discord pour publier : il écrit une demande en base, le **bot** l'exécute (publication, modification, suppression du message).

## Mise en route (une seule fois)

1. **Déployer dans le bon ordre** (Railway) : la migration `20261212090000_phase6_announcement_discord` est **additive** (deux nouvelles tables, rien d'existant modifié). Service `migrate` → *Redeploy* d'abord, attendre « OK », puis `web` et `bot` se redéploient. La version déjà en ligne continue de fonctionner pendant et après la migration.
2. **Discord — droits du bot, dans le salon choisi uniquement** : *Voir le salon*, *Envoyer des messages*, *Intégrer des liens*. Rien d'autre (ni Administrateur, ni droit global, ni *Mentionner @everyone*). L'invitation du bot garde `permissions=0` : accordez ces trois droits sur le salon (Paramètres du salon → Permissions → ajouter le rôle du bot).
3. **Site** : *Administration → Configuration du site → Annonces sur Discord* : choisir le salon. Les salons où le bot n'a pas les droits sont grisés. Sans salon, la case « Publier aussi sur Discord » est désactivée.

## Utilisation

Dans *Gestion des annonces* : case **Publier aussi sur Discord**, rôle à mentionner (facultatif), bouton **Aperçu du message Discord** (même constructeur que l'envoi : ce que vous voyez est ce qui part). Le statut s'affiche sur chaque annonce : **en attente**, **publiée** (lien vers le message), **en erreur** (cause + bouton **Réessayer**), **retirée**.

- Modifier l'annonce modifie le message (sans nouvelle notification). Archiver supprime le message ; restaurer le republie. Décocher Discord à la modification retire le message.
- Annonce programmée : envoyée à l'heure de publication.
- Droits : ceux des annonces (`announcements.create` / `update` / `archive`) ; le réglage du salon exige `settings.manage`. Aucune nouvelle permission.

## Confidentialité (règle impérative)

Une annonce **ciblée par rôle** n'est publiée que dans un salon **réservé** à ces rôles. Le contrôle est refait par le bot **à chaque envoi et chaque modification**, sur des permissions relues sur Discord :

- @everyone et chaque autre rôle ordinaire (hors rôles Administrateur et rôles gérés par une intégration) pris **seul** ne doivent pas voir le salon ; une surcharge de membre donnant l'accès (hors bot) est refusée. En cas de doute ou de panne Discord : **rien n'est publié**.
- Si un salon cesse d'être sûr après coup (permissions changées, ciblage ajouté), le message déjà publié est **supprimé** et le statut passe en erreur (`channel_not_private`).
- Seuls les rôles **propres à un bot** et les rôles Administrateur sont ignorés ; un rôle « géré » porté par des membres (Booster, abonnements) qui voit le salon compte comme une fuite. Les administrateurs Discord et le propriétaire du serveur voient tout salon : c'est inhérent à Discord.
- Un **salon d'annonces** (diffusable vers d'autres serveurs) est refusé pour une annonce ciblée.
- La suppression d'un message n'est jamais « oubliée » : si elle échoue, le message reste suivi et la tentative est reprise (sans fin si Discord est injoignable).
- Le bot **re-balaye** toutes les 5 minutes les annonces ciblées déjà publiées : un salon rouvert ou un accès ajouté après coup fait retirer le message (statut `channel_not_private`).
- Une annonce **non ciblée** peut aller dans n'importe quel salon ; l'aperçu avertit si le salon est visible de tous.

## Mentions et doublons

- Aucune mention sans demande explicite. Un seul rôle, qui doit exister, être mentionnable, ne pas être @everyone ni géré, et faire partie des rôles ciblés si l'annonce est ciblée. `allowed_mentions` est toujours explicite ; `@` du texte saisi est neutralisé.
- Doublons : une seule publication par annonce (clé primaire), verrou de traitement, `nonce` Discord stable (`enforce_nonce`).

## Erreurs (codes)

`channel_not_found`, `missing_permissions`, `channel_not_private`, `mention_not_allowed`, `message_missing` (supprimé à la main sur Discord ; *Réessayer* en republie un), `discord_unavailable` (nouvelle tentative automatique avec recul puis erreur), `rejected`, `unknown`. Seuls ces codes sont stockés/affichés (jamais le texte brut de Discord ni le contenu de l'annonce).

## Limites connues

- Un délai d'environ 15 s (file du bot) sépare une modification (ex. ajout d'un ciblage) de son effet sur le message déjà publié.
- Une annonce qui expire ou dont la publication est repoussée **laisse** son message sur Discord ; archivez-la pour le retirer.
- Les liens Markdown saisis dans le contenu restent actifs dans l'embed (rédacteurs de confiance : ils ont déjà `announcements.create`).
- Comportement validé avec un **faux Discord** uniquement : `enforce_nonce`, les limites d'embed et les droits réels du bot sont à confirmer lors du premier essai sur le vrai serveur.
