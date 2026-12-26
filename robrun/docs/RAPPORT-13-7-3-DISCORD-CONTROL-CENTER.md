# Rapport phase 13.7.3 — DISCORD CONTROL CENTER et finition graphique

> État honnête : **aucun vrai serveur Discord n'a été lu ni utilisé**. Tout a été développé et testé avec le **faux Discord** et des conversations fictives. Rien n'a été déployé en production, aucune PR n'a été ouverte, la phase 13.8 n'est pas commencée.

## Chantier A — DISCORD CONTROL CENTER (`/admin/discord`)

### Ce qui existe
| Besoin | Réalisation |
| --- | --- |
| Catégories, salons, annonces, forums, fils accessibles | Colonne de navigation ; fils rangés sous leur salon parent ; filtre ; seuls les salons que **le bot ET l'administrateur** peuvent voir sont listés (droits Discord effectifs calculés à chaque requête). |
| Historique à la demande | `GET /api/admin/discord/channels/{id}/messages?before=` (pagination « Charger plus ancien »), rien n'est stocké. |
| Nouveaux messages en direct | **Interrogation courte (6 s) quand l'onglet est visible** + rafraîchissement complet toutes les 30 s (messages modifiés/supprimés). Ce n'est **pas** une connexion Gateway temps réel : le site n'a pas de connexion persistante à Discord (le bot est un service distinct qui ne reçoit pas de relais). |
| Auteurs, avatars, dates, pièces jointes, réactions, embeds, réponses citées, lien « Ouvrir dans Discord » | Rendu complet ; avatars avec repli sur l'initiale. |
| Recherche | Dans les messages **chargés** seulement. L'API Discord **n'offre pas de recherche de serveur aux bots** : aucune fonction de recherche étendue n'est simulée. |
| Messagerie au nom d'El Zobbot | Envoi, réponse à un message, emojis standards et personnalisés du serveur (contrôle « emojis externes »), images et pièces jointes, embeds personnalisés, aperçu obligatoire avant envoi, modification et suppression **des seuls messages du bot** envoyés depuis le centre, brouillons et modèles, statut « en attente / envoyé / en erreur ». L'identité est toujours celle du bot (jamais un jeton utilisateur). |
| Atelier SMART AUTOMATION | Le centre réutilise les constructeurs d'embed de l'atelier (même schéma, même aperçu `discord-embed-preview`). |
| Interface | Univers « DISCORD CONTROL CENTER » : navigation, conversation, éditeur riche, panneau de détails du salon, indicateurs de connexion/synchronisation, compteurs de nouveaux messages, états chargement/erreur/vide, mobile complet, emblème `emb-discord` et illustration `vide-salon` originaux. |

### Permissions (8 indépendantes, sensibles, jamais accordées automatiquement)
Catalogue : 45 → **53**. Réservées par défaut aux administrateurs principaux (ils détiennent tout le catalogue par construction). Module **désactivé** tant que `readEnabled` / `sendEnabled` ne sont pas activés dans les réglages.

| Action / route | `admin.access` | `channels.view` | `messages.read` | `messages.send` | `edit_own` | `delete_own` | `attachments.send` | `audit.view` | `settings.manage` |
| --- | :-: | :-: | :-: | :-: | :-: | :-: | :-: | :-: | :-: |
| Page `/admin/discord`, liste des salons | ✔ | ✔ | | | | | | | |
| Lire un salon / l'historique | ✔ | ✔ | ✔ | | | | | | |
| Aperçu d'un message | ✔ | ✔ | | ✔ | | | | | |
| Envoyer / répondre | ✔ | ✔ | | ✔ | | | | | |
| …avec pièces jointes | ✔ | ✔ | | ✔ | | | ✔ | | |
| Modifier un message du bot | ✔ | ✔ | | ✔ | ✔ | | | | |
| Supprimer un message du bot | ✔ | ✔ | | ✔ | | ✔ | | | |
| Brouillons et modèles | ✔ | ✔ | | ✔ | | | | | |
| Journal | ✔ | | | | | | | ✔ | |
| Réglages (activer, salons exclus) | ✔ | | | | | | | | ✔ |

Contrôles **côté serveur à chaque requête** : session, CSRF + origine (écritures), permissions recalculées (vérification en direct pour les routes du centre), serveur autorisé (`DISCORD_GUILD_ID`), salon appartenant au serveur, salon non exclu, droits Discord effectifs du bot (voir, historique, envoyer, joindre, intégrer, emojis externes, mention collective) **et** de l'administrateur (calculés depuis ses rôles et les surcharges du salon, fils compris). Un salon ou un fil privé n'est **jamais** contourné : l'administrateur doit y avoir accès lui-même.

### Sécurité des envois
- Doubles envois : clé d'idempotence + nonce Discord ≤ 25 caractères + statut `PENDING` écrit avant l'appel.
- Spam : 20 envois / 60 s / administrateur (aperçu 60, modification 30, suppression 20, brouillons 30) en plus du limiteur partagé.
- `@everyone`, `@here` et rôles : jamais envoyés sans case dédiée **et** phrase `CONFIRMER MENTION COLLECTIVE` ; `allowed_mentions` explicite ; caractères invisibles/bidi retirés avant analyse ; mention collective refusée si le bot n'a pas le droit.
- Annonces sensibles : confirmation explicite côté serveur.
- Fichiers : 4 maximum, 8 Mo chacun, 20 Mo au total ; extensions autorisées `png jpg jpeg gif webp pdf txt` ; **signature binaire vérifiée** (`magic bytes`), double extension et extensions dangereuses refusées, nom nettoyé (aucun chemin).
- Injections : tout texte passe par la validation Zod puis la construction du corps par le cœur ; aucun HTML ; liens d'embed https seulement.
- Jeton du bot : jamais exposé au navigateur ; aucun jeton utilisateur, aucun self-bot ; le bot n'est pas rendu Administrateur (`docs/GUIDE-CONFIGURATION-DISCORD-CONTROL-CENTER.md`).

### Confidentialité et conservation
- **Aucune copie permanente des conversations** : lecture à la demande, affichage, oubli. Rien n'est écrit en base pour une lecture.
- Journal d'administration (`DiscordCenterMessage` + `AuditLog`) : administrateur (`User.id`), salon, identifiant de message, action (envoi, réponse, modification, suppression, ouverture d'un salon, réglages), date, résultat — **jamais le contenu**. Durée = celle du journal d'audit (voir `docs/GUIDE-RAILWAY.md` / RGPD). L'ouverture d'un salon est journalisée une fois ; le suivi automatique (6 s / 30 s) ne l'est pas (`refresh=1`).
- Brouillons et modèles : texte rédigé par l'administrateur uniquement, supprimable.
- Information des membres : section « Centre Discord de l'administration » ajoutée à `/confidentialite`.

### Exigences de l'API Discord vérifiées
Lecture de l'historique = permission **View Channel + Read Message History** ; contenu des messages des membres = **Message Content Intent** (privilégié) — sans lui, Discord renvoie des contenus vides pour les messages sans mention du bot : le centre le détecte (drapeau d'application + heuristique « contenu vide ») et affiche un bandeau explicatif au lieu de planter ; limites de débit (429) traduites en erreur 503 avec `Retry-After` ; pièces jointes ≤ limite du serveur ; `allowed_mentions` obligatoire pour maîtriser les mentions. Détail : guide de configuration.

### Tests
- `apps/web/test/phase1373-discord-center.test.ts` : **28** tests (permissions et module désactivé, 401/403, CSRF/origine, lecture, salons privés et fils, envoi sous l'identité du bot, idempotence, mentions collectives, pièces jointes dangereuses, modification/suppression limitées au bot, brouillons, réglages, journal, journal d'ouverture sans bruit).
- `apps/web/test/phase1373-specialty-medallions.test.ts` : 6 tests (médaillons de spécialité, profils fictifs, seuil de 3 actes).
- `phase4-registration-admin` (53 permissions), `phase1342-premium-art` (provenance 13.7.3), `phase61-legal-pages`.
- Suites complètes et CI : voir section « Validation » en fin de rapport.

### Limites assumées
1. **Jamais testé avec un vrai Discord** (aucune lecture ni envoi réel, conformément à votre consigne).
2. « Temps réel » = interrogation courte, pas Gateway.
3. Pas de recherche de serveur (non offerte aux bots).
4. Détection du Message Content Intent = indices (drapeaux de l'application, contenus vides), pas une certitude.
5. Les avatars/pièces jointes proviennent de `cdn.discordapp.com` : bloqué dans ce bac à sable (captures sans images d'avatars, repli sur initiales) ; en production, la CSP `img-src` autorise `cdn.discordapp.com` et `media.discordapp.net` (ajouté en 13.7.3).

## Chantier B — finition graphique 13.7.2

| Point demandé | Résultat |
| --- | --- |
| Trois illustrations Star-H | Finalisées et intégrées (mk1–3) ; trous du masque comblés (`graphics-13-7-3-holes.py`). |
| Boucles de perles, insigne, carte dorée | Redétourées localement, 0 dépense (`graphics-13-7-3-recut.py`). Boucles de perles : bas encore légèrement irrégulier (accepté). |
| Défauts de détourage (~60 objets) | **Traitement local** `graphics-13-7-3-notch.py` (fermeture morphologique bornée au bas + trous enclos, couleur du plus proche pixel d'objet) sur 57 objets ; **8 objets à formes ouvertes remis à l'état d'avant** (casques ×4, anneaux de clés ×3, menottes) car le remplissage les dégradait. Planches avant/après sur fond clair : `docs/audit-graphique-13-7-3/fond-clair-*.png`. **Reste** : des traînées rosées de reflet de sol en bas de nombreux objets (invisibles sur le thème sombre du site, visibles sur fond clair) — non traitées, listées dans les planches. |
| 34 quasi-doublons | `graphics-13-7-3-audit.py` : **13 paires strictement identiques** (octet pour octet : `room-key-*`, `safe-key-*`, `versatile-pouch-2/4`) = répétitions **injustifiées** (mêmes prompts, mêmes variantes réutilisées entre fiches) → **11 illustrations régénérées** (Quest 0,044) avec finitions et formes distinctes, 0 paire identique restante. Les 31 paires proches restantes sont des **variantes voulues** : Mk1/Mk2/Mk3 d'une même arme (même famille), pièces de monnaie ou compteurs de billets de valeurs différentes, notifications aux gabarits voisins, cadres/écussons de paliers successifs (`docs/audit-graphique-13-7-3/quasi-doublons.json`). |
| Illustrations en grand dans les fiches objets | `/encyclopedie/<slug>` : cadre d'illustration (hauteur 14 rem téléphone, 18 rem ordinateur) pour armes, véhicules, objets, protections, clés. Captures `fiche-objet-pc/p7.png`. |
| Fond `/operations` | Vérifié : `fond-operations.webp` rendu (captures `operations-pc/p7.png`). |
| Médaillons de spécialité | Profils fictifs (0, 1, 2, 3, 4 familles) : seuil de 3 actes, 3 médaillons maximum, icônes au manifeste (test). |
| Lisibilité 16/24/32 px | Planches `lisibilite-medaillons|emblemes|niveaux.png` + `lisibilite.json` : médaillons et emblèmes lisibles dès 16 px (`emb-pocket`, mince, le moins lisible) ; **6 éléments de niveau** (`anneau-niveau-acier|bronze`, `ecusson-80|100`, `grade-sentinelle|vanguard`) sont à faible contraste à 16 px — ils sont affichés à ≥ 32 px sur le site. |
| Bibliothèque graphique | Régénérée : `docs/bibliotheque-graphique-13-7/` (857 ressources). `icons-audit` : 5 `univers-*` toujours listées « inutilisées » (déjà connu). |

### Dépense Quest (aucun solde payant)
0,016 (emblème + état vide Discord, 4 essais) + 0,044 (11 reprises de doublons) = **0,060 Quest sur 0,10 autorisés** ; solde payant **inchangé 0,18625**, aucune recharge. Étape `graphics-13-7-3` plafonnée à 0,10 par l'outil.

## Validation
- Suite web complète : 108 fichiers passés, 4 ignorés ; 1328 tests passés, 26 ignorés.
- Suite core complète : 83 fichiers, 958 tests passés, 3 ignorés.
- `npm run typecheck` et ESLint : sans erreur ; `prettier --check` : propre (hors scripts temporaires non commités).
- Matrice de permissions mesurée en direct sur la démonstration : 9 identités, 44 pages, 0 écart (`docs/MATRICE-PERMISSIONS-RECETTE.md`).
- CI GitHub (verifier + docker) : verte sur le commit `f671eab`. Un premier échec (`prettier --check`, 11 fichiers générés) a été corrigé.
- Le ZIP de livraison est fourni en téléchargement et n'est jamais commité.
