# Analyse — « Aucun salon / Discord injoignable » dans SMART AUTOMATION (13.7.6)

Statut : **corrigé et testé avec le faux Discord ; NON validé sur votre véritable serveur.** Ce défaut ne sera considéré comme résolu qu'après votre contrôle (section « À faire de votre côté »).

## 1. Comparaison des trois chemins de lecture des salons

| | CONTROL CENTER | SERVER MANAGER | SMART AUTOMATION (et annonces, opérations, départs, notifications financières) |
| --- | --- | --- | --- |
| Appel Discord | `GET /guilds/{id}/channels` | `GET /guilds/{id}/channels` | `GET /guilds/{id}/channels` (le même) |
| Authentification | jeton du bot (`botAuth`) | jeton du bot | jeton du bot |
| Analyse de la réponse | `parseGuildChannel` : **indulgente** (entrée illisible ignorée) | `parseManagedChannel` : indulgente | `listGuildTextChannels` : **stricte** — la moindre entrée inattendue levait « Salon invalide » ou « Surcharge de permission invalide » pour **toute** la liste |
| Autres appels du même chargement | fils actifs, rôles, bot, émojis, serveur, membre bot | idem | bot, rôles (strict), salons, membre bot |
| Cache | instantané partagé 5 s | idem | aucun |
| Message d'échec | raison explicative (explain.ts) | idem | « Discord injoignable » **générique**, sans cause |

Les rôles s'affichaient parce que la page les lit **en base** (synchronisés par le bot), pas sur Discord ; le CONTROL CENTER fonctionnait parce que son analyse est indulgente.
Conclusion honnête : l'authentification, l'identifiant du serveur et les permissions sont **identiques** entre modules (même jeton, même `DISCORD_GUILD_ID`). La différence réelle est l'analyse **stricte** de SMART AUTOMATION, plus le masquage de toute cause par un message générique. Je ne peux pas affirmer que c'est la cause chez vous sans la réponse réelle de votre Discord : c'est ce que le nouvel affichage et le diagnostic révèlent désormais.

## 2. Corrections (commit `f913f76` et suivant)

- `listGuildTextChannels` : une entrée illisible est **écartée et comptée** ; un salon dont une surcharge de permissions est illisible est écarté (jamais présumé public : sécurité) ; seule une réponse qui n'est pas une liste reste une panne.
- `DiscordUnavailableError` porte désormais `reason` (réseau / limite de débit / 5xx / réponse invalide), `status` et `route`.
- `describeDiscordFailure` (`packages/core/src/discord/failure.ts`) classe : **problème réseau**, **permissions insuffisantes** (403), **configuration incorrecte** (401 jeton, 404 serveur), **indisponibilité temporaire** (429, 5xx), réponse inattendue — avec « quoi / pourquoi / que faire », statut HTTP, code Discord, appel.
- `loadContextOr503` (point d'entrée unique de tous les sélecteurs) renvoie cette raison ; automatisations, annonces, opérations, départs, notifications financières affichent `DiscordLinkStatus` : raison exacte, **Réessayer**, **dernière synchronisation**, lien vers le **centre de diagnostic**.
- Le centre de diagnostic (`/admin/discord/diagnostic`) contient un contrôle « Liste des salons des automatisations » qui exécute exactement la même lecture et affiche la cause.
- Tests : `packages/core/test/phase1376-channel-read.test.ts` (7), `apps/web/test/phase1376-channel-picker.test.ts` (7) ; 212 tests voisins inchangés au vert.
- Non modifié : droits du bot (jamais Administrateur), permissions du site, contrôles d'accès propres à chaque module. Les sélecteurs de **rôles** lisent la base : inchangés.

## 3. Limites connues

- Le cache de 5 s du CONTROL CENTER n'a pas été étendu aux autres modules (risque de limite de débit si plusieurs pages interrogent en même temps) : à décider selon ce que révèle votre diagnostic.
- La lecture des **rôles** sur Discord reste stricte volontairement (un rôle ignoré fausserait le calcul des droits) ; son échec est maintenant expliqué.

## 4. À faire de votre côté (validation sur votre véritable environnement)

1. Déployez/redémarrez le site avec ce commit.
2. Ouvrez **Administration → Discord → Diagnostic** : lisez la ligne « Liste des salons des automatisations ». Si elle est en échec, notez la famille, le **statut HTTP** et le **code Discord** affichés (aucun secret).
3. Ouvrez **Administration → Automatisation** : le bandeau doit indiquer « Salons lus sur Discord le … » ; sinon il donne la cause et propose « Réessayer ».
4. Envoyez-moi ces deux informations si la liste reste vide : ce sera la cause réelle, que je n'ai pas pu observer.
